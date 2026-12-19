import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  claimFirstRunEvaluator,
  clearClaimedEvaluatorForTests,
  clearRegisteredUsersForTests,
  getAuthConfigMode,
  parseCookieHeader,
  registerNewUser,
  signSessionToken,
  timingSafeEqualStrings,
  verifyEvaluatorCredentials,
  verifyPasswordScrypt,
  verifySessionToken,
  hashPasswordScrypt,
} from './auth';

const origEmail = process.env.EVALUATOR_EMAIL;
const origPass = process.env.EVALUATOR_PASSWORD;
const origSecret = process.env.AUTH_SECRET;

beforeEach(() => {
  delete process.env.EVALUATOR_EMAIL;
  delete process.env.EVALUATOR_PASSWORD;
  delete process.env.AUTH_SECRET;
  clearClaimedEvaluatorForTests();
});

after(() => {
  if (origEmail === undefined) delete process.env.EVALUATOR_EMAIL;
  else process.env.EVALUATOR_EMAIL = origEmail;

  if (origPass === undefined) delete process.env.EVALUATOR_PASSWORD;
  else process.env.EVALUATOR_PASSWORD = origPass;

  if (origSecret === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = origSecret;

  clearClaimedEvaluatorForTests();
});

test('signSessionToken and verifySessionToken roundtrip valid session and reject tampered or expired tokens', () => {
  process.env.AUTH_SECRET = 'test-signing-secret-material-xyz';
  const now = 1_700_000_000_000;
  const token = signSessionToken(
    {
      email: 'evaluator@studio.test',
      name: 'Evaluator',
      role: 'Studio Evaluator',
    },
    600,
    now,
  );

  const verified = verifySessionToken(token, now + 300_000);
  assert.deepEqual(verified, {
    email: 'evaluator@studio.test',
    name: 'Evaluator',
    role: 'Studio Evaluator',
  });

  // Expired token must be rejected
  assert.equal(verifySessionToken(token, now + 601_000), null);

  // Tampered payload/signature must be rejected
  const parts = token.split('.');
  const tamperedPayload = Buffer.from(
    JSON.stringify({
      sub: 'admin@studio.test',
      name: 'Admin',
      role: 'Owner',
      iat: Math.floor(now / 1000),
      exp: Math.floor(now / 1000) + 600,
    }),
  ).toString('base64url');
  assert.equal(
    verifySessionToken(`${parts[0]}.${tamperedPayload}.${parts[2]}`, now),
    null,
  );
  assert.equal(verifySessionToken(`${parts[0]}.${parts[1]}.bad-sig`, now), null);
});

test('timingSafeEqualStrings matches identical values and rejects different lengths safely', () => {
  assert.equal(timingSafeEqualStrings('alpha-secret', 'alpha-secret'), true);
  assert.equal(timingSafeEqualStrings('alpha-secret', 'alpha-secre'), false);
  assert.equal(timingSafeEqualStrings('alpha-secret', 'beta'), false);
  assert.equal(timingSafeEqualStrings('', ''), true);
});

test('scrypt password hashing verifies matching password and rejects wrong password', () => {
  const hashed = hashPasswordScrypt('correct-horse-battery-staple');
  assert.ok(!hashed.includes('correct-horse-battery-staple'));
  assert.equal(verifyPasswordScrypt('correct-horse-battery-staple', hashed), true);
  assert.equal(verifyPasswordScrypt('wrong-password', hashed), false);
});

test('env credentials verify cleanly and always override unconfigured setup mode', () => {
  assert.equal(getAuthConfigMode(), 'setup_required');

  process.env.EVALUATOR_EMAIL = 'Eval@Example.COM';
  process.env.EVALUATOR_PASSWORD = 'demo-password-123';
  assert.equal(getAuthConfigMode(), 'env');

  const okResult = verifyEvaluatorCredentials('eval@example.com', 'demo-password-123');
  assert.equal(okResult.ok, true);
  if (okResult.ok) {
    assert.equal(okResult.user.email, 'eval@example.com');
  }

  const badResult = verifyEvaluatorCredentials('eval@example.com', 'wrong');
  assert.equal(badResult.ok, false);
  if (!badResult.ok) {
    assert.equal(badResult.status, 401);
  }

  const claimBlocked = claimFirstRunEvaluator('other@example.com', 'password1234');
  assert.equal(claimBlocked.ok, false);
  if (!claimBlocked.ok) {
    assert.equal(claimBlocked.code, 'SETUP_ALREADY_CLAIMED');
  }
});

test('first-run setup claims once when env vars are unset and locks subsequent setup calls', () => {
  assert.equal(getAuthConfigMode(), 'setup_required');

  const weakRes = claimFirstRunEvaluator('tester@example.com', 'short');
  assert.equal(weakRes.ok, false);

  const claimRes = claimFirstRunEvaluator('Tester@Example.com', 'strong-pass-99');
  assert.equal(claimRes.ok, true);
  assert.equal(getAuthConfigMode(), 'setup_claimed');

  const secondClaim = claimFirstRunEvaluator('attacker@example.com', 'another-pass-99');
  assert.equal(secondClaim.ok, false);
  if (!secondClaim.ok) {
    assert.equal(secondClaim.status, 409);
  }

  const loginOk = verifyEvaluatorCredentials('tester@example.com', 'strong-pass-99');
  assert.equal(loginOk.ok, true);

  const loginFail = verifyEvaluatorCredentials('tester@example.com', 'wrong-pass');
  assert.equal(loginFail.ok, false);
});

test('cookie builders emit proper HttpOnly, SameSite, and Secure flags per protocol', () => {
  const httpCookie = buildSessionCookieHeader('v1.a.b', { isHttps: false, maxAgeSeconds: 120 });
  assert.match(httpCookie, /cf_session=v1\.a\.b/);
  assert.match(httpCookie, /HttpOnly/);
  assert.match(httpCookie, /SameSite=Lax/);
  assert.ok(!/;\s*Secure/.test(httpCookie));

  const httpsCookie = buildSessionCookieHeader('v1.a.b', { isHttps: true, maxAgeSeconds: 120 });
  assert.match(httpsCookie, /HttpOnly/);
  assert.match(httpsCookie, /Secure/);
  assert.match(httpsCookie, /SameSite=None/);
  assert.match(httpsCookie, /Partitioned/);

  const cleared = buildClearSessionCookieHeader({ isHttps: true });
  assert.match(cleared, /Max-Age=0/);
  assert.match(cleared, /Secure/);

  const parsed = parseCookieHeader('other=1; cf_session=v1.payload.sig; theme=dark');
  assert.equal(parsed.cf_session, 'v1.payload.sig');
});

test('registerNewUser validates inputs, prevents collisions with evaluator/existing users, and supports login alongside env credentials', () => {
  process.env.EVALUATOR_EMAIL = 'eval@example.com';
  process.env.EVALUATOR_PASSWORD = 'eval-password-123';
  clearRegisteredUsersForTests();

  const badEmail = registerNewUser('not-an-email', 'strong-pass-1');
  assert.equal(badEmail.ok, false);
  if (!badEmail.ok) assert.equal(badEmail.code, 'INVALID_EMAIL');

  const weakPass = registerNewUser('creator@example.com', '1234');
  assert.equal(weakPass.ok, false);
  if (!weakPass.ok) assert.equal(weakPass.code, 'WEAK_PASSWORD');

  const evalCollision = registerNewUser('Eval@Example.COM', 'creator-pass-99');
  assert.equal(evalCollision.ok, false);
  if (!evalCollision.ok) {
    assert.equal(evalCollision.status, 409);
    assert.equal(evalCollision.code, 'EMAIL_ALREADY_EXISTS');
  }

  const created = registerNewUser('Creator@Studio.Dev', 'creator-pass-99', 'Ada Lovelace');
  assert.equal(created.ok, true);
  if (created.ok) {
    assert.equal(created.user.email, 'creator@studio.dev');
    assert.equal(created.user.name, 'Ada Lovelace');
    assert.equal(created.user.role, 'Studio Creator');
  }

  const dup = registerNewUser('creator@studio.dev', 'another-pass-99');
  assert.equal(dup.ok, false);
  if (!dup.ok) assert.equal(dup.status, 409);

  // Registered creator signs in cleanly
  const creatorLogin = verifyEvaluatorCredentials('CREATOR@studio.dev', 'creator-pass-99');
  assert.equal(creatorLogin.ok, true);

  // Wrong password rejected
  const creatorBadPass = verifyEvaluatorCredentials('creator@studio.dev', 'wrong-pass');
  assert.equal(creatorBadPass.ok, false);
  if (!creatorBadPass.ok) assert.equal(creatorBadPass.status, 401);

  // Primary evaluator env credentials still sign in cleanly
  const evalLogin = verifyEvaluatorCredentials('eval@example.com', 'eval-password-123');
  assert.equal(evalLogin.ok, true);
});
