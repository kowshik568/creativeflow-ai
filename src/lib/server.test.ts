import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createExpressApp } from '../../server';
import { resetFalAuthProbeCache } from './fal';

let server: Server;
let baseUrl = '';
const originalFalKey = process.env.FAL_KEY;

before(async () => {
  delete process.env.FAL_KEY;
  resetFalAuthProbeCache();
  const app = await createExpressApp({ attachFrontend: false, rateLimitMax: 20 });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  if (originalFalKey === undefined) {
    delete process.env.FAL_KEY;
  } else {
    process.env.FAL_KEY = originalFalKey;
  }
  resetFalAuthProbeCache();
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('GET /api/agent/health returns security headers, non-cached JSON, and NOT_CONFIGURED without secrets', async () => {
  delete process.env.FAL_KEY;
  resetFalAuthProbeCache();

  const res = await fetch(`${baseUrl}/api/agent/health?force=1`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.match(res.headers.get('cache-control') || '', /no-store/);

  const body = (await res.json()) as Record<string, unknown>;
  assert.equal(body.provider, 'fal');
  assert.equal(body.connectionStatus, 'NOT_CONFIGURED');
  assert.equal(body.configured, false);
  const diagnostics = body.diagnostics as Record<string, unknown>;
  assert.equal(diagnostics.falKeyPresent, false);
  assert.equal(diagnostics.clientInitialized, false);
  assert.equal(diagnostics.probeSucceeded, false);
  assert.equal(diagnostics.liveOutcome, 'not_sent');
});

test('GET /api/agent/health reports INVALID_KEY for malformed FAL_KEY without leaking key text', async () => {
  process.env.FAL_KEY = 'bad_secret_without_colon';
  resetFalAuthProbeCache();

  const res = await fetch(`${baseUrl}/api/agent/health?force=1`);
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.ok(!text.includes('bad_secret_without_colon'));
  const body = JSON.parse(text) as Record<string, unknown>;
  assert.equal(body.connectionStatus, 'INVALID_KEY');
  assert.equal(body.httpStatus, 401);

  delete process.env.FAL_KEY;
  resetFalAuthProbeCache();
});

test('POST /api/agent/stream validates prompts, conversation IDs, and missing FAL_KEY cleanly', async () => {
  delete process.env.FAL_KEY;

  const emptyRes = await fetch(`${baseUrl}/api/agent/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: '   ' }),
  });
  assert.equal(emptyRes.status, 400);

  const traversalRes = await fetch(`${baseUrl}/api/agent/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'hello', conversationId: '../secret' }),
  });
  assert.equal(traversalRes.status, 400);
  const traversalJson = (await traversalRes.json()) as { code?: string };
  assert.equal(traversalJson.code, 'INVALID_CONVERSATION_ID');

  const unconfiguredRes = await fetch(`${baseUrl}/api/agent/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'Cinematic glass bottle' }),
  });
  assert.equal(unconfiguredRes.status, 503);
  const unconfiguredJson = (await unconfiguredRes.json()) as { code?: string };
  assert.equal(unconfiguredJson.code, 'FAL_KEY_MISSING');
});

test('POST /api/agent/plan/run, /answer, /cancel and GET /responses/:id enforce resource ID & answer validation', async () => {
  const badPlan = await fetch(`${baseUrl}/api/agent/plan/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ planId: '../bad', conversationId: 'conv_1' }),
  });
  assert.equal(badPlan.status, 400);

  const badAnswer = await fetch(`${baseUrl}/api/agent/answer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      responseId: 'resp_123',
      inputRequestId: 'req_123',
      answer: { invalid: true },
    }),
  });
  assert.equal(badAnswer.status, 400);
  const badAnswerJson = (await badAnswer.json()) as { code?: string };
  assert.equal(badAnswerJson.code, 'INVALID_ANSWER_SHAPE');

  const badCancel = await fetch(`${baseUrl}/api/agent/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ responseId: '../escape' }),
  });
  assert.equal(badCancel.status, 400);

  const badRetrieve = await fetch(`${baseUrl}/api/agent/responses/..%2Fsecret`);
  assert.equal(badRetrieve.status, 400);

  const badResume = await fetch(`${baseUrl}/api/agent/responses/..%2Fsecret/stream`);
  assert.equal(badResume.status, 400);
});

test('POST /api/agent/upload enforces MIME allowlist, strict base64, and image magic-byte signatures', async () => {
  const unsupportedMime = await fetch(`${baseUrl}/api/agent/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      dataBase64: 'AAAA',
      mimeType: 'video/mp4',
      fileName: 'clip.mp4',
    }),
  });
  assert.equal(unsupportedMime.status, 415);

  const badBase64 = await fetch(`${baseUrl}/api/agent/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      dataBase64: '***not-base64***',
      mimeType: 'image/png',
      fileName: 'bad.png',
    }),
  });
  assert.equal(badBase64.status, 400);
  const badBase64Json = (await badBase64.json()) as { code?: string };
  assert.equal(badBase64Json.code, 'INVALID_UPLOAD_ENCODING');

  const spoofedPng = await fetch(`${baseUrl}/api/agent/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      dataBase64: Buffer.from('<html><script>alert(1)</script></html>').toString('base64'),
      mimeType: 'image/png',
      fileName: 'fake.png',
    }),
  });
  assert.equal(spoofedPng.status, 400);
  const spoofedJson = (await spoofedPng.json()) as { code?: string };
  assert.equal(spoofedJson.code, 'INVALID_IMAGE_CONTENT');
});

test('GET /api/media/download and POST /api/agent/import-reference block non-allowlisted and SSRF URLs', async () => {
  const blockedUrls = [
    'http://169.254.169.254/latest/meta-data/',
    'https://evil.example.com/image.png',
    'https://storage.googleapis.com/untrusted-bucket/file.png',
    'https://user:pass@v3b.fal.media/files/img.png',
    'https://v3b.fal.media:8443/files/img.png',
    'http://127.0.0.1:3000/api/agent/health',
  ];

  for (const url of blockedUrls) {
    const dlRes = await fetch(
      `${baseUrl}/api/media/download?url=${encodeURIComponent(url)}`,
    );
    assert.equal(dlRes.status, 400, `Expected 400 for download URL: ${url}`);
    const dlJson = (await dlRes.json()) as { code?: string };
    assert.equal(dlJson.code, 'INVALID_MEDIA_URL');

    const impRes = await fetch(`${baseUrl}/api/agent/import-reference`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, name: 'ref.png' }),
    });
    assert.equal(impRes.status, 400, `Expected 400 for import URL: ${url}`);
  }
});

test('Malformed JSON returns structured 400 JSON and unknown /api routes return structured 404 JSON', async () => {
  const malformed = await fetch(`${baseUrl}/api/agent/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{broken-json',
  });
  assert.equal(malformed.status, 400);
  const malformedJson = (await malformed.json()) as { code?: string };
  assert.equal(malformedJson.code, 'INVALID_JSON');

  const notFound = await fetch(`${baseUrl}/api/does-not-exist`);
  assert.equal(notFound.status, 404);
  const notFoundJson = (await notFound.json()) as { code?: string };
  assert.equal(notFoundJson.code, 'NOT_FOUND');
});

test('Rate limiter enforces 429 RATE_LIMITED when mutation quota is exceeded', async () => {
  const limitedApp = await createExpressApp({
    attachFrontend: false,
    rateLimitMax: 2,
  });
  let limitedServer: Server | null = null;
  try {
    const limitedUrl = await new Promise<string>((resolve) => {
      limitedServer = limitedApp.listen(0, '127.0.0.1', () => {
        const addr = limitedServer!.address() as AddressInfo;
        resolve(`http://127.0.0.1:${addr.port}`);
      });
    });

    const r1 = await fetch(`${limitedUrl}/api/agent/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: '' }),
    });
    assert.equal(r1.status, 400);

    const r2 = await fetch(`${limitedUrl}/api/agent/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: '' }),
    });
    assert.equal(r2.status, 400);

    const r3 = await fetch(`${limitedUrl}/api/agent/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: '' }),
    });
    assert.equal(r3.status, 429);
    const r3Json = (await r3.json()) as { code?: string };
    assert.equal(r3Json.code, 'RATE_LIMITED');
  } finally {
    if (limitedServer) {
      await new Promise<void>((resolve) => limitedServer!.close(() => resolve()));
    }
  }
});
