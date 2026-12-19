import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createExpressApp } from '../../server';
import { resetFalAuthProbeCache } from './fal';
import {
  clearAllSessionFalKeysForTests,
  clearClaimedEvaluatorForTests,
} from './auth';

let server: Server;
let baseUrl = '';
let authCookie = '';

const TEST_EMAIL = 'evaluator@creativeflow.test';
const TEST_PASSWORD = 'test-evaluator-password-99';
const TEST_AUTH_SECRET = 'test-session-signing-secret-for-suite';

const originalFalKey = process.env.FAL_KEY;
const originalAuthSecret = process.env.AUTH_SECRET;
const originalEvaluatorEmail = process.env.EVALUATOR_EMAIL;
const originalEvaluatorPassword = process.env.EVALUATOR_PASSWORD;

function extractCookiePair(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header on auth response');
  return setCookieHeader.split(';')[0];
}

async function loginToServer(targetBaseUrl: string): Promise<{
  cookie: string;
  setCookieHeader: string;
}> {
  const loginRes = await fetch(`${targetBaseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
  });
  assert.equal(loginRes.status, 200);
  const setCookie = loginRes.headers.get('set-cookie') || '';
  return {
    cookie: extractCookiePair(setCookie),
    setCookieHeader: setCookie,
  };
}

before(async () => {
  delete process.env.FAL_KEY;
  process.env.AUTH_SECRET = TEST_AUTH_SECRET;
  process.env.EVALUATOR_EMAIL = TEST_EMAIL;
  process.env.EVALUATOR_PASSWORD = TEST_PASSWORD;
  clearClaimedEvaluatorForTests();
  resetFalAuthProbeCache();

  const app = await createExpressApp({
    attachFrontend: false,
    rateLimitMax: 80,
    authRateLimitMax: 80,
  });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  const login = await loginToServer(baseUrl);
  authCookie = login.cookie;
});

after(async () => {
  if (originalFalKey === undefined) delete process.env.FAL_KEY;
  else process.env.FAL_KEY = originalFalKey;

  if (originalAuthSecret === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = originalAuthSecret;

  if (originalEvaluatorEmail === undefined) delete process.env.EVALUATOR_EMAIL;
  else process.env.EVALUATOR_EMAIL = originalEvaluatorEmail;

  if (originalEvaluatorPassword === undefined) {
    delete process.env.EVALUATOR_PASSWORD;
  } else {
    process.env.EVALUATOR_PASSWORD = originalEvaluatorPassword;
  }

  clearClaimedEvaluatorForTests();
  resetFalAuthProbeCache();
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Unauthenticated requests to all /api/agent/* and /api/media/* routes return 401 UNAUTHORIZED', async () => {
  const endpoints: Array<{ method: string; path: string; body?: unknown }> = [
    { method: 'GET', path: '/api/agent/health?force=1' },
    { method: 'POST', path: '/api/agent/upload', body: {} },
    { method: 'POST', path: '/api/agent/import-reference', body: {} },
    { method: 'POST', path: '/api/agent/stream', body: { prompt: 'hello' } },
    { method: 'POST', path: '/api/agent/plan/run', body: {} },
    { method: 'POST', path: '/api/agent/answer', body: {} },
    { method: 'POST', path: '/api/agent/cancel', body: {} },
    { method: 'GET', path: '/api/agent/responses/resp_123' },
    { method: 'GET', path: '/api/agent/responses/resp_123/stream' },
    {
      method: 'GET',
      path: '/api/media/download?url=https%3A%2F%2Fv3b.fal.media%2Ffiles%2Ftest.png',
    },
  ];

  for (const ep of endpoints) {
    const res = await fetch(`${baseUrl}${ep.path}`, {
      method: ep.method,
      headers: ep.body ? { 'Content-Type': 'application/json' } : undefined,
      body: ep.body ? JSON.stringify(ep.body) : undefined,
    });
    assert.equal(res.status, 401, `Expected 401 for ${ep.method} ${ep.path}`);
    const payload = (await res.json()) as { code?: string };
    assert.equal(payload.code, 'UNAUTHORIZED');
  }
});

test('Auth login, /api/auth/me, tampered cookie rejection, CSRF protection, and logout work end-to-end', async () => {
  // Unauthenticated /api/auth/me reports unauthenticated cleanly
  const anonMe = await fetch(`${baseUrl}/api/auth/me`);
  assert.equal(anonMe.status, 200);
  const anonJson = (await anonMe.json()) as {
    authenticated: boolean;
    user: unknown;
    authMode: string;
  };
  assert.equal(anonJson.authenticated, false);
  assert.equal(anonJson.user, null);
  assert.equal(anonJson.authMode, 'env');

  // Wrong password rejected with 401
  const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: TEST_EMAIL, password: 'wrong-password' }),
  });
  assert.equal(badLogin.status, 401);

  // Valid login sets HttpOnly cookie and grants /api/auth/me access
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
  });
  assert.equal(loginRes.status, 200);
  const setCookie = loginRes.headers.get('set-cookie') || '';
  assert.match(setCookie, /cf_session=/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=(Lax|None)/);
  const sessionCookie = extractCookiePair(setCookie);

  const authedMe = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: sessionCookie },
  });
  assert.equal(authedMe.status, 200);
  const authedJson = (await authedMe.json()) as {
    authenticated: boolean;
    user: { email: string; name: string; role: string };
  };
  assert.equal(authedJson.authenticated, true);
  assert.equal(authedJson.user.email, TEST_EMAIL);

  // Forged cookie is rejected on protected routes
  const forgedHealth = await fetch(`${baseUrl}/api/agent/health`, {
    headers: { Cookie: 'cf_session=v1.Zm9yZ2Vk.invalidsig' },
  });
  assert.equal(forgedHealth.status, 401);

  // Cross-origin mutation rejected by CSRF origin verification
  const csrfRes = await fetch(`${baseUrl}/api/agent/cancel`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: sessionCookie,
      Origin: 'https://evil.example.com',
    },
    body: JSON.stringify({ responseId: 'resp_123' }),
  });
  assert.equal(csrfRes.status, 403);
  const csrfJson = (await csrfRes.json()) as { code?: string };
  assert.equal(csrfJson.code, 'CSRF_ORIGIN_MISMATCH');

  // Logout clears cookie
  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: sessionCookie },
  });
  assert.equal(logoutRes.status, 200);
  const clearHeader = logoutRes.headers.get('set-cookie') || '';
  assert.match(clearHeader, /Max-Age=0/);
});

test('Authenticated GET /api/agent/health returns security headers, non-cached JSON, and NOT_CONFIGURED without secrets', async () => {
  delete process.env.FAL_KEY;
  resetFalAuthProbeCache();

  const res = await fetch(`${baseUrl}/api/agent/health?force=1`, {
    headers: { Cookie: authCookie },
  });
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

test('Authenticated GET /api/agent/health reports INVALID_KEY for malformed FAL_KEY without leaking key text', async () => {
  process.env.FAL_KEY = 'bad_secret_without_colon';
  resetFalAuthProbeCache();

  const res = await fetch(`${baseUrl}/api/agent/health?force=1`, {
    headers: { Cookie: authCookie },
  });
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.ok(!text.includes('bad_secret_without_colon'));
  const body = JSON.parse(text) as Record<string, unknown>;
  assert.equal(body.connectionStatus, 'INVALID_KEY');
  assert.equal(body.httpStatus, 401);

  delete process.env.FAL_KEY;
  resetFalAuthProbeCache();
});

test('Authenticated POST /api/agent/stream validates prompts, conversation IDs, and missing FAL_KEY cleanly', async () => {
  delete process.env.FAL_KEY;

  const emptyRes = await fetch(`${baseUrl}/api/agent/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: authCookie },
    body: JSON.stringify({ prompt: '   ' }),
  });
  assert.equal(emptyRes.status, 400);

  const traversalRes = await fetch(`${baseUrl}/api/agent/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: authCookie },
    body: JSON.stringify({ prompt: 'hello', conversationId: '../secret' }),
  });
  assert.equal(traversalRes.status, 400);
  const traversalJson = (await traversalRes.json()) as { code?: string };
  assert.equal(traversalJson.code, 'INVALID_CONVERSATION_ID');

  const unconfiguredRes = await fetch(`${baseUrl}/api/agent/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: authCookie },
    body: JSON.stringify({ prompt: 'Cinematic glass bottle' }),
  });
  assert.equal(unconfiguredRes.status, 503);
  const unconfiguredJson = (await unconfiguredRes.json()) as { code?: string };
  assert.equal(unconfiguredJson.code, 'FAL_KEY_MISSING');
});

test('Authenticated /plan/run, /answer, /cancel and GET /responses/:id enforce resource ID & answer validation', async () => {
  const badPlan = await fetch(`${baseUrl}/api/agent/plan/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: authCookie },
    body: JSON.stringify({ planId: '../bad', conversationId: 'conv_1' }),
  });
  assert.equal(badPlan.status, 400);

  const badAnswer = await fetch(`${baseUrl}/api/agent/answer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: authCookie },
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
    headers: { 'Content-Type': 'application/json', Cookie: authCookie },
    body: JSON.stringify({ responseId: '../escape' }),
  });
  assert.equal(badCancel.status, 400);

  const badRetrieve = await fetch(`${baseUrl}/api/agent/responses/..%2Fsecret`, {
    headers: { Cookie: authCookie },
  });
  assert.equal(badRetrieve.status, 400);

  const badResume = await fetch(
    `${baseUrl}/api/agent/responses/..%2Fsecret/stream`,
    { headers: { Cookie: authCookie } },
  );
  assert.equal(badResume.status, 400);
});

test('Authenticated POST /api/agent/upload enforces MIME allowlist, strict base64, and image magic-byte signatures', async () => {
  const unsupportedMime = await fetch(`${baseUrl}/api/agent/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: authCookie },
    body: JSON.stringify({
      dataBase64: 'AAAA',
      mimeType: 'video/mp4',
      fileName: 'clip.mp4',
    }),
  });
  assert.equal(unsupportedMime.status, 415);

  const badBase64 = await fetch(`${baseUrl}/api/agent/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: authCookie },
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
    headers: { 'Content-Type': 'application/json', Cookie: authCookie },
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

test('Authenticated /api/media/download and /api/agent/import-reference block non-allowlisted and SSRF URLs', async () => {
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
      { headers: { Cookie: authCookie } },
    );
    assert.equal(dlRes.status, 400, `Expected 400 for download URL: ${url}`);
    const dlJson = (await dlRes.json()) as { code?: string };
    assert.equal(dlJson.code, 'INVALID_MEDIA_URL');

    const impRes = await fetch(`${baseUrl}/api/agent/import-reference`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: authCookie },
      body: JSON.stringify({ url, name: 'ref.png' }),
    });
    assert.equal(impRes.status, 400, `Expected 400 for import URL: ${url}`);
  }
});

test('Malformed JSON returns structured 400 JSON and unknown /api routes return structured 404 JSON', async () => {
  const malformed = await fetch(`${baseUrl}/api/agent/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: authCookie },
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

test('Rate limiter enforces 429 RATE_LIMITED when authenticated mutation quota is exceeded', async () => {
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

    const { cookie: limitedCookie } = await loginToServer(limitedUrl);

    const r1 = await fetch(`${limitedUrl}/api/agent/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: limitedCookie },
      body: JSON.stringify({ prompt: '' }),
    });
    assert.equal(r1.status, 400);

    const r2 = await fetch(`${limitedUrl}/api/agent/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: limitedCookie },
      body: JSON.stringify({ prompt: '' }),
    });
    assert.equal(r2.status, 400);

    const r3 = await fetch(`${limitedUrl}/api/agent/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: limitedCookie },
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

test('POST /api/auth/register creates new creator sessions, rejects duplicates, and preserves evaluator login', async () => {
  const newEmail = 'creator.signup@studio.test';
  const newPassword = 'signup-password-99';

  const weakRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: newEmail, password: 'short' }),
  });
  assert.equal(weakRes.status, 400);

  const registerRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: newEmail,
      password: newPassword,
      name: 'Creator User',
    }),
  });
  assert.equal(registerRes.status, 201);
  const registerJson = (await registerRes.json()) as {
    authenticated: boolean;
    user: { email: string; name: string; role: string };
  };
  assert.equal(registerJson.authenticated, true);
  assert.equal(registerJson.user.email, newEmail);
  assert.equal(registerJson.user.name, 'Creator User');
  assert.equal(registerJson.user.role, 'Studio Creator');

  const creatorCookie = extractCookiePair(registerRes.headers.get('set-cookie'));

  // Newly signed-up session can query /api/auth/me cleanly
  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: creatorCookie },
  });
  assert.equal(meRes.status, 200);
  const meJson = (await meRes.json()) as {
    authenticated: boolean;
    user: { email: string };
  };
  assert.equal(meJson.authenticated, true);
  assert.equal(meJson.user.email, newEmail);

  // Duplicate registration & evaluator email collision rejected with 409
  const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: newEmail, password: newPassword }),
  });
  assert.equal(dupRes.status, 409);

  const evalCollisionRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: TEST_EMAIL, password: newPassword }),
  });
  assert.equal(evalCollisionRes.status, 409);

  // Newly registered user can sign back in via /api/auth/login
  const creatorLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: newEmail, password: newPassword }),
  });
  assert.equal(creatorLoginRes.status, 200);

  // Evaluator credentials continue working seamlessly
  const evalLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
  });
  assert.equal(evalLoginRes.status, 200);
});

test('Dual-Mode fal.ai engine reports executionMode=direct on 403 Agent probe and streams Direct fal.subscribe results', async () => {
  const realFetch = globalThis.fetch;
  process.env.FAL_KEY = 'stdkey1234:stdsecret5678abcd';
  resetFalAuthProbeCache();

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    // Pass local loopback HTTP calls to the Express test server straight through
    if (urlStr.startsWith(baseUrl)) {
      return realFetch(input, init);
    }

    // Simulate fal Agent SDK rejecting a non-AGENT key with HTTP 403
    if (urlStr.includes('fal.ai/api/agent-v2/sdk')) {
      return new Response(
        JSON.stringify({ detail: 'This API key requires the AGENT preset permissions' }),
        {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    }

    // Simulate fal Direct Queue submit/status/result succeeding for the standard key
    if (urlStr.includes('queue.fal.run/fal-ai/flux/requests/req_direct_1/status')) {
      return new Response(
        JSON.stringify({
          status: 'COMPLETED',
          request_id: 'req_direct_1',
          response_url: 'https://queue.fal.run/fal-ai/flux/requests/req_direct_1',
          status_url: 'https://queue.fal.run/fal-ai/flux/requests/req_direct_1/status',
          cancel_url: 'https://queue.fal.run/fal-ai/flux/requests/req_direct_1/cancel',
          logs: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (urlStr.includes('queue.fal.run/fal-ai/flux/requests/req_direct_1')) {
      return new Response(
        JSON.stringify({
          images: [
            {
              url: 'https://v3b.fal.media/files/direct-studio-shot.png',
              width: 1024,
              height: 768,
              content_type: 'image/png',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (urlStr.includes('queue.fal.run/fal-ai/flux/schnell')) {
      return new Response(
        JSON.stringify({
          status: 'IN_QUEUE',
          request_id: 'req_direct_1',
          queue_position: 0,
          response_url: 'https://queue.fal.run/fal-ai/flux/schnell/requests/req_direct_1',
          status_url: 'https://queue.fal.run/fal-ai/flux/schnell/requests/req_direct_1/status',
          cancel_url: 'https://queue.fal.run/fal-ai/flux/schnell/requests/req_direct_1/cancel',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    throw new Error(`Unexpected outbound fetch in test: ${urlStr}`);
  }) as typeof fetch;

  try {
    const healthRes = await realFetch(`${baseUrl}/api/agent/health?force=1`, {
      headers: { Cookie: authCookie },
    });
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as {
      connectionStatus: string;
      executionMode: string;
      directFallbackActive: boolean;
      engine: string;
    };
    assert.equal(healthJson.connectionStatus, 'INSUFFICIENT_PERMISSIONS');
    assert.equal(healthJson.executionMode, 'direct');
    assert.equal(healthJson.directFallbackActive, true);
    assert.equal(healthJson.engine, 'Official fal Direct API');

    const streamRes = await realFetch(`${baseUrl}/api/agent/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: authCookie },
      body: JSON.stringify({ prompt: 'Editorial ceramic vase on warm stone', mode: 'image' }),
    });
    assert.equal(streamRes.status, 200);
    const sseText = await streamRes.text();
    assert.match(sseText, /event: snapshot/);
    assert.match(sseText, /"executionMode":"direct"/);
    assert.match(sseText, /https:\/\/v3b\.fal\.media\/files\/direct-studio-shot\.png/);
    assert.match(sseText, /event: done/);
    assert.ok(!sseText.includes('event: error'));
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.FAL_KEY;
    resetFalAuthProbeCache();
  }
});

test('Multi-user SQLite boards and assets endpoints enforce auth and strict cross-user isolation', async () => {
  const realFetch = globalThis.fetch;
  const originalFalKey = process.env.FAL_KEY;

  process.env.FAL_KEY = 'std_key_id_1234:std_key_secret_5678';
  resetFalAuthProbeCache();

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (urlStr.startsWith(baseUrl)) {
      return realFetch(input, init);
    }
    if (urlStr.includes('fal.ai/api/agent-v2/sdk')) {
      return new Response(
        JSON.stringify({ detail: 'AGENT preset required' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (urlStr.includes('queue.fal.run/fal-ai/flux/requests/req_mu_1/status')) {
      return new Response(
        JSON.stringify({
          status: 'COMPLETED',
          request_id: 'req_mu_1',
          response_url: 'https://queue.fal.run/fal-ai/flux/requests/req_mu_1',
          status_url: 'https://queue.fal.run/fal-ai/flux/requests/req_mu_1/status',
          cancel_url: 'https://queue.fal.run/fal-ai/flux/requests/req_mu_1/cancel',
          logs: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (urlStr.includes('queue.fal.run/fal-ai/flux/requests/req_mu_1')) {
      return new Response(
        JSON.stringify({
          images: [
            {
              url: 'https://v3b.fal.media/files/multiuser-test-shot.png',
              width: 1024,
              height: 1024,
              content_type: 'image/png',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (urlStr.includes('queue.fal.run/fal-ai/flux/schnell')) {
      return new Response(
        JSON.stringify({
          status: 'IN_QUEUE',
          request_id: 'req_mu_1',
          queue_position: 0,
          response_url: 'https://queue.fal.run/fal-ai/flux/schnell/requests/req_mu_1',
          status_url: 'https://queue.fal.run/fal-ai/flux/schnell/requests/req_mu_1/status',
          cancel_url: 'https://queue.fal.run/fal-ai/flux/schnell/requests/req_mu_1/cancel',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    throw new Error(`Unexpected outbound fetch in test: ${urlStr}`);
  }) as typeof fetch;

  try {
    // Unauthenticated requests to boards and assets must return 401
    const unauthBoards = await realFetch(`${baseUrl}/api/boards`);
    assert.equal(unauthBoards.status, 401);
    const unauthAssets = await realFetch(`${baseUrl}/api/assets`);
    assert.equal(unauthAssets.status, 401);

    // Register Creator A and Creator B
    const regA = await realFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Creator A',
        email: 'creator-a@studio.test',
        password: 'password-alpha-123',
      }),
    });
    assert.equal(regA.status, 201);
    const cookieA = regA.headers.get('set-cookie')?.split(';')[0] ?? '';
    assert.ok(cookieA.includes('cf_session='));

    const regB = await realFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Creator B',
        email: 'creator-b@studio.test',
        password: 'password-beta-123',
      }),
    });
    assert.equal(regB.status, 201);
    const cookieB = regB.headers.get('set-cookie')?.split(';')[0] ?? '';
    assert.ok(cookieB.includes('cf_session='));

    // Creator A creates a board and streams a 1:1 generation
    const createBoardRes = await realFetch(`${baseUrl}/api/boards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        title: 'Creator A Studio Board',
        mode: 'image',
        aspectRatio: '1:1',
      }),
    });
    assert.equal(createBoardRes.status, 201);
    const createdBoardJson = (await createBoardRes.json()) as {
      board: { id: string; aspectRatio: string };
    };
    const boardAId = createdBoardJson.board.id;
    assert.equal(createdBoardJson.board.aspectRatio, '1:1');

    const streamRes = await realFetch(`${baseUrl}/api/agent/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        boardId: boardAId,
        prompt: 'Minimal ceramic vessel in soft daylight',
        mode: 'image',
        aspectRatio: '1:1',
      }),
    });
    assert.equal(streamRes.status, 200);
    const sseBody = await streamRes.text();
    assert.match(sseBody, /https:\/\/v3b\.fal\.media\/files\/multiuser-test-shot\.png/);

    // Creator A sees board, messages, and generated asset in SQLite
    const boardsARes = await realFetch(`${baseUrl}/api/boards`, {
      headers: { Cookie: cookieA },
    });
    const boardsA = (await boardsARes.json()) as {
      boards: Array<{ id: string; imageCount: number; previewUrl: string | null }>;
    };
    assert.equal(boardsA.boards.length, 1);
    assert.equal(boardsA.boards[0].id, boardAId);
    assert.equal(boardsA.boards[0].imageCount, 1);

    const msgsARes = await realFetch(`${baseUrl}/api/boards/${boardAId}/messages`, {
      headers: { Cookie: cookieA },
    });
    assert.equal(msgsARes.status, 200);
    const msgsA = (await msgsARes.json()) as { messages: Array<{ id: string }> };
    assert.equal(msgsA.messages.length, 2);

    const assetsARes = await realFetch(`${baseUrl}/api/assets`, {
      headers: { Cookie: cookieA },
    });
    const assetsA = (await assetsARes.json()) as {
      assets: Array<{ id: string; aspectRatio: string; isSaved: boolean }>;
    };
    assert.equal(assetsA.assets.length, 1);
    assert.equal(assetsA.assets[0].aspectRatio, '1:1');
    const assetAId = assetsA.assets[0].id;

    // Creator B sees empty boards/assets and receives 404 for Creator A's resources
    const boardsBRes = await realFetch(`${baseUrl}/api/boards`, {
      headers: { Cookie: cookieB },
    });
    const boardsB = (await boardsBRes.json()) as { boards: unknown[] };
    assert.equal(boardsB.boards.length, 0);

    const assetsBRes = await realFetch(`${baseUrl}/api/assets`, {
      headers: { Cookie: cookieB },
    });
    const assetsB = (await assetsBRes.json()) as { assets: unknown[] };
    assert.equal(assetsB.assets.length, 0);

    const crossMsgRes = await realFetch(`${baseUrl}/api/boards/${boardAId}/messages`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(crossMsgRes.status, 404);

    const crossPatchRes = await realFetch(`${baseUrl}/api/boards/${boardAId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookieB },
      body: JSON.stringify({ title: 'Unauthorized Rename' }),
    });
    assert.equal(crossPatchRes.status, 404);

    const crossStreamRes = await realFetch(`${baseUrl}/api/agent/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieB },
      body: JSON.stringify({
        boardId: boardAId,
        prompt: 'Inject into another board',
        mode: 'image',
      }),
    });
    assert.equal(crossStreamRes.status, 404);

    const crossAssetSave = await realFetch(`${baseUrl}/api/assets/${assetAId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookieB },
      body: JSON.stringify({ isSaved: true }),
    });
    assert.equal(crossAssetSave.status, 404);

    // Creator A bookmarks and then deletes the asset cleanly
    const saveARes = await realFetch(`${baseUrl}/api/assets/${assetAId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ isSaved: true }),
    });
    assert.equal(saveARes.status, 200);
    const savedOnlyRes = await realFetch(`${baseUrl}/api/assets?saved=1`, {
      headers: { Cookie: cookieA },
    });
    const savedOnlyJson = (await savedOnlyRes.json()) as { assets: unknown[] };
    assert.equal(savedOnlyJson.assets.length, 1);

    const delAssetRes = await realFetch(`${baseUrl}/api/assets/${assetAId}`, {
      method: 'DELETE',
      headers: { Cookie: cookieA },
    });
    assert.equal(delAssetRes.status, 200);
  } finally {
    globalThis.fetch = realFetch;
    if (originalFalKey === undefined) {
      delete process.env.FAL_KEY;
    } else {
      process.env.FAL_KEY = originalFalKey;
    }
    resetFalAuthProbeCache();
  }
});

test('Cold-cache 403 from client.agent.stream automatically falls back to Direct fal.ai (9:16 -> portrait_16_9), emits normalized SSE, and persists SQLite asset', async () => {
  const realFetch = globalThis.fetch;
  const savedKey = process.env.FAL_KEY;
  process.env.FAL_KEY = 'coldkey1234:coldsecret5678abcd';
  // Explicitly clear probe cache so /api/agent/health has NOT pre-warmed Direct mode
  resetFalAuthProbeCache();

  let capturedAgentCalls = 0;
  let capturedFluxInput: Record<string, unknown> | undefined;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    if (urlStr.startsWith(baseUrl)) {
      return realFetch(input, init);
    }

    if (urlStr.includes('fal.ai/api/agent-v2/sdk')) {
      capturedAgentCalls += 1;
      return new Response(
        JSON.stringify({ detail: 'AGENT preset permission required' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (urlStr.includes('queue.fal.run/fal-ai/flux/requests/req_cold_1/status')) {
      return new Response(
        JSON.stringify({
          status: 'COMPLETED',
          request_id: 'req_cold_1',
          response_url: 'https://queue.fal.run/fal-ai/flux/requests/req_cold_1',
          status_url: 'https://queue.fal.run/fal-ai/flux/requests/req_cold_1/status',
          cancel_url: 'https://queue.fal.run/fal-ai/flux/requests/req_cold_1/cancel',
          logs: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (urlStr.includes('queue.fal.run/fal-ai/flux/requests/req_cold_1')) {
      return new Response(
        JSON.stringify({
          images: [
            {
              url: 'https://v3b.fal.media/files/cold-fallback-9x16.png',
              width: 576,
              height: 1024,
              content_type: 'image/png',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (urlStr.includes('queue.fal.run/fal-ai/flux/schnell')) {
      capturedFluxInput = init?.body
        ? (JSON.parse(String(init.body)) as Record<string, unknown>)
        : undefined;
      return new Response(
        JSON.stringify({
          status: 'IN_QUEUE',
          request_id: 'req_cold_1',
          queue_position: 0,
          response_url: 'https://queue.fal.run/fal-ai/flux/schnell/requests/req_cold_1',
          status_url: 'https://queue.fal.run/fal-ai/flux/schnell/requests/req_cold_1/status',
          cancel_url: 'https://queue.fal.run/fal-ai/flux/schnell/requests/req_cold_1/cancel',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    throw new Error(`Unexpected outbound fetch in cold-cache fallback test: ${urlStr}`);
  }) as typeof fetch;

  try {
    const regRes = await realFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Fallback Tester',
        email: 'fallback-tester@studio.test',
        password: 'password-fallback-123',
      }),
    });
    assert.equal(regRes.status, 201);
    const cookie = regRes.headers.get('set-cookie')?.split(';')[0] ?? '';

    const streamRes = await realFetch(`${baseUrl}/api/agent/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        prompt: 'Vertical editorial perfume bottle in warm dusk light',
        mode: 'image',
        aspectRatio: '9:16',
      }),
    });
    assert.equal(streamRes.status, 200);
    const sseText = await streamRes.text();

    assert.equal(capturedAgentCalls, 1, 'Expected client.agent.stream to be attempted first');
    const fluxPayload = capturedFluxInput as Record<string, unknown> | undefined;
    assert.ok(fluxPayload, 'Expected Direct fal.ai flux/schnell request');
    assert.equal(fluxPayload.image_size, 'portrait_16_9');
    assert.match(sseText, /event: snapshot/);
    assert.match(sseText, /"executionMode":"direct"/);
    assert.match(sseText, /https:\/\/v3b\.fal\.media\/files\/cold-fallback-9x16\.png/);
    assert.match(sseText, /event: done/);
    assert.ok(!sseText.includes('event: error'));

    const assetsRes = await realFetch(`${baseUrl}/api/assets`, {
      headers: { Cookie: cookie },
    });
    assert.equal(assetsRes.status, 200);
    const assetsJson = (await assetsRes.json()) as {
      assets: Array<{ url: string; aspectRatio: string; type: string }>;
    };
    assert.equal(assetsJson.assets.length, 1);
    assert.equal(
      assetsJson.assets[0].url,
      'https://v3b.fal.media/files/cold-fallback-9x16.png',
    );
    assert.equal(assetsJson.assets[0].aspectRatio, '9:16');
    assert.equal(assetsJson.assets[0].type, 'image');
  } finally {
    globalThis.fetch = realFetch;
    if (savedKey === undefined) delete process.env.FAL_KEY;
    else process.env.FAL_KEY = savedKey;
    resetFalAuthProbeCache();
  }
});

test('Upstream billing 403/402 errors stream structured error event with httpStatus and detail and persist in SQLite messages', async () => {
  const realFetch = globalThis.fetch;
  const savedKey = process.env.FAL_KEY;
  process.env.FAL_KEY = 'billkey1234:billsecret5678abcd';
  resetFalAuthProbeCache();

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    if (urlStr.startsWith(baseUrl)) {
      return realFetch(input, init);
    }

    if (urlStr.includes('fal.ai/api/agent-v2/sdk')) {
      return new Response(
        JSON.stringify({ detail: 'Exhausted balance. User is locked.' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      );
    }

    throw new Error(`Should not fall back to direct mode on exhausted balance: ${urlStr}`);
  }) as typeof fetch;

  try {
    const regRes = await realFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Billing Tester',
        email: 'billing-tester@studio.test',
        password: 'password-billing-123',
      }),
    });
    assert.equal(regRes.status, 201);
    const cookie = regRes.headers.get('set-cookie')?.split(';')[0] ?? '';

    const boardRes = await realFetch(`${baseUrl}/api/boards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ title: 'Billing Error Board', mode: 'image' }),
    });
    const { board } = (await boardRes.json()) as { board: { id: string } };

    const streamRes = await realFetch(`${baseUrl}/api/agent/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        boardId: board.id,
        prompt: 'Minimal architectural courtyard',
        mode: 'image',
      }),
    });
    assert.equal(streamRes.status, 200);
    const sseText = await streamRes.text();
    assert.match(sseText, /event: error/);
    assert.match(sseText, /"code":"FAL_INSUFFICIENT_CREDITS"/);
    assert.match(sseText, /"httpStatus":403/);
    assert.match(sseText, /Exhausted balance/);
    assert.ok(!sseText.includes('billsecret5678abcd'));

    const msgsRes = await realFetch(`${baseUrl}/api/boards/${board.id}/messages`, {
      headers: { Cookie: cookie },
    });
    assert.equal(msgsRes.status, 200);
    const msgsJson = (await msgsRes.json()) as {
      messages: Array<{
        role: string;
        status?: string;
        error?: { code: string; message: string; httpStatus?: number | null };
      }>;
    };
    const assistant = msgsJson.messages.find((m) => m.role === 'assistant');
    assert.equal(assistant?.status, 'failed');
    assert.equal(assistant?.error?.code, 'FAL_INSUFFICIENT_CREDITS');
    assert.equal(assistant?.error?.httpStatus, 403);
    assert.match(assistant?.error?.message ?? '', /Exhausted balance/);
  } finally {
    globalThis.fetch = realFetch;
    if (savedKey === undefined) delete process.env.FAL_KEY;
    else process.env.FAL_KEY = savedKey;
    resetFalAuthProbeCache();
  }
});

test('Session-only BYOK fal.ai key requires auth, validates format, stays session-isolated, never leaks, and clears on logout', async () => {
  const realFetch = globalThis.fetch;
  const savedFalKey = process.env.FAL_KEY;
  delete process.env.FAL_KEY;
  clearAllSessionFalKeysForTests();
  resetFalAuthProbeCache();

  const observedAuthHeaders: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    if (urlStr.startsWith(baseUrl)) {
      return realFetch(input, init);
    }

    const headers = new Headers(init?.headers);
    const authHeader = headers.get('authorization') || '';
    observedAuthHeaders.push(authHeader);

    if (urlStr.includes('fal.ai/api/agent-v2/sdk')) {
      if (authHeader.includes('byoksecret999')) {
        return new Response(JSON.stringify({ data: [], has_more: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ detail: 'Invalid key' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`Unexpected fetch: ${urlStr}`);
  }) as typeof fetch;

  try {
    // 1. Unauthenticated requests rejected
    const unauthPost = await realFetch(`${baseUrl}/api/auth/fal-key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ falKey: 'byokid1234:byoksecret999' }),
    });
    assert.equal(unauthPost.status, 401);

    // 2. Register two isolated users
    const regA = await realFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'BYOK User A',
        email: 'byok-a@studio.test',
        password: 'password-byok-a-123',
      }),
    });
    assert.equal(regA.status, 201);
    const cookieA = regA.headers.get('set-cookie')?.split(';')[0] ?? '';

    const regB = await realFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'BYOK User B',
        email: 'byok-b@studio.test',
        password: 'password-byok-b-123',
      }),
    });
    assert.equal(regB.status, 201);
    const cookieB = regB.headers.get('set-cookie')?.split(';')[0] ?? '';

    // 3. Reject malformed key
    const badRes = await realFetch(`${baseUrl}/api/auth/fal-key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ falKey: 'no-colon-here' }),
    });
    assert.equal(badRes.status, 400);

    // 4. Save valid BYOK key for User A only (never returned in JSON)
    const saveRes = await realFetch(`${baseUrl}/api/auth/fal-key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ falKey: 'byokid1234:byoksecret999' }),
    });
    assert.equal(saveRes.status, 200);
    const saveText = await saveRes.text();
    assert.ok(!saveText.includes('byoksecret999'));
    assert.ok(!saveText.includes('byokid1234'));
    const saveJson = JSON.parse(saveText) as {
      ok: boolean;
      hasCustomFalKey: boolean;
      keySource: string;
    };
    assert.equal(saveJson.ok, true);
    assert.equal(saveJson.hasCustomFalKey, true);
    assert.equal(saveJson.keySource, 'session');

    // 5. User A health probe succeeds using User A's session key
    const healthAText = await (
      await realFetch(`${baseUrl}/api/agent/health?force=1`, {
        headers: { Cookie: cookieA },
      })
    ).text();
    assert.ok(!healthAText.includes('byoksecret999'));
    const healthA = JSON.parse(healthAText) as {
      connectionStatus: string;
      hasCustomFalKey: boolean;
      keySource: string;
    };
    assert.equal(healthA.connectionStatus, 'CONNECTED');
    assert.equal(healthA.hasCustomFalKey, true);
    assert.equal(healthA.keySource, 'session');
    assert.ok(observedAuthHeaders.some((h) => h.includes('byokid1234:byoksecret999')));

    // 6. User B is strictly isolated (cannot see or use User A's BYOK key)
    const healthB = (await (
      await realFetch(`${baseUrl}/api/agent/health?force=1`, {
        headers: { Cookie: cookieB },
      })
    ).json()) as {
      connectionStatus: string;
      hasCustomFalKey: boolean;
      keySource: string;
    };
    assert.equal(healthB.connectionStatus, 'NOT_CONFIGURED');
    assert.equal(healthB.hasCustomFalKey, false);
    assert.equal(healthB.keySource, 'none');

    // 7. Logout clears User A's BYOK key from memory
    const logoutRes = await realFetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookieA },
    });
    assert.equal(logoutRes.status, 200);

    // Re-login as User A (new session token) -> must not have old BYOK key
    const loginA2 = await realFetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'byok-a@studio.test',
        password: 'password-byok-a-123',
      }),
    });
    const cookieA2 = loginA2.headers.get('set-cookie')?.split(';')[0] ?? '';
    const healthA2 = (await (
      await realFetch(`${baseUrl}/api/agent/health?force=1`, {
        headers: { Cookie: cookieA2 },
      })
    ).json()) as {
      hasCustomFalKey: boolean;
      keySource: string;
    };
    assert.equal(healthA2.hasCustomFalKey, false);
    assert.equal(healthA2.keySource, 'none');

    // 8. Save then DELETE /api/auth/fal-key clears explicitly
    await realFetch(`${baseUrl}/api/auth/fal-key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA2 },
      body: JSON.stringify({ falKey: 'byokid1234:byoksecret999' }),
    });
    const delRes = await realFetch(`${baseUrl}/api/auth/fal-key`, {
      method: 'DELETE',
      headers: { Cookie: cookieA2 },
    });
    assert.equal(delRes.status, 200);
    const delJson = (await delRes.json()) as {
      hasCustomFalKey: boolean;
      keySource: string;
    };
    assert.equal(delJson.hasCustomFalKey, false);
    assert.equal(delJson.keySource, 'none');
  } finally {
    globalThis.fetch = realFetch;
    clearAllSessionFalKeysForTests();
    if (savedFalKey === undefined) delete process.env.FAL_KEY;
    else process.env.FAL_KEY = savedFalKey;
    resetFalAuthProbeCache();
  }
});

test('Pollinations FLUX free fallback runs on HTTP 403 exhausted balance for images, stores private SQLite media, supports download/isolation/delete, and stays honest for video', async () => {
  const realFetch = globalThis.fetch;
  const savedFalKey = process.env.FAL_KEY;
  const savedPollKey = process.env.POLLINATIONS_API_KEY;
  process.env.FAL_KEY = 'exhaustedkey:exhaustedsecret123';
  process.env.POLLINATIONS_API_KEY = 'poll_test_secret_token_99';
  resetFalAuthProbeCache();

  // Valid 1x1 PNG binary
  const samplePng = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63f8cfc0f01f00050001ff89993d1d0000000049454e44ae426082',
    'hex',
  );
  let capturedPollinationsUrl = '';
  let capturedPollinationsAuth = '';

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    if (urlStr.startsWith(baseUrl)) {
      return realFetch(input, init);
    }

    if (urlStr.includes('fal.ai/api/agent-v2/sdk')) {
      return new Response(
        JSON.stringify({ detail: 'Exhausted balance. User is locked.' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (urlStr.startsWith('https://gen.pollinations.ai/image/')) {
      capturedPollinationsUrl = urlStr;
      capturedPollinationsAuth = new Headers(init?.headers).get('authorization') || '';
      return new Response(samplePng, {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      });
    }

    throw new Error(`Unexpected fetch: ${urlStr}`);
  }) as typeof fetch;

  try {
    const regOwner = await realFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Fallback Owner',
        email: 'poll-owner@studio.test',
        password: 'password-poll-123',
      }),
    });
    assert.equal(regOwner.status, 201);
    const ownerCookie = regOwner.headers.get('set-cookie')?.split(';')[0] ?? '';

    const regOther = await realFetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Fallback Other',
        email: 'poll-other@studio.test',
        password: 'password-poll-456',
      }),
    });
    assert.equal(regOther.status, 201);
    const otherCookie = regOther.headers.get('set-cookie')?.split(';')[0] ?? '';

    // Health reports pollinationsConfigured: true without hiding fal's honest status
    const health = (await (
      await realFetch(`${baseUrl}/api/agent/health?force=1`, {
        headers: { Cookie: ownerCookie },
      })
    ).json()) as {
      connectionStatus: string;
      pollinationsConfigured: boolean;
    };
    assert.equal(health.pollinationsConfigured, true);
    assert.notEqual(health.connectionStatus, 'CONNECTED');

    const boardRes = await realFetch(`${baseUrl}/api/boards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ title: 'Pollinations Board', mode: 'image' }),
    });
    const { board } = (await boardRes.json()) as { board: { id: string } };

    // 1. Image prompt hits exhausted fal balance -> automatically falls back to Pollinations FLUX
    const imgStream = await realFetch(`${baseUrl}/api/agent/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        boardId: board.id,
        prompt: 'Sunlit glass perfume bottle on basalt stone',
        mode: 'image',
        aspectRatio: '16:9',
      }),
    });
    assert.equal(imgStream.status, 200);
    const imgSse = await imgStream.text();
    assert.ok(!imgSse.includes('poll_test_secret_token_99'));
    assert.ok(!imgSse.includes('exhaustedsecret123'));
    assert.match(imgSse, /"executionMode":"pollinations"/);
    assert.match(imgSse, /"provider":"pollinations"/);
    assert.match(imgSse, /Free Fallback · Pollinations FLUX/);
    assert.match(imgSse, /event: done/);

    assert.match(capturedPollinationsUrl, /model=flux/);
    assert.match(capturedPollinationsUrl, /width=1280&height=720/);
    assert.equal(capturedPollinationsAuth, 'Bearer poll_test_secret_token_99');

    const urlMatch = imgSse.match(/\/api\/media\/local\/([A-Za-z0-9_-]+)/);
    assert.ok(urlMatch, 'Expected local media URL in SSE snapshot');
    const localUrl = urlMatch[0];

    // 2. Owner can fetch and download the local fallback image with nosniff header
    const fetchOwner = await realFetch(`${baseUrl}${localUrl}`, {
      headers: { Cookie: ownerCookie },
    });
    assert.equal(fetchOwner.status, 200);
    assert.equal(fetchOwner.headers.get('content-type'), 'image/png');
    assert.equal(fetchOwner.headers.get('x-content-type-options'), 'nosniff');
    const fetchedBytes = Buffer.from(await fetchOwner.arrayBuffer());
    assert.deepEqual(fetchedBytes, samplePng);

    const dlOwner = await realFetch(
      `${baseUrl}${localUrl}?download=1&filename=perfume-hero.png`,
      { headers: { Cookie: ownerCookie } },
    );
    assert.equal(dlOwner.status, 200);
    assert.match(
      dlOwner.headers.get('content-disposition') ?? '',
      /attachment; filename="perfume-hero\.png"/,
    );

    // 3. Another authenticated user receives 404 (strict user isolation)
    const fetchOther = await realFetch(`${baseUrl}${localUrl}`, {
      headers: { Cookie: otherCookie },
    });
    assert.equal(fetchOther.status, 404);

    // 4. Asset is persisted in /api/assets with model pollinations/flux
    const assetsRes = await realFetch(`${baseUrl}/api/assets`, {
      headers: { Cookie: ownerCookie },
    });
    const assetsJson = (await assetsRes.json()) as {
      assets: Array<{ id: string; url: string; model?: string }>;
    };
    const savedAsset = assetsJson.assets.find((a) => a.url === localUrl);
    assert.ok(savedAsset, 'Fallback asset should be persisted in /api/assets');
    assert.equal(savedAsset.model, 'pollinations/flux');

    // 5. Deleting the asset also cleans up the local_media row
    const delAssetRes = await realFetch(`${baseUrl}/api/assets/${savedAsset.id}`, {
      method: 'DELETE',
      headers: { Cookie: ownerCookie },
    });
    assert.equal(delAssetRes.status, 200);
    const afterDelete = await realFetch(`${baseUrl}${localUrl}`, {
      headers: { Cookie: ownerCookie },
    });
    assert.equal(afterDelete.status, 404);

    // 6. Video prompt with exhausted balance returns honest error (no fake video fallback)
    const vidStream = await realFetch(`${baseUrl}/api/agent/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        boardId: board.id,
        prompt: 'Slow dolly shot around glass bottle',
        mode: 'video',
      }),
    });
    const vidSse = await vidStream.text();
    assert.match(vidSse, /event: error/);
    assert.match(vidSse, /"code":"FAL_INSUFFICIENT_CREDITS"/);
    assert.match(vidSse, /image generation only/i);
  } finally {
    globalThis.fetch = realFetch;
    if (savedFalKey === undefined) delete process.env.FAL_KEY;
    else process.env.FAL_KEY = savedFalKey;
    if (savedPollKey === undefined) delete process.env.POLLINATIONS_API_KEY;
    else process.env.POLLINATIONS_API_KEY = savedPollKey;
    resetFalAuthProbeCache();
  }
});


