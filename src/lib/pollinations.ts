import type {
  AgentArtifact,
  AgentSnapshot,
  AspectRatioOption,
} from '../types/agent.ts';
import { saveLocalMediaForUser } from './db.ts';
import { verifyImageMagicBytes } from './fal.ts';

export const POLLINATIONS_MODEL = 'flux';
export const POLLINATIONS_MODEL_LABEL = 'pollinations/flux';
export const POLLINATIONS_ENGINE_LABEL = 'Pollinations FLUX (Free Fallback)';
export const POLLINATIONS_NOTICE_TITLE = 'Free Fallback · Pollinations FLUX';
export const MAX_POLLINATIONS_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB
const POLLINATIONS_TIMEOUT_MS = 45_000;

export const ALLOWED_POLLINATIONS_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export function getRawPollinationsKey(): string {
  return process.env.POLLINATIONS_API_KEY?.trim() ?? '';
}

export function isPollinationsConfigured(): boolean {
  const key = getRawPollinationsKey();
  return key.length >= 6 && !/^(your[_-]?pollinations|placeholder|changeme)/i.test(key);
}

export function mapAspectRatioToDimensions(aspectRatio?: AspectRatioOption): {
  width: number;
  height: number;
} {
  switch (aspectRatio) {
    case '16:9':
      return { width: 1280, height: 720 };
    case '9:16':
      return { width: 720, height: 1280 };
    case '1:1':
    default:
      return { width: 1024, height: 1024 };
  }
}

export function buildPollinationsImageUrl(
  prompt: string,
  aspectRatio?: AspectRatioOption,
): { url: string; width: number; height: number } {
  const cleanPrompt = prompt.trim().slice(0, 1200);
  const { width, height } = mapAspectRatioToDimensions(aspectRatio);
  const encodedPrompt = encodeURIComponent(cleanPrompt);
  return {
    url: `https://gen.pollinations.ai/image/${encodedPrompt}?model=${POLLINATIONS_MODEL}&width=${width}&height=${height}`,
    width,
    height,
  };
}

function normalizeImageMimeType(rawHeader: string | null, buffer: Buffer): string | null {
  const normalized = (rawHeader || '').split(';')[0].trim().toLowerCase();
  const candidate = normalized === 'image/jpg' ? 'image/jpeg' : normalized;
  if (ALLOWED_POLLINATIONS_MIME_TYPES.has(candidate) && verifyImageMagicBytes(buffer, candidate)) {
    return candidate;
  }
  for (const mime of ALLOWED_POLLINATIONS_MIME_TYPES) {
    if (verifyImageMagicBytes(buffer, mime)) {
      return mime;
    }
  }
  return null;
}

function redactPollinationsKey(raw: string): string {
  const key = getRawPollinationsKey();
  if (key && key.length >= 6) {
    return raw.split(key).join('[REDACTED]');
  }
  return raw;
}

function buildPollinationsSnapshot(params: {
  responseId: string;
  status: 'queued' | 'in_progress' | 'completed';
  phase: 'queued' | 'running' | 'finished';
  startedAt: number;
  sequenceNumber: number;
  outputText: string;
  falReason?: string;
  finalArtifacts?: AgentArtifact[];
}): AgentSnapshot {
  const isDone = params.status === 'completed';
  const artifacts = params.finalArtifacts ?? [];
  const artifactIds = artifacts.map((a) => a.id);

  const reasonText = params.falReason
    ? ` (${params.falReason.slice(0, 180)})`
    : '';

  return {
    id: params.responseId,
    provider: 'pollinations',
    executionMode: 'pollinations',
    status: params.status,
    output_text: params.outputText,
    error: null,
    notice: {
      title: POLLINATIONS_NOTICE_TITLE,
      message: `fal.ai returned exhausted balance/credits${reasonText}, so this image was generated via the free Pollinations.ai FLUX fallback and saved privately to your workspace. Add a funded fal.ai key in Connection settings to restore fal Agent / Direct Mode.`,
    },
    conversation_id: '',
    phase: params.phase,
    sequence_number: params.sequenceNumber,
    artifacts,
    final_artifacts: isDone ? artifacts : [],
    pending_inputs: [],
    pending_submission: null,
    activities: [
      {
        id: `${params.responseId}_act`,
        turn_id: `${params.responseId}_turn`,
        label: isDone
          ? `Generated image via ${POLLINATIONS_MODEL_LABEL}`
          : `Running free fallback (${POLLINATIONS_MODEL_LABEL})`,
        status: isDone ? 'completed' : 'running',
        started_at: params.startedAt,
        ended_at: isDone ? Date.now() : undefined,
        duration_ms: isDone ? Math.max(1, Date.now() - params.startedAt) : undefined,
        kind: 'tool',
        name: POLLINATIONS_MODEL_LABEL,
      },
    ],
    operations: [
      {
        id: `${params.responseId}_op`,
        type: 'fal.operation',
        kind: 'image',
        name: POLLINATIONS_MODEL_LABEL,
        status: params.status,
        artifact_ids: artifactIds,
        error: null,
      },
    ],
    plans: [],
    usage_cost: 0,
  };
}

export class PollinationsFallbackError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code = 'POLLINATIONS_ERROR', status = 502) {
    super(redactPollinationsKey(message));
    this.name = 'PollinationsFallbackError';
    this.code = code;
    this.status = status;
  }
}

export async function runPollinationsFallbackGeneration(params: {
  prompt: string;
  aspectRatio?: AspectRatioOption;
  userId: string;
  boardId?: string | null;
  falReason?: string;
  signal?: AbortSignal;
  onSnapshot: (snapshot: AgentSnapshot) => void;
}): Promise<AgentSnapshot> {
  const apiKey = getRawPollinationsKey();
  if (!isPollinationsConfigured()) {
    throw new PollinationsFallbackError(
      'POLLINATIONS_API_KEY is not configured on the server.',
      'POLLINATIONS_NOT_CONFIGURED',
      503,
    );
  }

  const startedAt = Date.now();
  const responseId = `pollinations_${startedAt.toString(36)}`;
  let seq = 1;
  const { url: endpointUrl, width, height } = buildPollinationsImageUrl(
    params.prompt,
    params.aspectRatio,
  );

  params.onSnapshot(
    buildPollinationsSnapshot({
      responseId,
      status: 'in_progress',
      phase: 'running',
      startedAt,
      sequenceNumber: seq++,
      falReason: params.falReason,
      outputText: 'fal.ai credits exhausted — generating image via free Pollinations FLUX fallback…',
    }),
  );

  const timeoutSignal = AbortSignal.timeout(POLLINATIONS_TIMEOUT_MS);
  const combinedSignal = params.signal
    ? AbortSignal.any([params.signal, timeoutSignal])
    : timeoutSignal;

  let response: Response;
  try {
    response = await fetch(endpointUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'image/*',
      },
      signal: combinedSignal,
    });
  } catch (err) {
    if (params.signal?.aborted) {
      throw err;
    }
    const isTimeout = (err as Error)?.name === 'TimeoutError';
    throw new PollinationsFallbackError(
      isTimeout
        ? 'Pollinations FLUX fallback timed out. Please retry.'
        : `Unable to reach Pollinations.ai (${(err as Error)?.message || 'network error'}).`,
      isTimeout ? 'POLLINATIONS_TIMEOUT' : 'POLLINATIONS_NETWORK_ERROR',
      isTimeout ? 504 : 502,
    );
  }

  if (!response.ok) {
    let detail = '';
    try {
      const text = await response.text();
      detail = text.trim().slice(0, 200);
    } catch {
      // Ignore unreadable body
    }
    const suffix = detail ? `: ${redactPollinationsKey(detail)}` : '';
    throw new PollinationsFallbackError(
      `Pollinations.ai returned HTTP ${response.status}${suffix}`,
      response.status === 401 || response.status === 403
        ? 'POLLINATIONS_AUTH_ERROR'
        : 'POLLINATIONS_HTTP_ERROR',
      response.status,
    );
  }

  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > MAX_POLLINATIONS_IMAGE_BYTES) {
    throw new PollinationsFallbackError(
      'Generated fallback image exceeded the maximum size limit.',
      'POLLINATIONS_TOO_LARGE',
      413,
    );
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  if (buffer.length === 0) {
    throw new PollinationsFallbackError(
      'Pollinations.ai returned an empty image response.',
      'POLLINATIONS_EMPTY_IMAGE',
      502,
    );
  }
  if (buffer.length > MAX_POLLINATIONS_IMAGE_BYTES) {
    throw new PollinationsFallbackError(
      'Generated fallback image exceeded the maximum size limit.',
      'POLLINATIONS_TOO_LARGE',
      413,
    );
  }

  const mimeType = normalizeImageMimeType(
    response.headers.get('content-type'),
    buffer,
  );
  if (!mimeType) {
    throw new PollinationsFallbackError(
      'Pollinations.ai response was not a valid PNG, JPEG, WebP, or GIF image.',
      'POLLINATIONS_INVALID_IMAGE',
      502,
    );
  }

  const stored = saveLocalMediaForUser({
    userId: params.userId,
    boardId: params.boardId ?? null,
    mimeType,
    data: buffer,
    provider: 'pollinations',
    model: POLLINATIONS_MODEL,
    createdAt: Date.now(),
  });

  const finalArtifact: AgentArtifact = {
    id: `final_${stored.id}`,
    type: 'fal.artifact',
    kind: 'media',
    media_type: 'image',
    revision: 1,
    produced_by: POLLINATIONS_MODEL_LABEL,
    files: [
      {
        role: 'primary',
        url: stored.url,
        mime_type: mimeType,
        width,
        height,
      },
    ],
    metadata: {
      model: POLLINATIONS_MODEL_LABEL,
      provider: 'pollinations',
      executionMode: 'pollinations',
      width,
      height,
    },
  };

  const finalSnapshot = buildPollinationsSnapshot({
    responseId,
    status: 'completed',
    phase: 'finished',
    startedAt,
    sequenceNumber: seq++,
    falReason: params.falReason,
    outputText: `Generated 1 image via Free Fallback · Pollinations FLUX (${width}×${height}).`,
    finalArtifacts: [finalArtifact],
  });

  if (!params.signal?.aborted) {
    params.onSnapshot(finalSnapshot);
  }
  return finalSnapshot;
}
