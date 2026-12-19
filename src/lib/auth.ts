import crypto from 'node:crypto';
import type express from 'express';
import type { AuthConfigMode, AuthSessionUser } from '../types/agent.ts';
import {
  clearAllUsersForTests,
  countUsers,
  deriveStableUserId,
  findUserByEmail,
  findUserById,
  upsertUser,
} from './db.ts';

export const SESSION_COOKIE_NAME = 'cf_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

// Ephemeral fallback secret generated per server boot when AUTH_SECRET is unset.
// Never uses a static hardcoded fallback secret.
const EPHEMERAL_AUTH_SECRET = crypto.randomBytes(32).toString('hex');

const MAX_REGISTERED_USERS = 1000;
let claimedEvaluatorEmail: string | null = null;

export function getAuthSecret(): string {
  const configured = (process.env.AUTH_SECRET || '').trim();
  return configured.length > 0 ? configured : EPHEMERAL_AUTH_SECRET;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailFormat(email: string): boolean {
  const normalized = normalizeEmail(email);
  return (
    normalized.length >= 5 &&
    normalized.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized)
  );
}

export function deriveDisplayNameFromEmail(email: string): string {
  const localPart = normalizeEmail(email).split('@')[0] || 'evaluator';
  const words = localPart
    .split(/[._-]+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1));
  return words.length > 0 ? words.join(' ') : 'Studio Evaluator';
}

/**
 * Constant-time equality over SHA-256 digests so string length mismatches
 * never short-circuit timing comparisons.
 */
export function timingSafeEqualStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const expected = Buffer.from(hexHash, 'hex');
    const actual = crypto.scryptSync(password, salt, 64);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function hasEnvEvaluatorCredentials(): boolean {
  const email = (process.env.EVALUATOR_EMAIL || '').trim();
  const password = process.env.EVALUATOR_PASSWORD || '';
  return email.length > 0 && password.length > 0;
}

export function getAuthConfigMode(): AuthConfigMode {
  if (hasEnvEvaluatorCredentials()) return 'env';
  if (claimedEvaluatorEmail || countUsers() > 0) return 'setup_claimed';
  return 'setup_required';
}

export function clearRegisteredUsersForTests(): void {
  clearAllUsersForTests();
}

export function clearClaimedEvaluatorForTests(): void {
  claimedEvaluatorEmail = null;
  clearAllUsersForTests();
}

function ensureEnvEvaluatorDbRecord(): AuthSessionUser & { id: string } {
  const envEmail = normalizeEmail(process.env.EVALUATOR_EMAIL || '');
  const envName =
    (process.env.EVALUATOR_NAME || '').trim() ||
    deriveDisplayNameFromEmail(envEmail);
  const row = upsertUser({
    id: deriveStableUserId(envEmail),
    email: envEmail,
    name: envName,
    passwordHash: '',
    role: 'Studio Evaluator',
  });
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
  };
}

export function claimFirstRunEvaluator(
  emailRaw: unknown,
  passwordRaw: unknown,
  nameRaw?: unknown,
):
  | { ok: true; user: AuthSessionUser }
  | { ok: false; status: number; code: string; message: string } {
  if (hasEnvEvaluatorCredentials() || claimedEvaluatorEmail !== null || countUsers() > 0) {
    return {
      ok: false,
      status: 409,
      code: 'SETUP_ALREADY_CLAIMED',
      message: 'Evaluator access has already been initialized. Please sign in.',
    };
  }

  if (typeof emailRaw !== 'string' || !isValidEmailFormat(emailRaw)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_EMAIL',
      message: 'Please enter a valid email address.',
    };
  }

  if (typeof passwordRaw !== 'string' || passwordRaw.length < 8) {
    return {
      ok: false,
      status: 400,
      code: 'WEAK_PASSWORD',
      message: 'Password must be at least 8 characters long.',
    };
  }

  if (passwordRaw.length > 256) {
    return {
      ok: false,
      status: 400,
      code: 'PASSWORD_TOO_LONG',
      message: 'Password exceeds the maximum allowed length.',
    };
  }

  const email = normalizeEmail(emailRaw);
  const name =
    typeof nameRaw === 'string' && nameRaw.trim().length > 0
      ? nameRaw.trim().slice(0, 64)
      : deriveDisplayNameFromEmail(email);

  const row = upsertUser({
    id: deriveStableUserId(email),
    email,
    passwordHash: hashPasswordScrypt(passwordRaw),
    name,
    role: 'Studio Evaluator',
  });

  claimedEvaluatorEmail = row.email;
  return {
    ok: true,
    user: {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
    },
  };
}

export function registerNewUser(
  emailRaw: unknown,
  passwordRaw: unknown,
  nameRaw?: unknown,
):
  | { ok: true; user: AuthSessionUser }
  | { ok: false; status: number; code: string; message: string } {
  if (typeof emailRaw !== 'string' || !isValidEmailFormat(emailRaw)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_EMAIL',
      message: 'Please enter a valid email address.',
    };
  }

  if (typeof passwordRaw !== 'string' || passwordRaw.length < 8) {
    return {
      ok: false,
      status: 400,
      code: 'WEAK_PASSWORD',
      message: 'Password must be at least 8 characters long.',
    };
  }

  if (passwordRaw.length > 256) {
    return {
      ok: false,
      status: 400,
      code: 'PASSWORD_TOO_LONG',
      message: 'Password exceeds the maximum allowed length.',
    };
  }

  const email = normalizeEmail(emailRaw);

  if (hasEnvEvaluatorCredentials()) {
    const envEmail = normalizeEmail(process.env.EVALUATOR_EMAIL || '');
    if (timingSafeEqualStrings(email, envEmail)) {
      return {
        ok: false,
        status: 409,
        code: 'EMAIL_ALREADY_EXISTS',
        message: 'An account with this email already exists. Please sign in.',
      };
    }
  }

  if (
    (claimedEvaluatorEmail && timingSafeEqualStrings(email, claimedEvaluatorEmail)) ||
    findUserByEmail(email) !== null
  ) {
    return {
      ok: false,
      status: 409,
      code: 'EMAIL_ALREADY_EXISTS',
      message: 'An account with this email already exists. Please sign in.',
    };
  }

  if (countUsers() >= MAX_REGISTERED_USERS) {
    return {
      ok: false,
      status: 429,
      code: 'ACCOUNT_LIMIT_REACHED',
      message: 'Maximum local account registrations reached. Please sign in with an existing account.',
    };
  }

  const name =
    typeof nameRaw === 'string' && nameRaw.trim().length > 0
      ? nameRaw.trim().slice(0, 64)
      : deriveDisplayNameFromEmail(email);

  const row = upsertUser({
    id: deriveStableUserId(email),
    email,
    passwordHash: hashPasswordScrypt(passwordRaw),
    name,
    role: 'Studio Creator',
  });

  return {
    ok: true,
    user: {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
    },
  };
}

export function verifyEvaluatorCredentials(
  emailRaw: unknown,
  passwordRaw: unknown,
):
  | { ok: true; user: AuthSessionUser }
  | { ok: false; status: number; code: string; message: string } {
  if (typeof emailRaw !== 'string' || typeof passwordRaw !== 'string') {
    return {
      ok: false,
      status: 400,
      code: 'MISSING_CREDENTIALS',
      message: 'Email and password are required.',
    };
  }

  const normalizedInputEmail = normalizeEmail(emailRaw);
  if (!normalizedInputEmail || passwordRaw.length === 0) {
    return {
      ok: false,
      status: 400,
      code: 'MISSING_CREDENTIALS',
      message: 'Email and password are required.',
    };
  }

  if (hasEnvEvaluatorCredentials()) {
    const envEmail = normalizeEmail(process.env.EVALUATOR_EMAIL || '');
    const envPassword = process.env.EVALUATOR_PASSWORD || '';
    const emailMatches = timingSafeEqualStrings(normalizedInputEmail, envEmail);
    const passwordMatches = timingSafeEqualStrings(passwordRaw, envPassword);

    if (emailMatches && passwordMatches) {
      const envUser = ensureEnvEvaluatorDbRecord();
      return {
        ok: true,
        user: envUser,
      };
    }

    if (emailMatches && !passwordMatches) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      };
    }
  }

  const existingUser = findUserByEmail(normalizedInputEmail);
  if (existingUser && existingUser.password_hash) {
    const passwordMatches = verifyPasswordScrypt(
      passwordRaw,
      existingUser.password_hash,
    );
    if (!passwordMatches) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      };
    }
    return {
      ok: true,
      user: {
        id: existingUser.id,
        email: existingUser.email,
        name: existingUser.name,
        role: existingUser.role,
      },
    };
  }

  if (!hasEnvEvaluatorCredentials() && !claimedEvaluatorEmail && countUsers() === 0) {
    return {
      ok: false,
      status: 503,
      code: 'AUTH_SETUP_REQUIRED',
      message:
        'Evaluator credentials are not configured yet. Complete first-run setup or set EVALUATOR_EMAIL and EVALUATOR_PASSWORD on the server.',
    };
  }

  return {
    ok: false,
    status: 401,
    code: 'INVALID_CREDENTIALS',
    message: 'Invalid email or password.',
  };
}

/**
 * Ensures any verified cookie session resolves to a real user row in SQLite
 * so foreign keys on boards, messages, and assets always succeed cleanly.
 */
export function resolveSessionUserRecord(
  user: AuthSessionUser,
): AuthSessionUser & { id: string } {
  if (user.id) {
    const byId = findUserById(user.id);
    if (byId) {
      return {
        id: byId.id,
        email: byId.email,
        name: byId.name,
        role: byId.role,
      };
    }
  }

  const normalizedEmail = normalizeEmail(user.email);
  const byEmail = findUserByEmail(normalizedEmail);
  if (byEmail) {
    return {
      id: byEmail.id,
      email: byEmail.email,
      name: byEmail.name,
      role: byEmail.role,
    };
  }

  const created = upsertUser({
    id: user.id || deriveStableUserId(normalizedEmail),
    email: normalizedEmail,
    name: user.name || deriveDisplayNameFromEmail(normalizedEmail),
    passwordHash: '',
    role: user.role || 'Studio User',
  });
  return {
    id: created.id,
    email: created.email,
    name: created.name,
    role: created.role,
  };
}

interface SessionTokenPayload {
  uid?: string;
  sub: string;
  name: string;
  role: string;
  iat: number;
  exp: number;
}

function signPayloadSegment(versionedPayload: string): string {
  return crypto
    .createHmac('sha256', getAuthSecret())
    .update(versionedPayload, 'utf8')
    .digest('base64url');
}

export function signSessionToken(
  user: AuthSessionUser,
  ttlSeconds = SESSION_TTL_SECONDS,
  nowMs = Date.now(),
): string {
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + Math.max(1, Math.floor(ttlSeconds));
  const payload: SessionTokenPayload = {
    ...(user.id ? { uid: user.id } : {}),
    sub: user.email,
    name: user.name,
    role: user.role,
    iat,
    exp,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url',
  );
  const versioned = `v1.${payloadB64}`;
  const sig = signPayloadSegment(versioned);
  return `${versioned}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  nowMs = Date.now(),
): AuthSessionUser | null {
  if (typeof token !== 'string' || token.length < 16 || token.length > 4096) {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    return null;
  }

  const versioned = `${parts[0]}.${parts[1]}`;
  const providedSig = parts[2];
  if (!providedSig) return null;

  const expectedSig = signPayloadSegment(versioned);
  if (!timingSafeEqualStrings(providedSig, expectedSig)) {
    return null;
  }

  try {
    const rawJson = Buffer.from(parts[1], 'base64url').toString('utf8');
    const parsed = JSON.parse(rawJson) as Partial<SessionTokenPayload>;
    if (
      typeof parsed.sub !== 'string' ||
      !parsed.sub ||
      typeof parsed.name !== 'string' ||
      typeof parsed.role !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }

    const nowSec = Math.floor(nowMs / 1000);
    if (parsed.exp <= nowSec) {
      return null;
    }

    return {
      ...(typeof parsed.uid === 'string' && parsed.uid ? { id: parsed.uid } : {}),
      email: parsed.sub,
      name: parsed.name,
      role: parsed.role,
    };
  } catch {
    return null;
  }
}

export function parseCookieHeader(
  header: string | undefined,
): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;

  for (const pair of header.split(';')) {
    const eqIndex = pair.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = pair.slice(0, eqIndex).trim();
    const rawValue = pair.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

export function isHttpsRequest(req: express.Request): boolean {
  if (req.secure) return true;
  const forwardedProto = req.get('x-forwarded-proto');
  if (typeof forwardedProto === 'string') {
    const first = forwardedProto.split(',')[0]?.trim().toLowerCase();
    if (first === 'https') return true;
  }
  return false;
}

export function buildSessionCookieHeader(
  token: string,
  options: { isHttps: boolean; maxAgeSeconds?: number },
): string {
  const maxAge = Math.max(0, Math.floor(options.maxAgeSeconds ?? SESSION_TTL_SECONDS));
  const base = `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly`;
  if (options.isHttps) {
    // Compatible with both top-level HTTPS deployments and AI Studio cross-site iframe previews.
    return `${base}; Secure; SameSite=None; Partitioned`;
  }
  return `${base}; SameSite=Lax`;
}

export function buildClearSessionCookieHeader(options: {
  isHttps: boolean;
}): string {
  const base = `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly`;
  if (options.isHttps) {
    return `${base}; Secure; SameSite=None; Partitioned`;
  }
  return `${base}; SameSite=Lax`;
}

export function getSessionTokenFromRequest(
  req: express.Request,
): string | null {
  const cookies = parseCookieHeader(req.headers.cookie);
  const raw = cookies[SESSION_COOKIE_NAME];
  return typeof raw === 'string' && raw.length >= 16 && raw.length <= 4096
    ? raw
    : null;
}

export function getAuthenticatedUserFromRequest(
  req: express.Request,
): AuthSessionUser | null {
  return verifySessionToken(getSessionTokenFromRequest(req));
}

interface SessionFalKeyEntry {
  falKey: string;
  expiresAt: number;
}

const sessionFalKeys = new Map<string, SessionFalKeyEntry>();

function hashSessionTokenForKeyStore(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function pruneExpiredSessionFalKeys(nowMs = Date.now()): void {
  if (sessionFalKeys.size === 0) return;
  for (const [hash, entry] of sessionFalKeys) {
    if (nowMs >= entry.expiresAt) {
      sessionFalKeys.delete(hash);
    }
  }
}

export function setSessionFalKey(
  token: string | null | undefined,
  falKey: string,
  ttlSeconds = SESSION_TTL_SECONDS,
): void {
  if (!token) return;
  const nowMs = Date.now();
  pruneExpiredSessionFalKeys(nowMs);
  const hash = hashSessionTokenForKeyStore(token);
  sessionFalKeys.set(hash, {
    falKey: falKey.trim(),
    expiresAt: nowMs + Math.max(1, Math.floor(ttlSeconds)) * 1000,
  });
}

export function getSessionFalKey(
  token: string | null | undefined,
): string | undefined {
  if (!token) return undefined;
  const hash = hashSessionTokenForKeyStore(token);
  const entry = sessionFalKeys.get(hash);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAt) {
    sessionFalKeys.delete(hash);
    return undefined;
  }
  return entry.falKey;
}

export function hasSessionFalKey(token: string | null | undefined): boolean {
  return Boolean(getSessionFalKey(token));
}

export function clearSessionFalKey(token: string | null | undefined): void {
  if (!token) return;
  sessionFalKeys.delete(hashSessionTokenForKeyStore(token));
}

export function clearAllSessionFalKeysForTests(): void {
  sessionFalKeys.clear();
}

export function isValidSameOriginMutation(req: express.Request): boolean {
  const secFetchSite = req.get('sec-fetch-site')?.toLowerCase();
  const originHeader = req.get('origin');

  if (!originHeader) {
    return secFetchSite !== 'cross-site';
  }

  let originHost = '';
  try {
    originHost = new URL(originHeader).host.toLowerCase();
  } catch {
    return false;
  }

  const forwardedHost = req.get('x-forwarded-host')?.split(',')[0]?.trim().toLowerCase();
  const directHost = req.get('host')?.trim().toLowerCase();

  if (forwardedHost && originHost === forwardedHost) return true;
  if (directHost && originHost === directHost) return true;
  return false;
}
