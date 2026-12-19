import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  FAL_DIRECT_ENDPOINTS,
  FAL_SDK_NAME,
  FAL_SDK_VERSION,
  FalConfigError,
  FalMalformedKeyError,
  buildDirectEndpointPlan,
  classifyLiveProbeOutcome,
  deriveExecutionMode,
  formatAgentError,
  getServerFalClient,
  isAllowedDownloadContentType,
  isAllowedFalMediaUrl,
  isFalConfigured,
  isRealFalArtifactId,
  isValidResourceId,
  normalizeDirectResultToSnapshot,
  probeFalConnection,
  recordFalAuthStatus,
  resetFalAuthProbeCache,
  serializeAgentResponseView,
  verifyImageMagicBytes,
} from './fal';

test('only fal Agent SDK is configured as the AI dependency in package.json', () => {
  const pkgPath = path.resolve(process.cwd(), 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  assert.equal(pkg.dependencies?.[FAL_SDK_NAME], FAL_SDK_VERSION);
  assert.equal(pkg.dependencies?.['@google/genai'], undefined);
  assert.equal(pkg.devDependencies?.['@google/genai'], undefined);
});

test('missing or placeholder FAL_KEY returns NOT_CONFIGURED and throws FalConfigError', async () => {
  const original = process.env.FAL_KEY;
  try {
    resetFalAuthProbeCache();
    delete process.env.FAL_KEY;
    assert.equal(isFalConfigured(), false);
    assert.throws(() => getServerFalClient(), (err: unknown) => {
      assert.ok(err instanceof FalConfigError);
      assert.equal(err.code, 'FAL_KEY_MISSING');
      assert.equal(err.status, 503);
      return true;
    });

    const probe = await probeFalConnection({ force: true });
    assert.equal(probe.configured, false);
    assert.equal(probe.connectionStatus, 'NOT_CONFIGURED');
    assert.equal(probe.errorCategory, 'NOT_CONFIGURED');
    assert.equal(probe.authError, null);
    assert.ok(probe.recoveryHint && probe.recoveryHint.includes('AGENT'));

    process.env.FAL_KEY = 'your_fal_api_key';
    assert.equal(isFalConfigured(), false);
  } finally {
    if (original === undefined) {
      delete process.env.FAL_KEY;
    } else {
      process.env.FAL_KEY = original;
    }
    resetFalAuthProbeCache();
  }
});

test('malformed FAL_KEY returns INVALID_KEY without throwing unhandled errors', async () => {
  const original = process.env.FAL_KEY;
  try {
    resetFalAuthProbeCache();
    process.env.FAL_KEY = 'malformed_key_without_colon';
    assert.equal(isFalConfigured(), true);

    assert.throws(() => getServerFalClient(), (err: unknown) => {
      assert.ok(err instanceof FalMalformedKeyError);
      assert.equal(err.code, 'FAL_INVALID_KEY');
      assert.equal(err.status, 401);
      return true;
    });

    const probe = await probeFalConnection({ force: true });
    assert.equal(probe.connectionStatus, 'INVALID_KEY');
    assert.equal(probe.errorCategory, 'INVALID_KEY');
    assert.equal(probe.httpStatus, 401);
    assert.ok(probe.authError && !probe.authError.includes('malformed_key_without_colon'));
  } finally {
    if (original === undefined) {
      delete process.env.FAL_KEY;
    } else {
      process.env.FAL_KEY = original;
    }
    resetFalAuthProbeCache();
  }
});

test('probeFalConnection invalidates cached auth status immediately when FAL_KEY changes', async () => {
  const original = process.env.FAL_KEY;
  try {
    resetFalAuthProbeCache();
    process.env.FAL_KEY = 'oldkey1234:oldsecret5678';
    recordFalAuthStatus('CONNECTED', null, 200);

    // Cached CONNECTED is returned for the exact same key
    const cached = await probeFalConnection({ force: false });
    assert.equal(cached.connectionStatus, 'CONNECTED');
    assert.equal(cached.diagnostics.falKeyPresent, true);
    assert.equal(cached.diagnostics.clientInitialized, true);
    assert.equal(cached.diagnostics.probeSucceeded, true);
    assert.equal(cached.diagnostics.httpStatus, 200);
    assert.equal(cached.diagnostics.providerErrorCategory, null);
    assert.equal(typeof cached.diagnostics.runtimeEnv, 'string');
    assert.equal(typeof cached.diagnostics.processId, 'number');
    assert.equal(cached.diagnostics.configChangedSincePreviousProbe, false);
    assert.equal(cached.diagnostics.liveOutcome, 'success');

    // Switching FAL_KEY invalidates the cache immediately without force: true
    process.env.FAL_KEY = 'malformed_rotated_key_no_colon';
    const rotated = await probeFalConnection({ force: false });
    assert.equal(rotated.connectionStatus, 'INVALID_KEY');
    assert.equal(rotated.httpStatus, 401);
    assert.equal(rotated.diagnostics.falKeyPresent, true);
    assert.equal(rotated.diagnostics.clientInitialized, false);
    assert.equal(rotated.diagnostics.probeSucceeded, false);
    assert.equal(rotated.diagnostics.httpStatus, 401);
    assert.equal(rotated.diagnostics.providerErrorCategory, 'INVALID_KEY');
    assert.equal(rotated.diagnostics.configChangedSincePreviousProbe, true);
    assert.equal(rotated.diagnostics.liveOutcome, 'not_sent');

    // Repeating with the same rotated key reports configChangedSincePreviousProbe = false
    const repeated = await probeFalConnection({ force: true });
    assert.equal(repeated.diagnostics.configChangedSincePreviousProbe, false);

    // Ensure serialized probe never leaks key material or reversible fragments
    const serialized = JSON.stringify(rotated);
    assert.ok(!serialized.includes('oldkey1234'));
    assert.ok(!serialized.includes('oldsecret5678'));
    assert.ok(!serialized.includes('malformed_rotated_key_no_colon'));
  } finally {
    if (original === undefined) {
      delete process.env.FAL_KEY;
    } else {
      process.env.FAL_KEY = original;
    }
    resetFalAuthProbeCache();
  }
});

test('classifyLiveProbeOutcome maps HTTP 200, 401, 403, 429, 5xx, network errors, and uninitialized states', () => {
  assert.equal(classifyLiveProbeOutcome(null, 'NOT_CONFIGURED', false), 'not_sent');
  assert.equal(classifyLiveProbeOutcome(200, 'CONNECTED', true), 'success');
  assert.equal(classifyLiveProbeOutcome(401, 'INVALID_KEY', true), '401');
  assert.equal(classifyLiveProbeOutcome(403, 'INSUFFICIENT_PERMISSIONS', true), '403');
  assert.equal(classifyLiveProbeOutcome(429, 'SERVICE_UNAVAILABLE', true), '429');
  assert.equal(classifyLiveProbeOutcome(503, 'SERVICE_UNAVAILABLE', true), '5xx');
  assert.equal(classifyLiveProbeOutcome(null, 'SERVICE_UNAVAILABLE', true), 'network_or_timeout');
});

test('formatAgentError classifies 401, 403, 429, 503, timeout, and unknown errors while redacting secrets', () => {
  const err401 = formatAgentError({
    status: 401,
    message: 'Unauthorized for Key 1234abcd5678:secret9876xyz54321',
  });
  assert.equal(err401.code, 'FAL_INVALID_KEY');
  assert.equal(err401.connectionStatus, 'INVALID_KEY');
  assert.equal(err401.status, 401);
  assert.match(err401.message, /HTTP 401/);
  assert.ok(!err401.message.includes('secret9876xyz54321'));
  assert.ok(err401.message.includes('Key [REDACTED]'));

  const err403 = formatAgentError({
    status: 403,
    message: 'This API key requires the AGENT preset permissions',
  });
  assert.equal(err403.code, 'FAL_INSUFFICIENT_PERMISSIONS');
  assert.equal(err403.connectionStatus, 'INSUFFICIENT_PERMISSIONS');
  assert.equal(err403.status, 403);
  assert.match(err403.message, /HTTP 403/);
  assert.match(err403.message, /AGENT preset permissions/);

  const err429 = formatAgentError({
    status: 429,
    message: 'Too many requests',
  });
  assert.equal(err429.code, 'FAL_RATE_LIMITED');
  assert.equal(err429.connectionStatus, 'SERVICE_UNAVAILABLE');
  assert.equal(err429.status, 429);

  const err503 = formatAgentError({
    status: 503,
    message: 'Upstream gateway unavailable',
  });
  assert.equal(err503.code, 'FAL_SERVICE_UNAVAILABLE');
  assert.equal(err503.connectionStatus, 'SERVICE_UNAVAILABLE');
  assert.equal(err503.status, 503);

  const timeoutErr = new Error('The operation was aborted due to timeout');
  timeoutErr.name = 'TimeoutError';
  const formattedTimeout = formatAgentError(timeoutErr);
  assert.equal(formattedTimeout.code, 'FAL_SERVICE_UNAVAILABLE');
  assert.equal(formattedTimeout.connectionStatus, 'SERVICE_UNAVAILABLE');

  const unknownErr = formatAgentError(new Error('Unexpected response payload'));
  assert.equal(unknownErr.code, 'AGENT_EXECUTION_ERROR');
  assert.equal(unknownErr.connectionStatus, 'UNKNOWN_ERROR');
});

test('formatAgentError preserves prose with the word key while redacting Bearer and raw key pairs', () => {
  const prose = formatAgentError(
    new Error('Add a fal API key with the AGENT permission preset.'),
  );
  assert.equal(
    prose.message,
    'Add a fal API key with the AGENT permission preset.',
  );

  const leakedBearer = formatAgentError(
    new Error('Rejected Bearer supersecret_token_value_123456'),
  );
  assert.ok(!leakedBearer.message.includes('supersecret_token_value_123456'));
  assert.ok(leakedBearer.message.includes('Bearer [REDACTED]'));

  const leakedPair = formatAgentError(
    new Error(
      'Auth failed for 11111111-2222-3333-4444-555555555555:abcdef1234567890abcdef',
    ),
  );
  assert.ok(!leakedPair.message.includes('abcdef1234567890abcdef'));
  assert.ok(leakedPair.message.includes('[REDACTED]'));
});

test('isAllowedFalMediaUrl permits HTTPS fal CDN domains and scoped GCS paths while blocking arbitrary hosts and SSRF targets', () => {
  assert.equal(isAllowedFalMediaUrl('https://v3b.fal.media/files/out.png'), true);
  assert.equal(isAllowedFalMediaUrl('https://fal.ai/assets/clip.mp4'), true);
  assert.equal(
    isAllowedFalMediaUrl('https://storage.googleapis.com/falserverless/demo/out.png'),
    true,
  );
  assert.equal(
    isAllowedFalMediaUrl('https://storage.googleapis.com/fal-cdn/demo/out.png'),
    true,
  );
  assert.equal(
    isAllowedFalMediaUrl('https://storage.googleapis.com/arbitrary-public-bucket/file.png'),
    false,
  );
  assert.equal(isAllowedFalMediaUrl('http://v3b.fal.media/files/out.png'), false);
  assert.equal(
    isAllowedFalMediaUrl('https://user:pass@v3b.fal.media/files/out.png'),
    false,
  );
  assert.equal(
    isAllowedFalMediaUrl('https://v3b.fal.media:8443/files/out.png'),
    false,
  );
  assert.equal(isAllowedFalMediaUrl('https://localhost/secret'), false);
  assert.equal(isAllowedFalMediaUrl('https://[::1]/secret'), false);
  assert.equal(
    isAllowedFalMediaUrl('https://169.254.169.254/latest/meta-data'),
    false,
  );
  assert.equal(isAllowedFalMediaUrl('https://172.16.0.1/internal'), false);
  assert.equal(isAllowedFalMediaUrl('https://127.0.0.1:8080/internal'), false);
  assert.equal(isAllowedFalMediaUrl('https://evil.example.com/file.png'), false);
});

test('isRealFalArtifactId distinguishes genuine fal artifact IDs from client synthetic IDs', () => {
  assert.equal(isRealFalArtifactId('art_01JXYZ9999ABCDEF'), true);
  assert.equal(isRealFalArtifactId('artifact_live_12345'), true);
  assert.equal(isRealFalArtifactId('att_1234567890ab'), false);
  assert.equal(isRealFalArtifactId('ref_1234567890ab'), false);
  assert.equal(isRealFalArtifactId('pref_1234567890ab'), false);
  assert.equal(isRealFalArtifactId('blk_0'), false);
  assert.equal(isRealFalArtifactId('tool_1'), false);
  assert.equal(isRealFalArtifactId('final_0'), false);
  assert.equal(isRealFalArtifactId('art_0'), false);
  assert.equal(isRealFalArtifactId('art_12'), false);
  assert.equal(isRealFalArtifactId(''), false);
  assert.equal(isRealFalArtifactId(undefined), false);
});

test('serializeAgentResponseView preserves pending_submission, usage_cost, and final_artifacts', () => {
  const serialized = serializeAgentResponseView({
    id: 'resp_01JTEST123',
    status: 'in_progress',
    output_text: 'Waiting on tool submission',
    fal: {
      conversation_id: 'conv_01JTEST',
      phase: 'waiting_for_input',
      pending_submission: {
        input_request_id: 'req_01JTEST',
        answer_saved: true,
        error: null,
      },
    },
    final_artifacts: [
      {
        id: 'art_01JFINALMEDIA',
        type: 'fal.artifact',
        kind: 'media',
        media_type: 'image',
        revision: 1,
        files: [
          {
            role: 'primary',
            url: 'https://v3b.fal.media/files/render.png',
            mime_type: 'image/png',
          },
        ],
      },
    ],
    usage: { cost: 0.0425 },
  });

  assert.equal(serialized.id, 'resp_01JTEST123');
  assert.equal(serialized.conversation_id, 'conv_01JTEST');
  assert.deepEqual(serialized.pending_submission, {
    input_request_id: 'req_01JTEST',
    answer_saved: true,
    error: null,
  });
  assert.equal(serialized.usage_cost, 0.0425);
  assert.equal(serialized.final_artifacts.length, 1);
  assert.equal(serialized.final_artifacts[0].id, 'art_01JFINALMEDIA');
});

test('isValidResourceId accepts fal IDs and blocks path traversal or injection', () => {
  assert.equal(isValidResourceId('resp_01JABC123-xyz'), true);
  assert.equal(isValidResourceId('conv_abc:123.45'), true);
  assert.equal(isValidResourceId('../admin'), false);
  assert.equal(isValidResourceId('foo/bar'), false);
  assert.equal(isValidResourceId(''), false);
  assert.equal(isValidResourceId('id with spaces'), false);
});

test('isAllowedDownloadContentType allows media types and rejects HTML/JS', () => {
  assert.equal(isAllowedDownloadContentType('image/png'), true);
  assert.equal(isAllowedDownloadContentType('video/mp4; charset=binary'), true);
  assert.equal(isAllowedDownloadContentType('text/html; charset=utf-8'), false);
  assert.equal(isAllowedDownloadContentType('application/javascript'), false);
});

test('verifyImageMagicBytes validates PNG and JPEG headers and rejects plain text', () => {
  const pngHeader = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  ]);
  assert.equal(verifyImageMagicBytes(pngHeader, 'image/png'), true);
  assert.equal(verifyImageMagicBytes(pngHeader, 'image/jpeg'), false);

  const fakeText = Buffer.from('not really a png image at all');
  assert.equal(verifyImageMagicBytes(fakeText, 'image/png'), false);
});

test('deriveExecutionMode maps CONNECTED to agent, configured 403 to direct, and error states to unavailable', () => {
  assert.equal(deriveExecutionMode('CONNECTED', true), 'agent');
  assert.equal(deriveExecutionMode('INSUFFICIENT_PERMISSIONS', true), 'direct');
  assert.equal(deriveExecutionMode('INSUFFICIENT_PERMISSIONS', false), 'unavailable');
  assert.equal(deriveExecutionMode('INVALID_KEY', true), 'unavailable');
  assert.equal(deriveExecutionMode('NOT_CONFIGURED', false), 'unavailable');
  assert.equal(deriveExecutionMode('SERVICE_UNAVAILABLE', true), 'unavailable');
});

test('buildDirectEndpointPlan selects image, image-to-image, text-to-video, and image-to-video fal endpoints safely', () => {
  const txtImg = buildDirectEndpointPlan('image', 'Editorial watch studio shot');
  assert.equal(txtImg.endpointId, FAL_DIRECT_ENDPOINTS.textToImage);
  assert.equal(txtImg.input.prompt, 'Editorial watch studio shot');

  const img2img = buildDirectEndpointPlan('image', 'Warm rim lighting', [
    'https://evil.example.com/blocked.png',
    'https://v3b.fal.media/files/ref.png',
  ]);
  assert.equal(img2img.endpointId, FAL_DIRECT_ENDPOINTS.imageToImage);
  assert.equal(img2img.input.image_url, 'https://v3b.fal.media/files/ref.png');

  const txtVid = buildDirectEndpointPlan('video', 'Slow camera orbit around glass bottle');
  assert.equal(txtVid.endpointId, FAL_DIRECT_ENDPOINTS.textToVideo);

  const img2vid = buildDirectEndpointPlan('video', 'Gentle steam rising', [
    'https://v3b.fal.media/files/hero.png',
  ], '9:16');
  assert.equal(img2vid.endpointId, FAL_DIRECT_ENDPOINTS.imageToVideo);
  assert.equal(img2vid.input.image_url, 'https://v3b.fal.media/files/hero.png');
  assert.equal(img2vid.input.aspect_ratio, undefined);

  const portraitImg = buildDirectEndpointPlan('image', 'Vertical portrait', [], '9:16');
  assert.equal(portraitImg.input.image_size, 'portrait_16_9');

  const squareImg = buildDirectEndpointPlan('image', 'Square editorial still', [], '1:1');
  assert.equal(squareImg.input.image_size, 'square_hd');

  const wideImg = buildDirectEndpointPlan('image', 'Wide cinema frame', [], '16:9');
  assert.equal(wideImg.input.image_size, 'landscape_16_9');
});

test('normalizeDirectResultToSnapshot converts direct image and video outputs into valid AgentSnapshot media artifacts', () => {
  const imgSnapshot = normalizeDirectResultToSnapshot({
    responseId: 'direct_1',
    mode: 'image',
    endpointId: FAL_DIRECT_ENDPOINTS.textToImage,
    data: {
      images: [
        {
          url: 'https://v3b.fal.media/files/direct-img.png',
          width: 1024,
          height: 768,
          content_type: 'image/png',
        },
      ],
    },
    requestId: 'req_img_1',
    startedAt: 1_700_000_000_000,
    sequenceNumber: 3,
  });

  assert.equal(imgSnapshot.executionMode, 'direct');
  assert.equal(imgSnapshot.status, 'completed');
  assert.equal(imgSnapshot.final_artifacts.length, 1);
  assert.equal(
    imgSnapshot.final_artifacts[0].files?.[0]?.url,
    'https://v3b.fal.media/files/direct-img.png',
  );
  assert.equal(isRealFalArtifactId(imgSnapshot.final_artifacts[0].id), false);

  const vidSnapshot = normalizeDirectResultToSnapshot({
    responseId: 'direct_2',
    mode: 'video',
    endpointId: FAL_DIRECT_ENDPOINTS.textToVideo,
    data: {
      video: {
        url: 'https://v3b.fal.media/files/direct-vid.mp4',
        content_type: 'video/mp4',
      },
    },
    requestId: 'req_vid_1',
    startedAt: 1_700_000_000_000,
    sequenceNumber: 4,
  });

  assert.equal(vidSnapshot.executionMode, 'direct');
  assert.equal(vidSnapshot.final_artifacts[0].media_type, 'video');
  assert.equal(
    vidSnapshot.final_artifacts[0].files?.[0]?.url,
    'https://v3b.fal.media/files/direct-vid.mp4',
  );

  assert.throws(() =>
    normalizeDirectResultToSnapshot({
      responseId: 'direct_3',
      mode: 'image',
      endpointId: FAL_DIRECT_ENDPOINTS.textToImage,
      data: { images: [{ url: 'https://untrusted.example.com/img.png' }] },
      startedAt: 1_700_000_000_000,
      sequenceNumber: 1,
    }),
  );
});

test('formatAgentError extracts upstream body.detail for 402, billing 403, permission 403, and 422 validation errors while redacting secrets', () => {
  const originalKey = process.env.FAL_KEY;
  process.env.FAL_KEY = 'keytest123:supersecretvalue9876';

  try {
    const paymentErr = Object.assign(new Error('Payment Required'), {
      status: 402,
      body: { detail: 'Insufficient balance to run model' },
    });
    const formatted402 = formatAgentError(paymentErr);
    assert.equal(formatted402.code, 'FAL_INSUFFICIENT_CREDITS');
    assert.equal(formatted402.httpStatus, 402);
    assert.equal(formatted402.connectionStatus, 'UNKNOWN_ERROR');
    assert.match(formatted402.message, /Insufficient balance to run model/);

    const billing403 = Object.assign(new Error('Forbidden'), {
      status: 403,
      body: { detail: 'Exhausted balance. User is locked. Top up at fal.ai.' },
    });
    const formattedBilling403 = formatAgentError(billing403);
    assert.equal(formattedBilling403.code, 'FAL_INSUFFICIENT_CREDITS');
    assert.equal(formattedBilling403.httpStatus, 403);
    assert.equal(formattedBilling403.connectionStatus, 'UNKNOWN_ERROR');
    assert.match(formattedBilling403.message, /Exhausted balance/);

    const perm403 = Object.assign(new Error('Forbidden'), {
      status: 403,
      body: { detail: 'Key leaked supersecretvalue9876 lacks AGENT preset' },
    });
    const formattedPerm403 = formatAgentError(perm403);
    assert.equal(formattedPerm403.code, 'FAL_INSUFFICIENT_PERMISSIONS');
    assert.equal(formattedPerm403.httpStatus, 403);
    assert.equal(formattedPerm403.connectionStatus, 'INSUFFICIENT_PERMISSIONS');
    assert.ok(!formattedPerm403.message.includes('supersecretvalue9876'));
    assert.match(formattedPerm403.message, /\[REDACTED\]/);

    const validation422 = Object.assign(new Error('Unprocessable Entity'), {
      status: 422,
      body: {
        detail: [
          {
            loc: ['body', 'image_size'],
            msg: "Input should be 'portrait_16_9' or 'landscape_16_9'",
          },
        ],
      },
    });
    const formatted422 = formatAgentError(validation422);
    assert.equal(formatted422.code, 'FAL_VALIDATION_ERROR');
    assert.equal(formatted422.httpStatus, 422);
    assert.match(formatted422.message, /image_size: Input should be 'portrait_16_9'/);
  } finally {
    if (originalKey === undefined) delete process.env.FAL_KEY;
    else process.env.FAL_KEY = originalKey;
  }
});
