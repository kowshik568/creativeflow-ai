import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createFalClient } from '@fal-ai/client';
import type {
  AgentActivityItem,
  AgentArtifact,
  AgentOperationItem,
  AgentPendingInput,
  AgentPlanSnapshot,
  AgentSnapshot,
  FalConnectionStatus,
  FalLiveProbeOutcome,
  FalRuntimeDiagnostics,
} from '../types/agent';

export const FAL_SDK_NAME = '@fal-ai/client';
export const FAL_SDK_VERSION = '1.11.0-alpha.4';
export const FAL_ENGINE_LABEL = 'Official fal Agent';

export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const PLACEHOLDER_KEY_PATTERN = /^(your[_-]?fal[_-]?api[_-]?key|my[_-]?fal[_-]?key|your[_-]?api[_-]?key|changeme|placeholder)$/i;

export function getRawFalKey(): string {
  return process.env.FAL_KEY?.trim() ?? '';
}

export function isFalKeyMalformed(): boolean {
  const key = getRawFalKey();
  if (!key) return false;
  if (PLACEHOLDER_KEY_PATTERN.test(key)) return false;
  if (key.length < 8) return true;
  if (/\s/.test(key)) return true;
  if (!key.includes(':')) return true;
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    return true;
  }
  return false;
}

export function isFalConfigured(): boolean {
  const key = getRawFalKey();
  return Boolean(key && key.length >= 8 && !PLACEHOLDER_KEY_PATTERN.test(key));
}

export function getFalStatusMeta(status: FalConnectionStatus): {
  statusLabel: string;
  errorCategory: string | null;
  recoveryHint: string | null;
} {
  switch (status) {
    case 'CONNECTED':
      return {
        statusLabel: 'Connected',
        errorCategory: null,
        recoveryHint: null,
      };
    case 'CONNECTING':
      return {
        statusLabel: 'Connecting',
        errorCategory: null,
        recoveryHint: null,
      };
    case 'NOT_CONFIGURED':
      return {
        statusLabel: 'Not configured',
        errorCategory: 'NOT_CONFIGURED',
        recoveryHint:
          'Add a server-side FAL_KEY created with the AGENT permission preset in your hosting Secrets panel (or .env), then restart the server.',
      };
    case 'INVALID_KEY':
      return {
        statusLabel: 'Invalid API key',
        errorCategory: 'INVALID_KEY',
        recoveryHint:
          'Verify that FAL_KEY in the Secrets panel is a valid, unrevoked fal key with no extra quotes or whitespace, then restart the server and click Retry connection.',
      };
    case 'INSUFFICIENT_PERMISSIONS':
      return {
        statusLabel: 'Insufficient permissions',
        errorCategory: 'INSUFFICIENT_PERMISSIONS',
        recoveryHint:
          'Create a new API key at fal.ai/dashboard/keys using the AGENT permission preset (not API-only), replace FAL_KEY in the Secrets panel, revoke the old key, and restart the server.',
      };
    case 'SERVICE_UNAVAILABLE':
      return {
        statusLabel: 'Service unavailable',
        errorCategory: 'SERVICE_UNAVAILABLE',
        recoveryHint:
          'fal Agent is temporarily unreachable or rate-limited. Wait a moment and click Retry connection.',
      };
    case 'UNKNOWN_ERROR':
    default:
      return {
        statusLabel: 'Connection error',
        errorCategory: 'UNKNOWN_ERROR',
        recoveryHint:
          'Inspect the diagnostic details below, verify your FAL_KEY and fal credits, and click Retry connection.',
      };
  }
}

export function getServerFalClient() {
  const apiKey = getRawFalKey();
  if (!apiKey || PLACEHOLDER_KEY_PATTERN.test(apiKey)) {
    throw new FalConfigError(
      'FAL_KEY is not configured on the server. Add a fal API key with the AGENT permission preset to your environment variables and restart the server.',
    );
  }
  if (isFalKeyMalformed()) {
    throw new FalMalformedKeyError(
      'FAL_KEY appears malformed (too short, contains whitespace, or is wrapped in literal quotes). Update FAL_KEY in your Secrets panel and restart the server.',
    );
  }

  return createFalClient({
    credentials: apiKey,
  });
}

export class FalConfigError extends Error {
  readonly code = 'FAL_KEY_MISSING';
  readonly status = 503;

  constructor(message: string) {
    super(message);
    this.name = 'FalConfigError';
  }
}

export class FalMalformedKeyError extends Error {
  readonly code = 'FAL_INVALID_KEY';
  readonly status = 401;

  constructor(message: string) {
    super(message);
    this.name = 'FalMalformedKeyError';
  }
}

export interface FalConnectionProbe {
  configured: boolean;
  connectionStatus: FalConnectionStatus;
  statusLabel: string;
  errorCategory: string | null;
  authError: string | null;
  recoveryHint: string | null;
  httpStatus: number | null;
  checkedAt: number;
  diagnostics: FalRuntimeDiagnostics;
}

const PROBE_CACHE_TTL_MS = 15_000;
const PROBE_TIMEOUT_MS = 8_000;
const SERVER_STARTED_AT = Date.now();
let cachedProbe: FalConnectionProbe | null = null;
let cachedProbeKeyFingerprint: string | null = null;
let previousProbeKeyFingerprint: string | null = null;
let probeCount = 0;

function getFalKeyFingerprint(): string {
  const key = getRawFalKey();
  if (!key) return '';
  return createHash('sha256').update(key).digest('hex');
}

function isDotEnvFilePresent(): boolean {
  try {
    return fs.existsSync(path.resolve(process.cwd(), '.env'));
  } catch {
    return false;
  }
}

export function classifyLiveProbeOutcome(
  httpStatus: number | null,
  connectionStatus: FalConnectionStatus,
  clientInitialized: boolean,
): FalLiveProbeOutcome {
  if (!clientInitialized) return 'not_sent';
  if (connectionStatus === 'CONNECTED' && (httpStatus === 200 || httpStatus === null)) {
    return 'success';
  }
  if (httpStatus === 401) return '401';
  if (httpStatus === 403) return '403';
  if (httpStatus === 429) return '429';
  if (httpStatus !== null && httpStatus >= 500 && httpStatus < 600) return '5xx';
  return 'network_or_timeout';
}

function buildProbeResult(
  configured: boolean,
  connectionStatus: FalConnectionStatus,
  authError: string | null = null,
  httpStatus: number | null = null,
  customHint?: string | null,
  diag?: Partial<FalRuntimeDiagnostics>,
): FalConnectionProbe {
  const meta = getFalStatusMeta(connectionStatus);
  const clientInitialized = diag?.clientInitialized ?? false;
  const liveOutcome =
    diag?.liveOutcome ??
    classifyLiveProbeOutcome(httpStatus, connectionStatus, clientInitialized);
  const diagnostics: FalRuntimeDiagnostics = {
    falKeyPresent: diag?.falKeyPresent ?? Boolean(getRawFalKey()),
    dotEnvFilePresent: diag?.dotEnvFilePresent ?? isDotEnvFilePresent(),
    runtimeEnv: process.env.NODE_ENV?.trim() || 'development',
    serverStartedAt: SERVER_STARTED_AT,
    processId: process.pid,
    clientInitialized,
    probeSucceeded: liveOutcome === 'success' && connectionStatus === 'CONNECTED',
    httpStatus,
    providerErrorCategory: meta.errorCategory,
    configChangedSincePreviousProbe: diag?.configChangedSincePreviousProbe ?? false,
    liveOutcome,
    probeCount: diag?.probeCount ?? probeCount,
  };
  return {
    configured,
    connectionStatus,
    statusLabel: meta.statusLabel,
    errorCategory: meta.errorCategory,
    authError,
    recoveryHint: customHint ?? meta.recoveryHint,
    httpStatus,
    checkedAt: Date.now(),
    diagnostics,
  };
}

/**
 * Updates cached fal connection status based on real SDK call outcomes
 * so the health endpoint reflects live auth/permission/connectivity states immediately.
 */
export function recordFalAuthStatus(
  connectionStatus: FalConnectionStatus,
  authError: string | null = null,
  httpStatus: number | null = null,
): void {
  const currentFingerprint = getFalKeyFingerprint();
  const configChanged =
    previousProbeKeyFingerprint !== null &&
    previousProbeKeyFingerprint !== currentFingerprint;
  const clientInitialized =
    connectionStatus !== 'NOT_CONFIGURED' && isFalConfigured() && !isFalKeyMalformed();

  cachedProbe = buildProbeResult(
    isFalConfigured(),
    connectionStatus,
    authError,
    httpStatus,
    null,
    {
      falKeyPresent: Boolean(getRawFalKey()),
      clientInitialized,
      configChangedSincePreviousProbe: configChanged,
    },
  );
  cachedProbeKeyFingerprint = currentFingerprint;
  previousProbeKeyFingerprint = currentFingerprint;
}

export function resetFalAuthProbeCache(): void {
  cachedProbe = null;
  cachedProbeKeyFingerprint = null;
  previousProbeKeyFingerprint = null;
  probeCount = 0;
}

/**
 * Verifies FAL_KEY presence and performs a safe, read-only fal Agent SDK
 * call (`client.agent.conversations.list({ limit: 1 })`, zero generation credits spent)
 * to report exact connection status without ever falsely reporting CONNECTED.
 */
export async function probeFalConnection(options?: {
  force?: boolean;
}): Promise<FalConnectionProbe> {
  const rawKey = getRawFalKey();
  const currentFingerprint = getFalKeyFingerprint();
  const configChanged =
    previousProbeKeyFingerprint !== null &&
    previousProbeKeyFingerprint !== currentFingerprint;
  const dotEnvFilePresent = isDotEnvFilePresent();

  if (!isFalConfigured()) {
    probeCount += 1;
    const result = buildProbeResult(false, 'NOT_CONFIGURED', null, null, null, {
      falKeyPresent: Boolean(rawKey),
      dotEnvFilePresent,
      clientInitialized: false,
      configChangedSincePreviousProbe: configChanged,
      liveOutcome: 'not_sent',
      probeCount,
    });
    cachedProbe = result;
    cachedProbeKeyFingerprint = currentFingerprint;
    previousProbeKeyFingerprint = currentFingerprint;
    return result;
  }

  if (isFalKeyMalformed()) {
    probeCount += 1;
    const result = buildProbeResult(
      true,
      'INVALID_KEY',
      'FAL_KEY is malformed (contains unexpected whitespace, quotes, or is too short).',
      401,
      null,
      {
        falKeyPresent: true,
        dotEnvFilePresent,
        clientInitialized: false,
        configChangedSincePreviousProbe: configChanged,
        liveOutcome: 'not_sent',
        probeCount,
      },
    );
    cachedProbe = result;
    cachedProbeKeyFingerprint = currentFingerprint;
    previousProbeKeyFingerprint = currentFingerprint;
    return result;
  }

  if (
    !options?.force &&
    cachedProbe &&
    cachedProbe.configured &&
    cachedProbeKeyFingerprint === currentFingerprint &&
    Date.now() - cachedProbe.checkedAt < PROBE_CACHE_TTL_MS
  ) {
    return {
      ...cachedProbe,
      diagnostics: {
        ...cachedProbe.diagnostics,
        configChangedSincePreviousProbe: false,
      },
    };
  }

  probeCount += 1;
  let clientInitialized = false;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const client = getServerFalClient();
    clientInitialized = true;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        const timeoutErr = new Error('fal Agent health probe timed out.');
        timeoutErr.name = 'TimeoutError';
        reject(timeoutErr);
      }, PROBE_TIMEOUT_MS);
    });
    await Promise.race([
      client.agent.conversations.list({ limit: 1 }),
      timeoutPromise,
    ]);
    const result = buildProbeResult(true, 'CONNECTED', null, 200, null, {
      falKeyPresent: true,
      dotEnvFilePresent,
      clientInitialized: true,
      configChangedSincePreviousProbe: configChanged,
      liveOutcome: 'success',
      probeCount,
    });
    cachedProbe = result;
    cachedProbeKeyFingerprint = currentFingerprint;
    previousProbeKeyFingerprint = currentFingerprint;
    return result;
  } catch (error) {
    const formatted = formatAgentError(error);
    const result = buildProbeResult(
      formatted.connectionStatus !== 'NOT_CONFIGURED',
      formatted.connectionStatus,
      formatted.message,
      formatted.httpStatus,
      formatted.recoveryHint,
      {
        falKeyPresent: Boolean(rawKey),
        dotEnvFilePresent,
        clientInitialized,
        configChangedSincePreviousProbe: configChanged,
        liveOutcome: classifyLiveProbeOutcome(
          formatted.httpStatus,
          formatted.connectionStatus,
          clientInitialized,
        ),
        probeCount,
      },
    );
    cachedProbe = result;
    cachedProbeKeyFingerprint = currentFingerprint;
    previousProbeKeyFingerprint = currentFingerprint;
    return result;
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
}

/**
 * Validates binary magic bytes against the claimed image MIME type so
 * arbitrary non-image payloads cannot be uploaded through the proxy.
 */
export function verifyImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;

  switch (mimeType) {
    case 'image/png':
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case 'image/jpeg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/gif':
      return (
        buffer[0] === 0x47 &&
        buffer[1] === 0x49 &&
        buffer[2] === 0x46 &&
        buffer[3] === 0x38
      );
    case 'image/webp':
      return (
        buffer[0] === 0x52 &&
        buffer[1] === 0x49 &&
        buffer[2] === 0x46 &&
        buffer[3] === 0x46 &&
        buffer[8] === 0x57 &&
        buffer[9] === 0x45 &&
        buffer[10] === 0x42 &&
        buffer[11] === 0x50
      );
    default:
      return false;
  }
}

export const MAX_DOWNLOAD_BYTES = 150 * 1024 * 1024; // 150 MB

/**
 * Validates fal Agent resource IDs (conversation_id, response_id, input_request_id)
 * to prevent path traversal or header/URL injection.
 */
export function isValidResourceId(id: unknown): id is string {
  if (typeof id !== 'string') return false;
  const trimmed = id.trim();
  if (!trimmed || trimmed.length > 128) return false;
  if (trimmed === '.' || trimmed === '..' || trimmed.includes('..')) return false;
  return /^[A-Za-z0-9_.:-]+$/.test(trimmed);
}

const SYNTHETIC_ARTIFACT_PREFIXES = ['att_', 'ref_', 'pref_', 'blk_', 'tool_', 'final_'];

/**
 * Validates that an artifact ID came from the real fal Agent SDK rather than
 * a client-generated attachment ID or synthetic fallback identifier.
 */
export function isRealFalArtifactId(id: unknown): id is string {
  if (!isValidResourceId(id)) return false;
  const trimmed = id.trim();
  if (SYNTHETIC_ARTIFACT_PREFIXES.some((prefix) => trimmed.startsWith(prefix))) {
    return false;
  }
  if (/^art_\d+$/.test(trimmed)) {
    return false;
  }
  return true;
}

/**
 * Checks whether a remote URL belongs to an allowlisted fal CDN domain
 * over HTTPS (standard port only, no embedded credentials), preventing SSRF
 * and blocking arbitrary third-party storage buckets.
 */
export function isAllowedFalMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;

    const host = parsed.hostname.toLowerCase();
    // Explicitly reject IP literals (IPv4/IPv6) and loopback/private/metadata hosts
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.includes(':') ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^(\d{1,3}\.){3}\d{1,3}$/.test(host)
    ) {
      return false;
    }

    if (
      host === 'fal.media' ||
      host.endsWith('.fal.media') ||
      host === 'fal.ai' ||
      host.endsWith('.fal.ai') ||
      host === 'fal.run' ||
      host.endsWith('.fal.run')
    ) {
      return true;
    }

    // Permit fal's managed GCS storage prefix only; block arbitrary public GCS buckets
    if (host === 'storage.googleapis.com') {
      const normalizedPath = parsed.pathname.toLowerCase();
      return (
        normalizedPath.startsWith('/falserverless/') ||
        normalizedPath.startsWith('/fal-cdn/')
      );
    }

    return false;
  } catch {
    return false;
  }
}

export function isAllowedDownloadContentType(contentType: string): boolean {
  const normalized = contentType.split(';')[0].trim().toLowerCase();
  return (
    normalized.startsWith('image/') ||
    normalized.startsWith('video/') ||
    normalized.startsWith('audio/') ||
    normalized === 'application/octet-stream'
  );
}

interface ExtractedRawFile {
  role: string;
  url: string;
  mime_type: string;
  url_expires_at?: string | null;
  width?: number;
  height?: number;
  duration?: number;
}

function inferMimeFromUrlOrHint(url: string, mediaTypeHint?: string): string {
  const cleanPath = url.split('?')[0].split('#')[0].toLowerCase();
  if (cleanPath.endsWith('.mp4') || cleanPath.endsWith('.m4v')) return 'video/mp4';
  if (cleanPath.endsWith('.webm')) return 'video/webm';
  if (cleanPath.endsWith('.mov')) return 'video/quicktime';
  if (cleanPath.endsWith('.png')) return 'image/png';
  if (cleanPath.endsWith('.jpg') || cleanPath.endsWith('.jpeg')) return 'image/jpeg';
  if (cleanPath.endsWith('.webp')) return 'image/webp';
  if (cleanPath.endsWith('.gif')) return 'image/gif';
  if (cleanPath.endsWith('.avif')) return 'image/avif';
  if (mediaTypeHint === 'video') return 'video/mp4';
  if (mediaTypeHint === 'image') return 'image/png';
  return '';
}

function isMediaUrlCandidate(url: string, mimeType?: string, mediaTypeHint?: string): boolean {
  if (typeof url !== 'string' || !url.trim()) return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith('https://')) {
    return false;
  }
  if (mimeType) {
    const lower = mimeType.toLowerCase();
    if (lower.startsWith('image/') || lower.startsWith('video/')) return true;
  }
  if (mediaTypeHint === 'image' || mediaTypeHint === 'video') {
    return true;
  }
  return Boolean(inferMimeFromUrlOrHint(trimmed));
}

/**
 * Recursively collects media file descriptors from arbitrary fal SDK artifact.data
 * or tool output structures (e.g. { url }, { image: { url } }, { images: [...] }, { video: { url } }).
 */
function collectFilesFromStructuredPayload(
  payload: unknown,
  mediaTypeHint?: string,
  depth = 0,
  seen = new Set<string>(),
): ExtractedRawFile[] {
  if (!payload || depth > 4) return [];
  const results: ExtractedRawFile[] = [];

  if (typeof payload === 'string') {
    if (isMediaUrlCandidate(payload, undefined, mediaTypeHint) && !seen.has(payload)) {
      seen.add(payload);
      results.push({
        role: 'primary',
        url: payload,
        mime_type: inferMimeFromUrlOrHint(payload, mediaTypeHint),
      });
    }
    return results;
  }

  if (Array.isArray(payload)) {
    for (const entry of payload) {
      results.push(...collectFilesFromStructuredPayload(entry, mediaTypeHint, depth + 1, seen));
    }
    return results;
  }

  if (typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const candidateUrl =
      typeof obj.url === 'string'
        ? obj.url
        : typeof obj.href === 'string'
          ? obj.href
          : typeof obj.image_url === 'string'
            ? obj.image_url
            : typeof obj.video_url === 'string'
              ? obj.video_url
              : null;

    const declaredMime =
      typeof obj.mime_type === 'string'
        ? obj.mime_type
        : typeof obj.content_type === 'string'
          ? obj.content_type
          : typeof obj.mimeType === 'string'
            ? obj.mimeType
            : '';

    const localHint =
      typeof obj.media_type === 'string'
        ? obj.media_type
        : typeof obj.video_url === 'string'
          ? 'video'
          : typeof obj.image_url === 'string'
            ? 'image'
            : mediaTypeHint;

    if (
      candidateUrl &&
      !seen.has(candidateUrl) &&
      isMediaUrlCandidate(candidateUrl, declaredMime, localHint)
    ) {
      seen.add(candidateUrl);
      results.push({
        role: typeof obj.role === 'string' ? obj.role : 'primary',
        url: candidateUrl,
        mime_type: declaredMime || inferMimeFromUrlOrHint(candidateUrl, localHint),
        url_expires_at:
          typeof obj.url_expires_at === 'string' ? obj.url_expires_at : null,
        width: typeof obj.width === 'number' ? obj.width : undefined,
        height: typeof obj.height === 'number' ? obj.height : undefined,
        duration: typeof obj.duration === 'number' ? obj.duration : undefined,
      });
    }

    const nestedKeys = ['files', 'images', 'videos', 'image', 'video', 'output', 'media', 'artifacts'];
    for (const key of nestedKeys) {
      if (obj[key] !== undefined) {
        const keyHint =
          key === 'video' || key === 'videos'
            ? 'video'
            : key === 'image' || key === 'images'
              ? 'image'
              : localHint;
        results.push(
          ...collectFilesFromStructuredPayload(obj[key], keyHint, depth + 1, seen),
        );
      }
    }
  }

  return results;
}

function normalizeArtifactItem(rawItem: Record<string, unknown>, fallbackId: string): AgentArtifact {
  const id = String(rawItem.id ?? fallbackId);
  const mediaType =
    rawItem.media_type === 'image' ||
    rawItem.media_type === 'video' ||
    rawItem.media_type === 'audio' ||
    rawItem.media_type === '3d'
      ? rawItem.media_type
      : undefined;

  const seenUrls = new Set<string>();
  const normalizedFiles: ExtractedRawFile[] = [];

  if (Array.isArray(rawItem.files)) {
    for (const rawFile of rawItem.files as Array<Record<string, unknown>>) {
      const fileUrl =
        typeof rawFile?.url === 'string'
          ? rawFile.url
          : typeof rawFile?.href === 'string'
            ? rawFile.href
            : '';
      if (!fileUrl || seenUrls.has(fileUrl)) continue;
      seenUrls.add(fileUrl);
      const declaredMime =
        typeof rawFile?.mime_type === 'string'
          ? rawFile.mime_type
          : typeof rawFile?.content_type === 'string'
            ? rawFile.content_type
            : '';
      normalizedFiles.push({
        role: typeof rawFile?.role === 'string' ? rawFile.role : 'primary',
        url: fileUrl,
        mime_type: declaredMime || inferMimeFromUrlOrHint(fileUrl, mediaType),
        url_expires_at:
          typeof rawFile?.url_expires_at === 'string' ? rawFile.url_expires_at : null,
        width: typeof rawFile?.width === 'number' ? rawFile.width : undefined,
        height: typeof rawFile?.height === 'number' ? rawFile.height : undefined,
        duration: typeof rawFile?.duration === 'number' ? rawFile.duration : undefined,
      });
    }
  }

  // Fallback: inspect top-level url or structured artifact.data when files[] is absent/empty
  if (normalizedFiles.length === 0) {
    if (typeof rawItem.url === 'string' && !seenUrls.has(rawItem.url)) {
      seenUrls.add(rawItem.url);
      normalizedFiles.push({
        role: 'primary',
        url: rawItem.url,
        mime_type: inferMimeFromUrlOrHint(rawItem.url, mediaType),
      });
    }
    if (rawItem.data !== undefined) {
      normalizedFiles.push(
        ...collectFilesFromStructuredPayload(rawItem.data, mediaType, 0, seenUrls),
      );
    }
  }

  const hasVideoFiles = normalizedFiles.some((f) => f.mime_type.startsWith('video/'));
  const hasImageFiles = normalizedFiles.some((f) => f.mime_type.startsWith('image/'));
  const inferredMediaType =
    mediaType ??
    (hasVideoFiles && !hasImageFiles
      ? 'video'
      : hasImageFiles && !hasVideoFiles
        ? 'image'
        : undefined);

  const rawMeta =
    rawItem.metadata && typeof rawItem.metadata === 'object'
      ? ({ ...(rawItem.metadata as Record<string, unknown>) } as Record<string, unknown>)
      : {};

  // Hoist dimensions/duration from first file if missing on artifact metadata
  const firstFile = normalizedFiles[0];
  if (firstFile) {
    if (typeof rawMeta.width !== 'number' && typeof firstFile.width === 'number') {
      rawMeta.width = firstFile.width;
    }
    if (typeof rawMeta.height !== 'number' && typeof firstFile.height === 'number') {
      rawMeta.height = firstFile.height;
    }
    if (typeof rawMeta.duration !== 'number' && typeof firstFile.duration === 'number') {
      rawMeta.duration = firstFile.duration;
    }
  }

  return {
    id,
    type: 'fal.artifact',
    kind:
      rawItem.kind === 'media' ||
      rawItem.kind === 'file' ||
      rawItem.kind === 'data' ||
      rawItem.kind === 'composition'
        ? rawItem.kind
        : 'media',
    media_type: inferredMediaType,
    revision: typeof rawItem.revision === 'number' ? rawItem.revision : 1,
    produced_by:
      typeof rawItem.produced_by === 'string' ? rawItem.produced_by : undefined,
    files: normalizedFiles,
    metadata: rawMeta,
  };
}

/**
 * Normalizes a raw AgentResponseView (or plain JSON AgentResponse) from @fal-ai/client
 * into the serializable AgentSnapshot envelope streamed over SSE to the browser.
 */
export function serializeAgentResponseView(raw: unknown): AgentSnapshot {
  const view = (raw ?? {}) as Record<string, unknown>;
  const falMeta = (view.fal as Record<string, unknown>) ?? {};
  const outputItems = Array.isArray(view.output)
    ? (view.output as Array<Record<string, unknown>>)
    : [];

  const outputById = new Map<string, Record<string, unknown>>();
  for (const item of outputItems) {
    if (item && typeof item.id === 'string') {
      outputById.set(item.id, item);
    }
  }

  const operations: AgentOperationItem[] = outputItems
    .filter((item) => item?.type === 'fal.operation')
    .map((op) => ({
      id: String(op.id ?? ''),
      type: 'fal.operation',
      kind: String(op.kind ?? 'task'),
      name: String(op.name ?? 'Generation'),
      status: (op.status as AgentOperationItem['status']) ?? 'in_progress',
      artifact_ids: Array.isArray(op.artifact_ids)
        ? op.artifact_ids.map(String)
        : [],
      error: (op.error as AgentOperationItem['error']) ?? null,
      progress: op.progress as AgentOperationItem['progress'],
    }));

  const plans: AgentPlanSnapshot[] = [];
  const messageTextParts: string[] = [];
  const blockFallbackArtifacts: AgentArtifact[] = [];

  for (const item of outputItems) {
    if (item?.type === 'message' && Array.isArray(item.content)) {
      for (const block of item.content as Array<Record<string, unknown>>) {
        if (block?.type === 'output_text' && typeof block.text === 'string') {
          messageTextParts.push(block.text);
        } else if (block?.type === 'fal.block' && block?.kind === 'plan' && block.data) {
          const data = block.data as Record<string, unknown>;
          const steps = Array.isArray(data.steps)
            ? (data.steps as Array<Record<string, unknown>>).map((s) => ({
                id: String(s.id ?? ''),
                label: String(s.label ?? ''),
                detail: typeof s.detail === 'string' ? s.detail : undefined,
                endpoint_id:
                  typeof s.endpoint_id === 'string' ? s.endpoint_id : undefined,
              }))
            : [];
          plans.push({
            id: String(block.id ?? ''),
            revision: typeof block.revision === 'number' ? block.revision : 1,
            title: typeof data.title === 'string' ? data.title : undefined,
            steps,
          });
        } else if (block?.type === 'fal.block' && block.data) {
          // Capture any media embedded inside non-plan fal.block payloads
          const blockFiles = collectFilesFromStructuredPayload(block.data);
          if (blockFiles.length > 0) {
            blockFallbackArtifacts.push(
              normalizeArtifactItem(
                {
                  id: String(block.id ?? `blk_${blockFallbackArtifacts.length}`),
                  type: 'fal.artifact',
                  kind: 'media',
                  files: blockFiles,
                },
                `blk_${blockFallbackArtifacts.length}`,
              ),
            );
          }
        }
      }
    }
  }

  const activities: AgentActivityItem[] = Array.isArray(falMeta.activities)
    ? (falMeta.activities as AgentActivityItem[])
    : [];

  // Derive artifacts reliably from view getter OR raw output items
  const rawArtifacts: Array<Record<string, unknown>> =
    Array.isArray(view.artifacts) && view.artifacts.length > 0
      ? (view.artifacts as Array<Record<string, unknown>>)
      : outputItems.filter((item) => item?.type === 'fal.artifact');

  const normalizedArtifacts: AgentArtifact[] = rawArtifacts
    .filter(Boolean)
    .map((item, idx) => normalizeArtifactItem(item, `art_${idx}`));

  // Derive final_artifacts reliably from view getter OR fal.final_artifact_ids
  const finalArtifactIds = Array.isArray(falMeta.final_artifact_ids)
    ? falMeta.final_artifact_ids.map(String)
    : [];

  const rawFinalArtifacts: Array<Record<string, unknown>> =
    Array.isArray(view.final_artifacts) && view.final_artifacts.length > 0
      ? (view.final_artifacts as Array<Record<string, unknown>>).filter(Boolean)
      : finalArtifactIds
          .map((id) => outputById.get(id))
          .filter((item): item is Record<string, unknown> => Boolean(item));

  const normalizedFinalArtifacts: AgentArtifact[] = rawFinalArtifacts.map(
    (item, idx) => normalizeArtifactItem(item, `final_${idx}`),
  );

  // If no fal.artifact items carried media files, check block fallbacks and tool outputs
  const hasAnyArtifactMedia =
    normalizedFinalArtifacts.some((a) => (a.files?.length ?? 0) > 0) ||
    normalizedArtifacts.some((a) => (a.files?.length ?? 0) > 0);

  if (!hasAnyArtifactMedia) {
    if (blockFallbackArtifacts.length > 0) {
      normalizedArtifacts.push(...blockFallbackArtifacts);
    } else if (Array.isArray(falMeta.activities)) {
      const seenActivityUrls = new Set<string>();
      for (const act of falMeta.activities as Array<Record<string, unknown>>) {
        if (act?.kind === 'tool' && act.output) {
          const toolFiles = collectFilesFromStructuredPayload(
            act.output,
            undefined,
            0,
            seenActivityUrls,
          ).filter((f) => isAllowedFalMediaUrl(f.url));
          if (toolFiles.length > 0) {
            normalizedArtifacts.push(
              normalizeArtifactItem(
                {
                  id: String(act.id ?? `tool_${normalizedArtifacts.length}`),
                  type: 'fal.artifact',
                  kind: 'media',
                  files: toolFiles,
                  metadata:
                    typeof act.name === 'string' ? { model: act.name } : undefined,
                },
                `tool_${normalizedArtifacts.length}`,
              ),
            );
          }
        }
      }
    }
  }

  // Derive pending_inputs reliably from view getter OR fal.pending_input_ids
  const pendingInputIds = Array.isArray(falMeta.pending_input_ids)
    ? falMeta.pending_input_ids.map(String)
    : [];

  const pendingInputs: AgentPendingInput[] =
    Array.isArray(view.pending_inputs) && view.pending_inputs.length > 0
      ? (view.pending_inputs as AgentPendingInput[]).filter(Boolean)
      : (pendingInputIds
          .map((id) => outputById.get(id))
          .filter(Boolean) as unknown as AgentPendingInput[]);

  const outputText =
    typeof view.output_text === 'string'
      ? view.output_text
      : messageTextParts.join('');

  const rawPendingSubmission = falMeta.pending_submission as
    | Record<string, unknown>
    | null
    | undefined;
  const pendingSubmission =
    rawPendingSubmission &&
    typeof rawPendingSubmission.input_request_id === 'string'
      ? {
          input_request_id: rawPendingSubmission.input_request_id,
          answer_saved: Boolean(rawPendingSubmission.answer_saved),
          error:
            (rawPendingSubmission.error as AgentSnapshot['error']) ?? null,
        }
      : null;

  const rawUsage = view.usage as Record<string, unknown> | undefined;
  const usageCost =
    rawUsage && typeof rawUsage.cost === 'number' && Number.isFinite(rawUsage.cost)
      ? rawUsage.cost
      : null;

  return {
    id: String(view.id ?? ''),
    status: (view.status as AgentSnapshot['status']) ?? 'in_progress',
    output_text: outputText,
    error: (view.error as AgentSnapshot['error']) ?? null,
    conversation_id: String(falMeta.conversation_id ?? ''),
    phase: (falMeta.phase as AgentSnapshot['phase']) ?? 'running',
    sequence_number: Number(falMeta.sequence_number ?? 0),
    artifacts: normalizedArtifacts,
    final_artifacts: normalizedFinalArtifacts,
    pending_inputs: pendingInputs,
    pending_submission: pendingSubmission,
    activities,
    operations,
    plans,
    usage_cost: usageCost,
  };
}

function redactSecretLikeTokens(raw: string): string {
  return raw
    .replace(
      /\b(Key|Bearer)\s+(?:[A-Za-z0-9_-]{8,}:[A-Za-z0-9_-]{8,}|[A-Za-z0-9_.-]{24,})\b/gi,
      '$1 [REDACTED]',
    )
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9a-f]{16,}\b/gi,
      '[REDACTED]',
    );
}

/**
 * Extracts a safe, user-readable error message and canonical connection status
 * from SDK or transport errors without exposing raw credentials or stack traces.
 */
export function formatAgentError(error: unknown): {
  code: string;
  message: string;
  status: number;
  httpStatus: number | null;
  connectionStatus: FalConnectionStatus;
  recoveryHint: string | null;
} {
  if (error instanceof FalConfigError) {
    const meta = getFalStatusMeta('NOT_CONFIGURED');
    return {
      code: error.code,
      message: error.message,
      status: error.status,
      httpStatus: null,
      connectionStatus: 'NOT_CONFIGURED',
      recoveryHint: meta.recoveryHint,
    };
  }

  if (error instanceof FalMalformedKeyError) {
    const meta = getFalStatusMeta('INVALID_KEY');
    return {
      code: error.code,
      message: error.message,
      status: error.status,
      httpStatus: 401,
      connectionStatus: 'INVALID_KEY',
      recoveryHint: meta.recoveryHint,
    };
  }

  const errObj = error as Record<string, unknown> | null;
  const causeObj =
    errObj?.cause && typeof errObj.cause === 'object'
      ? (errObj.cause as Record<string, unknown>)
      : null;

  const detectedStatus =
    typeof errObj?.status === 'number' && errObj.status >= 400 && errObj.status < 600
      ? errObj.status
      : typeof causeObj?.status === 'number' &&
          causeObj.status >= 400 &&
          causeObj.status < 600
        ? causeObj.status
        : null;

  const status = detectedStatus ?? 500;

  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof errObj?.message === 'string'
        ? errObj.message
        : 'Unable to complete the creative agent request.';

  const safeMessage = redactSecretLikeTokens(rawMessage);
  const lowerMessage = safeMessage.toLowerCase();

  if (status === 401) {
    const meta = getFalStatusMeta('INVALID_KEY');
    const detail =
      safeMessage && safeMessage !== 'Unauthorized' ? ` (${safeMessage})` : '';
    return {
      code: 'FAL_INVALID_KEY',
      message: `fal Agent rejected FAL_KEY (HTTP 401)${detail}. Verify that FAL_KEY is valid and has not been revoked.`,
      status: 401,
      httpStatus: 401,
      connectionStatus: 'INVALID_KEY',
      recoveryHint: meta.recoveryHint,
    };
  }

  if (status === 403) {
    const meta = getFalStatusMeta('INSUFFICIENT_PERMISSIONS');
    const detail =
      safeMessage && safeMessage !== 'Forbidden' ? ` (${safeMessage})` : '';
    return {
      code: 'FAL_INSUFFICIENT_PERMISSIONS',
      message: `fal Agent authentication failed (HTTP 403)${detail}. This API key lacks required AGENT preset permissions or active credits.`,
      status: 403,
      httpStatus: 403,
      connectionStatus: 'INSUFFICIENT_PERMISSIONS',
      recoveryHint: meta.recoveryHint,
    };
  }

  if (status === 429) {
    const meta = getFalStatusMeta('SERVICE_UNAVAILABLE');
    return {
      code: 'FAL_RATE_LIMITED',
      message: 'fal Agent rate limit reached (HTTP 429). Please wait a moment and try again.',
      status: 429,
      httpStatus: 429,
      connectionStatus: 'SERVICE_UNAVAILABLE',
      recoveryHint: meta.recoveryHint,
    };
  }

  const isTimeoutOrNetwork =
    (error instanceof Error &&
      (error.name === 'TimeoutError' || error.name === 'AbortError')) ||
    causeObj?.name === 'TimeoutError' ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    lowerMessage.includes('timed out') ||
    lowerMessage.includes('timeout') ||
    lowerMessage.includes('fetch failed') ||
    lowerMessage.includes('econnrefused') ||
    lowerMessage.includes('enotfound') ||
    lowerMessage.includes('network');

  if (isTimeoutOrNetwork) {
    const meta = getFalStatusMeta('SERVICE_UNAVAILABLE');
    return {
      code: 'FAL_SERVICE_UNAVAILABLE',
      message:
        detectedStatus !== null
          ? `fal Agent service is temporarily unavailable (HTTP ${detectedStatus}).`
          : 'Unable to reach fal Agent servers (network error or timeout).',
      status: detectedStatus ?? 503,
      httpStatus: detectedStatus,
      connectionStatus: 'SERVICE_UNAVAILABLE',
      recoveryHint: meta.recoveryHint,
    };
  }

  const meta = getFalStatusMeta('UNKNOWN_ERROR');
  return {
    code: typeof errObj?.code === 'string' ? errObj.code : 'AGENT_EXECUTION_ERROR',
    message: safeMessage,
    status,
    httpStatus: detectedStatus,
    connectionStatus: 'UNKNOWN_ERROR',
    recoveryHint: meta.recoveryHint,
  };
}
