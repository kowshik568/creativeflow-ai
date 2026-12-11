import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import {
  ALLOWED_UPLOAD_MIME_TYPES,
  FAL_ENGINE_LABEL,
  FAL_SDK_NAME,
  FAL_SDK_VERSION,
  MAX_DOWNLOAD_BYTES,
  MAX_UPLOAD_BYTES,
  formatAgentError,
  getServerFalClient,
  isAllowedDownloadContentType,
  isAllowedFalMediaUrl,
  isFalConfigured,
  isRealFalArtifactId,
  isValidResourceId,
  probeFalConnection,
  recordFalAuthStatus,
  serializeAgentResponseView,
  verifyImageMagicBytes,
} from './src/lib/fal.ts';
import type {
  AgentAnswerPayload,
  AgentProvider,
  GenerationMode,
} from './src/types/agent.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function buildGuidedPrompt(prompt: string, mode: GenerationMode): string {
  const trimmed = prompt.trim();
  if (mode === 'video') {
    const mentionsVideo = /\b(video|clip|motion|animate|animation|film|footage|reel|camera movement|reveal)\b/i.test(
      trimmed,
    );
    return mentionsVideo
      ? trimmed
      : `${trimmed}\n\nOutput format requested: generate a cinematic video.`;
  }
  return trimmed;
}

function sendSseEvent(res: express.Response, event: string, data: unknown) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function sanitizeDownloadFilename(raw: string | undefined, fallbackExt: string): string {
  const base = (raw || `creativeflow-${Date.now()}`)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80);
  if (!base.includes('.')) {
    return `${base}.${fallbackExt}`;
  }
  return base;
}

function syncAuthStatusFromError(formatted: {
  code: string;
  message: string;
  status: number;
  httpStatus?: number | null;
  connectionStatus?: import('./src/types/agent.ts').FalConnectionStatus;
}): void {
  if (formatted.connectionStatus) {
    recordFalAuthStatus(
      formatted.connectionStatus,
      formatted.connectionStatus === 'NOT_CONFIGURED' ? null : formatted.message,
      formatted.httpStatus ?? formatted.status,
    );
    return;
  }
  if (formatted.code === 'FAL_KEY_MISSING') {
    recordFalAuthStatus('NOT_CONFIGURED', null, null);
  } else if (formatted.status === 401) {
    recordFalAuthStatus('INVALID_KEY', formatted.message, 401);
  } else if (formatted.status === 403) {
    recordFalAuthStatus('INSUFFICIENT_PERMISSIONS', formatted.message, 403);
  } else if (formatted.status === 429 || formatted.status >= 502) {
    recordFalAuthStatus('SERVICE_UNAVAILABLE', formatted.message, formatted.status);
  }
}

function createSimpleRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const existing = buckets.get(key);
    if (!existing || now >= existing.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      if (buckets.size > 1000) {
        for (const [k, v] of buckets) {
          if (now >= v.resetAt) buckets.delete(k);
        }
      }
      next();
      return;
    }
    if (existing.count >= maxRequests) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please wait a moment before trying again.',
      });
      return;
    }
    existing.count += 1;
    next();
  };
}

function inferImageMimeType(url: string, requestedMime?: unknown): string {
  if (typeof requestedMime === 'string' && ALLOWED_UPLOAD_MIME_TYPES.has(requestedMime)) {
    return requestedMime;
  }
  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  return 'image/png';
}

const STRICT_BASE64_REGEX = /^[A-Za-z0-9+/]+={0,2}$/;

export async function createExpressApp(options?: {
  attachFrontend?: boolean;
  rateLimitMax?: number;
}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers (iframe-compatible)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Scoped JSON limits: 16 MB only for base64 image upload, 512 KB for all other routes
  const uploadJsonParser = express.json({ limit: '16mb' });
  const standardJsonParser = express.json({ limit: '512kb' });
  app.use((req, res, next) => {
    if (req.path === '/api/agent/upload') {
      uploadJsonParser(req, res, next);
    } else {
      standardJsonParser(req, res, next);
    }
  });

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (err instanceof SyntaxError && 'body' in (err as object)) {
        res.status(400).json({
          code: 'INVALID_JSON',
          message: 'Request body must be valid JSON.',
        });
        return;
      }
      if ((err as { type?: string } | null)?.type === 'entity.too.large') {
        res.status(413).json({
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request payload exceeds the allowed size limit.',
        });
        return;
      }
      next(err);
    },
  );

  const agentMutationLimiter = createSimpleRateLimiter(
    options?.rateLimitMax ?? 40,
    60_000,
  );

  // 1. Health & fal Agent SDK connection status (never exposes FAL_KEY)
  app.get('/api/agent/health', async (req, res) => {
    const force = req.query.force === '1' || req.query.force === 'true';
    const probe = await probeFalConnection({ force });

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.json({
      provider: 'fal' as AgentProvider,
      engine: FAL_ENGINE_LABEL,
      configured: probe.configured,
      connectionStatus: probe.connectionStatus,
      statusLabel: probe.statusLabel,
      errorCategory: probe.errorCategory,
      authError: probe.authError,
      recoveryHint: probe.recoveryHint,
      httpStatus: probe.httpStatus,
      checkedAt: probe.checkedAt,
      sdk: FAL_SDK_NAME,
      sdkVersion: FAL_SDK_VERSION,
      capabilities: {
        reasoning: true,
        clarifications: true,
        referenceAnalysis: true,
        imageGeneration: true,
        videoGeneration: true,
      },
      diagnostics: probe.diagnostics,
    });
  });

  // 2. Upload reference image directly to fal Storage CDN via client.storage.upload
  app.post('/api/agent/upload', agentMutationLimiter, async (req, res) => {
    try {
      const { dataBase64, mimeType, fileName } = req.body ?? {};

      if (typeof dataBase64 !== 'string' || typeof mimeType !== 'string') {
        res.status(400).json({
          code: 'INVALID_UPLOAD',
          message: 'Missing image payload or MIME type.',
        });
        return;
      }

      if (!ALLOWED_UPLOAD_MIME_TYPES.has(mimeType)) {
        res.status(415).json({
          code: 'UNSUPPORTED_MEDIA_TYPE',
          message:
            'Unsupported file type. Please attach a PNG, JPEG, WebP, or GIF image.',
        });
        return;
      }

      const compactBase64 = dataBase64.replace(/\s+/g, '');
      if (
        compactBase64.length === 0 ||
        compactBase64.length % 4 !== 0 ||
        !STRICT_BASE64_REGEX.test(compactBase64)
      ) {
        res.status(400).json({
          code: 'INVALID_UPLOAD_ENCODING',
          message: 'Uploaded image payload is not valid base64.',
        });
        return;
      }

      const buffer = Buffer.from(compactBase64, 'base64');
      if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
        res.status(413).json({
          code: 'FILE_TOO_LARGE',
          message: 'Image exceeds the 10 MB attachment limit.',
        });
        return;
      }

      if (!verifyImageMagicBytes(buffer, mimeType)) {
        res.status(400).json({
          code: 'INVALID_IMAGE_CONTENT',
          message: 'File content does not match the declared image format.',
        });
        return;
      }

      const safeName = sanitizeDownloadFilename(
        typeof fileName === 'string' ? fileName : 'reference',
        mimeType.split('/')[1] || 'png',
      );

      const client = getServerFalClient();
      const file = new File([buffer], safeName, { type: mimeType });
      const url = await client.storage.upload(file);
      recordFalAuthStatus('CONNECTED', null, 200);

      res.json({
        url,
        mimeType,
        size: buffer.length,
        name: safeName,
        provider: 'fal' as AgentProvider,
      });
    } catch (error) {
      const formatted = formatAgentError(error);
      syncAuthStatusFromError(formatted);
      res.status(formatted.status).json({
        code: formatted.code,
        message: formatted.message,
      });
    }
  });

  // 2b. Validate and import a verified fal CDN image URL for reuse as a reference
  app.post('/api/agent/import-reference', agentMutationLimiter, async (req, res) => {
    try {
      const { url, name, mimeType } = req.body ?? {};

      if (typeof url !== 'string' || !url.trim()) {
        res.status(400).json({
          code: 'INVALID_REFERENCE_URL',
          message: 'A valid generated image URL is required.',
        });
        return;
      }

      const trimmedUrl = url.trim();
      if (!isAllowedFalMediaUrl(trimmedUrl)) {
        res.status(400).json({
          code: 'INVALID_REFERENCE_URL',
          message: 'Only verified fal media URLs can be imported as references.',
        });
        return;
      }

      const resolvedMime = inferImageMimeType(trimmedUrl, mimeType);
      const ext = resolvedMime.split('/')[1]?.replace('jpeg', 'jpg') || 'png';

      res.json({
        url: trimmedUrl,
        mimeType: resolvedMime,
        size: 0,
        name: sanitizeDownloadFilename(
          typeof name === 'string' ? name : `generated-reference.${ext}`,
          ext,
        ),
        provider: 'fal' as AgentProvider,
      });
    } catch (error) {
      const formatted = formatAgentError(error);
      syncAuthStatusFromError(formatted);
      res.status(formatted.status).json({
        code: formatted.code,
        message: formatted.message,
      });
    }
  });

  // 3. Stream an agent conversation turn via official client.agent.stream()
  app.post('/api/agent/stream', agentMutationLimiter, async (req, res) => {
    const {
      prompt,
      mode = 'image',
      conversationId,
      attachments,
      askClarifications = true,
      reviewBeforeGenerating = false,
    } = req.body ?? {};

    if (typeof prompt !== 'string' || prompt.trim().length === 0) {
      res.status(400).json({
        code: 'INVALID_PROMPT',
        message: 'Please describe what you would like to create.',
      });
      return;
    }

    if (prompt.length > 8000) {
      res.status(400).json({
        code: 'PROMPT_TOO_LONG',
        message: 'Prompt exceeds the 8,000-character limit.',
      });
      return;
    }

    const normalizedMode: GenerationMode = mode === 'video' ? 'video' : 'image';

    const validatedImageUrls: string[] = [];
    const validatedFileUrls: string[] = [];
    const validatedArtifactIds: string[] = [];
    if (Array.isArray(attachments)) {
      if (attachments.length > 4) {
        res.status(400).json({
          code: 'TOO_MANY_ATTACHMENTS',
          message: 'You can attach up to 4 reference images per prompt.',
        });
        return;
      }
      for (const att of attachments) {
        const rawUrl = att && typeof att.url === 'string' ? att.url.trim() : '';
        const rawArtifactId =
          att && typeof att.artifactId === 'string' ? att.artifactId.trim() : '';
        const rawMime =
          att && typeof att.mimeType === 'string' ? att.mimeType.toLowerCase() : '';

        if (rawArtifactId && isRealFalArtifactId(rawArtifactId)) {
          validatedArtifactIds.push(rawArtifactId);
        } else if (isAllowedFalMediaUrl(rawUrl)) {
          if (rawMime.startsWith('video/')) {
            validatedFileUrls.push(rawUrl);
          } else {
            validatedImageUrls.push(rawUrl);
          }
        } else {
          res.status(400).json({
            code: 'INVALID_ATTACHMENT_URL',
            message:
              'Reference media must be uploaded through the studio before submission.',
          });
          return;
        }
      }
    }

    if (
      conversationId !== undefined &&
      conversationId !== null &&
      conversationId !== '' &&
      !isValidResourceId(conversationId)
    ) {
      res.status(400).json({
        code: 'INVALID_CONVERSATION_ID',
        message: 'Conversation identifier is invalid.',
      });
      return;
    }

    if (!isFalConfigured()) {
      recordFalAuthStatus('NOT_CONFIGURED', null, null);
      res.status(503).json({
        code: 'FAL_KEY_MISSING',
        message:
          'FAL_KEY is not configured on the server. Add a fal API key with the AGENT permission preset to your environment variables and restart the server.',
      });
      return;
    }

    // Set SSE headers
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    try {
      const client = getServerFalClient();
      const guidedPrompt = buildGuidedPrompt(prompt, normalizedMode);

      const hasStructuredAttachments =
        validatedImageUrls.length > 0 ||
        validatedFileUrls.length > 0 ||
        validatedArtifactIds.length > 0;

      const inputPayload = hasStructuredAttachments
        ? ([
            {
              role: 'user' as const,
              content: [
                { type: 'input_text' as const, text: guidedPrompt },
                ...validatedImageUrls.map((image_url) => ({
                  type: 'input_image' as const,
                  image_url,
                })),
                ...validatedFileUrls.map((file_url) => ({
                  type: 'input_file' as const,
                  file_url,
                })),
                ...validatedArtifactIds.map((artifact_id) => ({
                  type: 'fal.input_artifact' as const,
                  artifact_id,
                })),
              ],
            },
          ] as [
            {
              role: 'user';
              content: Array<
                | { type: 'input_text'; text: string }
                | { type: 'input_image'; image_url: string }
                | { type: 'input_file'; file_url: string }
                | { type: 'fal.input_artifact'; artifact_id: string }
              >;
            },
          ])
        : guidedPrompt;

      const falOptions: NonNullable<
        Parameters<typeof client.agent.stream>[0]['fal']
      > = {};
      if (askClarifications) {
        falOptions.on_ambiguity = 'ask';
      }
      if (reviewBeforeGenerating) {
        falOptions.generation_settings_overrides = {
          reviewBeforeGenerating: true,
        };
      }

      const requestPayload: Parameters<typeof client.agent.stream>[0] = {
        input: inputPayload,
        ...(typeof conversationId === 'string' && conversationId.trim().length > 0
          ? { conversation: conversationId.trim() }
          : {}),
        ...(Object.keys(falOptions).length > 0 ? { fal: falOptions } : {}),
      };

      let lastSnapshot: ReturnType<typeof serializeAgentResponseView> | null = null;

      const stream = client.agent.stream(requestPayload, {
        signal: abortController.signal,
        onAccepted: (accepted) => {
          recordFalAuthStatus('CONNECTED', null, 200);
          const serialized = serializeAgentResponseView(accepted);
          lastSnapshot = serialized;
          sendSseEvent(res, 'snapshot', {
            ...serialized,
            provider: 'fal' as AgentProvider,
          });
        },
      });

      for await (const snapshot of stream) {
        recordFalAuthStatus('CONNECTED', null, 200);
        const serialized = serializeAgentResponseView(snapshot);
        lastSnapshot = serialized;
        sendSseEvent(res, 'snapshot', {
          ...serialized,
          provider: 'fal' as AgentProvider,
        });
      }

      // Authoritative reconciliation: if the stream closed before final artifacts or
      // terminal status arrived, retrieve the response once to ensure media is delivered.
      if (
        !abortController.signal.aborted &&
        lastSnapshot?.id &&
        lastSnapshot.phase !== 'waiting_for_input' &&
        (lastSnapshot.status === 'queued' ||
          lastSnapshot.status === 'in_progress' ||
          (lastSnapshot.status === 'completed' &&
            lastSnapshot.final_artifacts.length === 0 &&
            lastSnapshot.artifacts.length === 0 &&
            lastSnapshot.operations.length > 0))
      ) {
        try {
          const authoritative = await client.agent.responses.retrieve(
            lastSnapshot.id,
            {
              signal: abortController.signal,
            },
          );
          const finalSerialized = serializeAgentResponseView(authoritative);
          sendSseEvent(res, 'snapshot', {
            ...finalSerialized,
            provider: 'fal' as AgentProvider,
          });
        } catch {
          // Stream already delivered best-available snapshot
        }
      }

      sendSseEvent(res, 'done', { ok: true });
    } catch (error) {
      if (!abortController.signal.aborted) {
        const formatted = formatAgentError(error);
        syncAuthStatusFromError(formatted);
        sendSseEvent(res, 'error', {
          code: formatted.code,
          message: formatted.message,
        });
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // 3b. Execute an approved fal production plan via official client.agent.plans.run()
  app.post('/api/agent/plan/run', agentMutationLimiter, async (req, res) => {
    const { planId, conversationId, expectedRevision = 1 } = req.body ?? {};

    if (!isValidResourceId(planId) || !isValidResourceId(conversationId)) {
      res.status(400).json({
        code: 'INVALID_PLAN_REQUEST',
        message: 'Valid plan ID and fal conversation ID are required.',
      });
      return;
    }

    const revNum = Number(expectedRevision);
    if (!Number.isInteger(revNum) || revNum < 1 || revNum > 1000) {
      res.status(400).json({
        code: 'INVALID_PLAN_REVISION',
        message: 'Plan revision must be a positive integer.',
      });
      return;
    }

    if (!isFalConfigured()) {
      recordFalAuthStatus('NOT_CONFIGURED', null, null);
      res.status(503).json({
        code: 'FAL_KEY_MISSING',
        message:
          'FAL_KEY is not configured on the server. Add a fal API key with the AGENT permission preset.',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    try {
      const client = getServerFalClient();
      const started = await client.agent.plans.run(
        planId.trim(),
        {
          conversation: conversationId.trim(),
          expected_revision: revNum,
        },
        { signal: abortController.signal },
      );

      recordFalAuthStatus('CONNECTED', null, 200);
      let lastSnapshot = serializeAgentResponseView(started);
      sendSseEvent(res, 'snapshot', {
        ...lastSnapshot,
        provider: 'fal' as AgentProvider,
      });

      if (
        lastSnapshot.id &&
        (lastSnapshot.status === 'queued' ||
          lastSnapshot.status === 'in_progress') &&
        lastSnapshot.phase !== 'waiting_for_input' &&
        !lastSnapshot.pending_submission
      ) {
        const stream = client.agent.responses.stream(lastSnapshot.id, {
          signal: abortController.signal,
        });
        for await (const snapshot of stream) {
          const serialized = serializeAgentResponseView(snapshot);
          lastSnapshot = serialized;
          sendSseEvent(res, 'snapshot', {
            ...serialized,
            provider: 'fal' as AgentProvider,
          });
        }
      }

      if (
        !abortController.signal.aborted &&
        lastSnapshot.id &&
        lastSnapshot.phase !== 'waiting_for_input' &&
        !lastSnapshot.pending_submission &&
        (lastSnapshot.status === 'queued' ||
          lastSnapshot.status === 'in_progress')
      ) {
        try {
          const authoritative = await client.agent.responses.retrieve(
            lastSnapshot.id,
            { signal: abortController.signal },
          );
          sendSseEvent(res, 'snapshot', {
            ...serializeAgentResponseView(authoritative),
            provider: 'fal' as AgentProvider,
          });
        } catch {
          // Best-available snapshot already emitted
        }
      }

      sendSseEvent(res, 'done', { ok: true });
    } catch (error) {
      if (!abortController.signal.aborted) {
        const formatted = formatAgentError(error);
        syncAuthStatusFromError(formatted);
        sendSseEvent(res, 'error', {
          code: formatted.code,
          message: formatted.message,
        });
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // 4. Answer a clarification question or approval request via client.agent.responses.answer()
  app.post('/api/agent/answer', agentMutationLimiter, async (req, res) => {
    const { responseId, inputRequestId, answer } = req.body ?? {};

    if (
      !isValidResourceId(responseId) ||
      !isValidResourceId(inputRequestId) ||
      !answer ||
      typeof answer !== 'object'
    ) {
      res.status(400).json({
        code: 'INVALID_ANSWER',
        message:
          'Valid response ID, input request ID, and answer payload are required.',
      });
      return;
    }

    const answerCandidate = answer as Record<string, unknown>;
    const validApproval =
      answerCandidate.kind === 'approval' &&
      (answerCandidate.decision === 'approve' ||
        answerCandidate.decision === 'reject');
    const validAnswers =
      answerCandidate.kind === 'answers' && Array.isArray(answerCandidate.answers);
    if (!validApproval && !validAnswers) {
      res.status(400).json({
        code: 'INVALID_ANSWER_SHAPE',
        message:
          'Answer payload must be a valid clarification answer or approval decision.',
      });
      return;
    }

    if (!isFalConfigured()) {
      recordFalAuthStatus('NOT_CONFIGURED', null, null);
      res.status(503).json({
        code: 'FAL_KEY_MISSING',
        message: 'FAL_KEY is not configured on the server.',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    try {
      const client = getServerFalClient();
      const answered = await client.agent.responses.answer(
        responseId.trim(),
        {
          input_request_id: inputRequestId.trim(),
          answer: answer as AgentAnswerPayload,
        },
        { signal: abortController.signal },
      );

      recordFalAuthStatus('CONNECTED', null, 200);
      let lastAnswered = serializeAgentResponseView(answered);
      sendSseEvent(res, 'snapshot', {
        ...lastAnswered,
        provider: 'fal' as AgentProvider,
      });

      if (
        !lastAnswered.pending_submission &&
        (answered.status === 'queued' ||
          answered.status === 'in_progress' ||
          answered.fal.phase === 'queued' ||
          answered.fal.phase === 'running')
      ) {
        const resumedStream = client.agent.responses.stream(responseId.trim(), {
          signal: abortController.signal,
        });
        for await (const snapshot of resumedStream) {
          lastAnswered = serializeAgentResponseView(snapshot);
          sendSseEvent(res, 'snapshot', {
            ...lastAnswered,
            provider: 'fal' as AgentProvider,
          });
        }

        if (
          !abortController.signal.aborted &&
          lastAnswered.id &&
          lastAnswered.phase !== 'waiting_for_input' &&
          !lastAnswered.pending_submission &&
          (lastAnswered.status === 'queued' ||
            lastAnswered.status === 'in_progress' ||
            (lastAnswered.status === 'completed' &&
              lastAnswered.final_artifacts.length === 0 &&
              lastAnswered.artifacts.length === 0 &&
              lastAnswered.operations.length > 0))
        ) {
          try {
            const authoritative = await client.agent.responses.retrieve(
              lastAnswered.id,
              { signal: abortController.signal },
            );
            sendSseEvent(res, 'snapshot', {
              ...serializeAgentResponseView(authoritative),
              provider: 'fal' as AgentProvider,
            });
          } catch {
            // Stream already delivered best-available snapshot
          }
        }
      }

      sendSseEvent(res, 'done', { ok: true });
    } catch (error) {
      if (!abortController.signal.aborted) {
        const formatted = formatAgentError(error);
        syncAuthStatusFromError(formatted);
        sendSseEvent(res, 'error', {
          code: formatted.code,
          message: formatted.message,
        });
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // 5. Cancel an in-flight fal Agent response via client.agent.responses.cancel()
  app.post('/api/agent/cancel', async (req, res) => {
    try {
      const { responseId } = req.body ?? {};
      if (!isValidResourceId(responseId)) {
        res.status(400).json({
          code: 'INVALID_RESPONSE_ID',
          message: 'A valid response ID is required to cancel.',
        });
        return;
      }

      const client = getServerFalClient();
      const cancelled = await client.agent.responses.cancel(responseId.trim());
      recordFalAuthStatus('CONNECTED', null, 200);
      res.json({
        ...serializeAgentResponseView(cancelled),
        provider: 'fal' as AgentProvider,
      });
    } catch (error) {
      const formatted = formatAgentError(error);
      syncAuthStatusFromError(formatted);
      res.status(formatted.status).json({
        code: formatted.code,
        message: formatted.message,
      });
    }
  });

  // 6. Retrieve an existing response via client.agent.responses.retrieve()
  app.get('/api/agent/responses/:id', async (req, res) => {
    try {
      const responseId = req.params.id?.trim();
      if (!isValidResourceId(responseId)) {
        res.status(400).json({
          code: 'INVALID_RESPONSE_ID',
          message: 'Valid response ID is required.',
        });
        return;
      }
      const client = getServerFalClient();
      const snapshot = await client.agent.responses.retrieve(responseId);
      recordFalAuthStatus('CONNECTED', null, 200);
      res.json({
        ...serializeAgentResponseView(snapshot),
        provider: 'fal' as AgentProvider,
      });
    } catch (error) {
      const formatted = formatAgentError(error);
      syncAuthStatusFromError(formatted);
      res.status(formatted.status).json({
        code: formatted.code,
        message: formatted.message,
      });
    }
  });

  // 6b. Resume live SSE streaming via client.agent.responses.stream()
  app.get('/api/agent/responses/:id/stream', async (req, res) => {
    const responseId = req.params.id?.trim();
    if (!isValidResourceId(responseId)) {
      res.status(400).json({
        code: 'INVALID_RESPONSE_ID',
        message: 'Valid response ID is required.',
      });
      return;
    }

    if (!isFalConfigured()) {
      recordFalAuthStatus('NOT_CONFIGURED', null, null);
      res.status(503).json({
        code: 'FAL_KEY_MISSING',
        message: 'FAL_KEY is not configured on the server.',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    try {
      const client = getServerFalClient();
      const stream = client.agent.responses.stream(responseId, {
        signal: abortController.signal,
      });
      for await (const snapshot of stream) {
        recordFalAuthStatus('CONNECTED', null, 200);
        sendSseEvent(res, 'snapshot', {
          ...serializeAgentResponseView(snapshot),
          provider: 'fal' as AgentProvider,
        });
      }
      sendSseEvent(res, 'done', { ok: true });
    } catch (error) {
      if (!abortController.signal.aborted) {
        const formatted = formatAgentError(error);
        syncAuthStatusFromError(formatted);
        sendSseEvent(res, 'error', {
          code: formatted.code,
          message: formatted.message,
        });
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // 7. Verified fal CDN media download proxy (avoids cross-origin download restrictions,
  // re-validates every redirect hop against the HTTPS allowlist, and caps response size)
  app.get('/api/media/download', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const requestedName =
      typeof req.query.filename === 'string' ? req.query.filename : undefined;

    if (!isAllowedFalMediaUrl(rawUrl)) {
      res.status(400).json({
        code: 'INVALID_MEDIA_URL',
        message: 'Downloads are restricted to verified fal media URLs.',
      });
      return;
    }

    try {
      let currentUrl = rawUrl;
      let upstream: Response | null = null;

      for (let hop = 0; hop < 4; hop++) {
        const candidate = await fetch(currentUrl, {
          redirect: 'manual',
          signal: AbortSignal.timeout(30_000),
        });

        if (
          candidate.status >= 300 &&
          candidate.status < 400 &&
          candidate.headers.get('location')
        ) {
          const nextUrl = new URL(
            candidate.headers.get('location')!,
            currentUrl,
          ).toString();
          if (!isAllowedFalMediaUrl(nextUrl)) {
            res.status(400).json({
              code: 'BLOCKED_REDIRECT',
              message: 'Blocked redirect to a non-allowlisted host.',
            });
            return;
          }
          currentUrl = nextUrl;
          continue;
        }

        upstream = candidate;
        break;
      }

      if (!upstream || !upstream.ok || !upstream.body) {
        res.status(upstream?.status || 502).json({
          code: 'DOWNLOAD_FAILED',
          message: 'Unable to fetch the generated media asset.',
        });
        return;
      }

      const contentType =
        upstream.headers.get('content-type') || 'application/octet-stream';
      if (!isAllowedDownloadContentType(contentType)) {
        res.status(415).json({
          code: 'UNSUPPORTED_DOWNLOAD_TYPE',
          message: 'Upstream resource is not a supported media file.',
        });
        return;
      }

      const contentLengthHeader = upstream.headers.get('content-length');
      if (contentLengthHeader && Number(contentLengthHeader) > MAX_DOWNLOAD_BYTES) {
        res.status(413).json({
          code: 'MEDIA_TOO_LARGE',
          message: 'Media asset exceeds the maximum download size.',
        });
        return;
      }

      const ext = contentType.includes('mp4')
        ? 'mp4'
        : contentType.includes('webm')
          ? 'webm'
          : contentType.includes('jpeg')
            ? 'jpg'
            : contentType.includes('webp')
              ? 'webp'
              : 'png';

      const filename = sanitizeDownloadFilename(requestedName, ext);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');

      let transferred = 0;
      const nodeStream = Readable.fromWeb(
        upstream.body as unknown as WebReadableStream,
      );
      nodeStream.on('data', (chunk: Buffer) => {
        transferred += chunk.length;
        if (transferred > MAX_DOWNLOAD_BYTES) {
          nodeStream.destroy(new Error('Download size limit exceeded'));
        }
      });
      nodeStream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({
          code: 'DOWNLOAD_FAILED',
          message: 'Network error while downloading media.',
        });
      }
    }
  });

  // Return structured JSON 404 for unknown API paths instead of SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({
      code: 'NOT_FOUND',
      message: 'API endpoint not found.',
    });
  });

  if (options?.attachFrontend !== false) {
    if (!IS_PROD) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(__dirname, 'dist');
      app.use(
        express.static(distDir, {
          setHeaders: (res, filePath) => {
            if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else if (filePath.endsWith('index.html')) {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        }),
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Final structured error handler (prevents leaking stack traces in production)
  app.use(
    (
      _err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      if (res.headersSent) return;
      res.status(500).json({
        code: 'INTERNAL_ERROR',
        message: 'An unexpected server error occurred.',
      });
    },
  );

  return app;
}

const isMainModule =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  createExpressApp({ attachFrontend: true })
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`CREATIVEFLOW server listening on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start CREATIVEFLOW server:', err);
      process.exit(1);
    });
}
