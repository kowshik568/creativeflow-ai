import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import {
  ALLOWED_UPLOAD_MIME_TYPES,
  FAL_DIRECT_ENGINE_LABEL,
  FAL_ENGINE_LABEL,
  FAL_SDK_NAME,
  FAL_SDK_VERSION,
  MAX_DOWNLOAD_BYTES,
  MAX_UPLOAD_BYTES,
  formatAgentError,
  getCachedFalProbe,
  getServerFalClient,
  isAllowedDownloadContentType,
  isAllowedFalMediaUrl,
  isFalConfigured,
  isFalKeyMalformed,
  isRealFalArtifactId,
  isValidResourceId,
  logFalServerError,
  probeFalConnection,
  recordFalAuthStatus,
  runDirectFalGeneration,
  serializeAgentResponseView,
  verifyImageMagicBytes,
} from './src/lib/fal.ts';
import {
  PollinationsFallbackError,
  isPollinationsConfigured,
  runPollinationsFallbackGeneration,
} from './src/lib/pollinations.ts';
import crypto from 'node:crypto';
import type {
  AgentAnswerPayload,
  AgentProvider,
  AgentSnapshot,
  AspectRatioOption,
  AuthSessionUser,
  GenerationMode,
} from './src/types/agent.ts';
import type { ChatMessage, ProjectReference } from './src/types/conversation.ts';
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  claimFirstRunEvaluator,
  clearSessionFalKey,
  getAuthConfigMode,
  getAuthenticatedUserFromRequest,
  getSessionFalKey,
  getSessionTokenFromRequest,
  isHttpsRequest,
  isValidSameOriginMutation,
  registerNewUser,
  resolveSessionUserRecord,
  setSessionFalKey,
  signSessionToken,
  verifyEvaluatorCredentials,
} from './src/lib/auth.ts';
import {
  createBoardForUser,
  deleteAllBoardsForUser,
  deleteAssetForUser,
  deleteBoardForUser,
  getBoardForUser,
  getDb,
  getLocalMediaForUser,
  listAssetsForUser,
  listBoardsByUser,
  listMessagesForBoard,
  normalizeAspectRatio,
  normalizeGenerationMode,
  toggleAssetSavedForUser,
  updateBoardForUser,
  upsertAssetForUser,
  upsertMessageForBoard,
} from './src/lib/db.ts';
import {
  extractIntermediateMediaArtifacts,
  extractMediaArtifacts,
  generateConversationTitle,
  isLocalMediaUrl,
} from './src/lib/agentUtils.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function buildGuidedPrompt(
  prompt: string,
  mode: GenerationMode,
  aspectRatio?: AspectRatioOption,
): string {
  const trimmed = prompt.trim();
  const ratioLine =
    aspectRatio && !trimmed.includes(aspectRatio)
      ? `\nTarget aspect ratio: ${aspectRatio}.`
      : '';
  if (mode === 'video') {
    const mentionsVideo = /\b(video|clip|motion|animate|animation|film|footage|reel|camera movement|reveal)\b/i.test(
      trimmed,
    );
    return mentionsVideo
      ? `${trimmed}${ratioLine}`
      : `${trimmed}\n\nOutput format requested: generate a cinematic video.${ratioLine}`;
  }
  return `${trimmed}${ratioLine}`;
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

function isAllowedStudioMediaUrl(url: string): boolean {
  return isAllowedFalMediaUrl(url) || isLocalMediaUrl(url);
}

function syncAuthStatusFromError(
  formatted: {
    code: string;
    message: string;
    status: number;
    httpStatus?: number | null;
    connectionStatus?: import('./src/types/agent.ts').FalConnectionStatus;
  },
  isSessionOverride = false,
): void {
  // Never let an individual user's BYOK key mutate the shared server probe cache.
  if (isSessionOverride) return;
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

function getReqUser(res: express.Response): AuthSessionUser & { id: string } {
  return res.locals.user as AuthSessionUser & { id: string };
}

function persistAgentSnapshot(params: {
  boardId: string;
  userId: string;
  assistantMsgId: string;
  prompt: string;
  mode: GenerationMode;
  aspectRatio: AspectRatioOption;
  snapshot: AgentSnapshot;
  startedAt: number;
  skillId?: string;
}): void {
  const {
    boardId,
    userId,
    assistantMsgId,
    prompt,
    mode,
    aspectRatio,
    snapshot,
    startedAt,
    skillId,
  } = params;

  const media = extractMediaArtifacts(snapshot, {
    prompt,
    conversationId: boardId,
    messageId: assistantMsgId,
  }).map((m) => ({ ...m, aspectRatio }));

  const intermediateMedia = extractIntermediateMediaArtifacts(snapshot, media, {
    prompt,
    conversationId: boardId,
    messageId: assistantMsgId,
  }).map((m) => ({ ...m, aspectRatio }));

  const isTerminal =
    snapshot.status === 'completed' ||
    snapshot.status === 'failed' ||
    snapshot.status === 'cancelled';

  upsertMessageForBoard({
    id: assistantMsgId,
    boardId,
    userId,
    role: 'assistant',
    content: snapshot.output_text || '',
    createdAt: startedAt + 1,
    metadata: {
      mode,
      aspectRatio,
      provider: snapshot.provider ?? 'fal',
      responseId: snapshot.id || undefined,
      status: snapshot.status,
      phase: snapshot.phase,
      media,
      intermediateMedia,
      pendingInputs: snapshot.pending_inputs,
      pendingSubmission: snapshot.pending_submission ?? null,
      activities: snapshot.activities,
      operations: snapshot.operations,
      plans: snapshot.plans,
      error: snapshot.error,
      notice: snapshot.notice ?? null,
      sourcePrompt: prompt,
      usageCost:
        typeof snapshot.usage_cost === 'number' ? snapshot.usage_cost : null,
      skillId,
      startedAt,
      completedAt: isTerminal ? Date.now() : undefined,
    },
  });

  if (snapshot.conversation_id) {
    updateBoardForUser(boardId, userId, {
      falConversationId: snapshot.conversation_id,
      lastMode: mode,
      aspectRatio,
      updatedAt: Date.now(),
    });
  } else {
    updateBoardForUser(boardId, userId, {
      lastMode: mode,
      aspectRatio,
      updatedAt: Date.now(),
    });
  }

  for (const asset of media) {
    if (!isAllowedStudioMediaUrl(asset.url)) continue;
    upsertAssetForUser({
      id: asset.id,
      boardId,
      userId,
      messageId: assistantMsgId,
      type: asset.type,
      url: asset.url,
      mimeType: asset.mimeType,
      artifactId: asset.artifactId,
      prompt,
      status: 'completed',
      aspectRatio,
      width: asset.width,
      height: asset.height,
      duration: asset.duration,
      model: asset.model,
      assetCategory: 'generated',
      createdAt: asset.createdAt,
    });
  }

  for (const asset of intermediateMedia) {
    if (!isAllowedStudioMediaUrl(asset.url)) continue;
    upsertAssetForUser({
      id: asset.id,
      boardId,
      userId,
      messageId: assistantMsgId,
      type: asset.type,
      url: asset.url,
      mimeType: asset.mimeType,
      artifactId: asset.artifactId,
      prompt,
      status: 'completed',
      aspectRatio,
      width: asset.width,
      height: asset.height,
      duration: asset.duration,
      model: asset.model,
      assetCategory: 'intermediate',
      createdAt: asset.createdAt,
    });
  }
}

export async function createExpressApp(options?: {
  attachFrontend?: boolean;
  rateLimitMax?: number;
  authRateLimitMax?: number;
}) {
  // Initialize SQLite database & WAL mode eagerly at server startup
  getDb();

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
  const authMutationLimiter = createSimpleRateLimiter(
    options?.authRateLimitMax ?? 20,
    60_000,
  );

  // Enforce same-origin checks on state-changing API requests (CSRF protection)
  app.use('/api', (req, res, next) => {
    const method = req.method.toUpperCase();
    if (
      method !== 'GET' &&
      method !== 'HEAD' &&
      method !== 'OPTIONS' &&
      !isValidSameOriginMutation(req)
    ) {
      res.status(403).json({
        code: 'CSRF_ORIGIN_MISMATCH',
        message: 'Cross-site requests are not permitted.',
      });
      return;
    }
    next();
  });

  // Authentication endpoints (HTTP-only HMAC-signed session cookies)
  app.get('/api/auth/me', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    const rawUser = getAuthenticatedUserFromRequest(req);
    const user = rawUser ? resolveSessionUserRecord(rawUser) : null;
    const authMode = getAuthConfigMode();
    res.json({
      authenticated: Boolean(user),
      user,
      authMode,
      setupRequired: authMode === 'setup_required',
    });
  });

  app.post('/api/auth/login', authMutationLimiter, (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const { email, password } = req.body ?? {};
    const result = verifyEvaluatorCredentials(email, password);
    if (!result.ok) {
      res.status(result.status).json({
        code: result.code,
        message: result.message,
      });
      return;
    }

    const token = signSessionToken(result.user);
    res.setHeader(
      'Set-Cookie',
      buildSessionCookieHeader(token, { isHttps: isHttpsRequest(req) }),
    );
    res.json({
      authenticated: true,
      user: result.user,
      authMode: getAuthConfigMode(),
      setupRequired: false,
    });
  });

  app.post('/api/auth/setup', authMutationLimiter, (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const { email, password, name } = req.body ?? {};
    const result = claimFirstRunEvaluator(email, password, name);
    if (!result.ok) {
      res.status(result.status).json({
        code: result.code,
        message: result.message,
      });
      return;
    }

    const token = signSessionToken(result.user);
    res.setHeader(
      'Set-Cookie',
      buildSessionCookieHeader(token, { isHttps: isHttpsRequest(req) }),
    );
    res.status(201).json({
      authenticated: true,
      user: result.user,
      authMode: getAuthConfigMode(),
      setupRequired: false,
    });
  });

  app.post('/api/auth/register', authMutationLimiter, (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const { email, password, name } = req.body ?? {};
    const result = registerNewUser(email, password, name);
    if (!result.ok) {
      res.status(result.status).json({
        code: result.code,
        message: result.message,
      });
      return;
    }

    const token = signSessionToken(result.user);
    res.setHeader(
      'Set-Cookie',
      buildSessionCookieHeader(token, { isHttps: isHttpsRequest(req) }),
    );
    res.status(201).json({
      authenticated: true,
      user: result.user,
      authMode: getAuthConfigMode(),
      setupRequired: false,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionFalKey(getSessionTokenFromRequest(req));
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader(
      'Set-Cookie',
      buildClearSessionCookieHeader({ isHttps: isHttpsRequest(req) }),
    );
    res.json({
      authenticated: false,
      user: null,
      authMode: getAuthConfigMode(),
      setupRequired: getAuthConfigMode() === 'setup_required',
    });
  });

  const requireAuth: express.RequestHandler = (req, res, next) => {
    const rawUser = getAuthenticatedUserFromRequest(req);
    if (!rawUser) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(401).json({
        code: 'UNAUTHORIZED',
        message: 'Authentication required. Please sign in to continue.',
      });
      return;
    }
    res.locals.user = resolveSessionUserRecord(rawUser);
    next();
  };

  // Session-only BYOK fal.ai key endpoints (stored strictly in server memory, never persisted or returned)
  app.post('/api/auth/fal-key', requireAuth, authMutationLimiter, (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    const sessionToken = getSessionTokenFromRequest(req);
    const rawKey = req.body?.falKey;

    if (rawKey === '' || rawKey === null || rawKey === undefined) {
      clearSessionFalKey(sessionToken);
      res.json({
        ok: true,
        hasCustomFalKey: false,
        keySource: isFalConfigured() ? 'server' : 'none',
      });
      return;
    }

    if (typeof rawKey !== 'string') {
      res.status(400).json({
        code: 'INVALID_FAL_KEY',
        message: 'fal.ai API key must be a string.',
      });
      return;
    }

    const trimmed = rawKey.trim();
    if (!trimmed) {
      clearSessionFalKey(sessionToken);
      res.json({
        ok: true,
        hasCustomFalKey: false,
        keySource: isFalConfigured() ? 'server' : 'none',
      });
      return;
    }

    if (trimmed.length > 512 || !isFalConfigured(trimmed) || isFalKeyMalformed(trimmed)) {
      res.status(400).json({
        code: 'INVALID_FAL_KEY_FORMAT',
        message:
          'Invalid fal.ai API key format. Expected key_id:key_secret with no spaces or quotes.',
      });
      return;
    }

    setSessionFalKey(sessionToken, trimmed);
    res.json({
      ok: true,
      hasCustomFalKey: true,
      keySource: 'session',
    });
  });

  app.delete('/api/auth/fal-key', requireAuth, authMutationLimiter, (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    clearSessionFalKey(getSessionTokenFromRequest(req));
    res.json({
      ok: true,
      hasCustomFalKey: false,
      keySource: isFalConfigured() ? 'server' : 'none',
    });
  });

  app.use('/api/agent', requireAuth);
  app.use('/api/media', requireAuth);
  app.use('/api/boards', requireAuth);
  app.use('/api/assets', requireAuth);

  // User-scoped Boards & Assets REST API (SQLite backed, strict user_id isolation)
  app.get('/api/boards', (_req, res) => {
    const user = getReqUser(res);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      boards: listBoardsByUser(user.id),
    });
  });

  app.post('/api/boards', (req, res) => {
    const user = getReqUser(res);
    const { title, mode, aspectRatio, skillTitle, id } = req.body ?? {};
    if (id !== undefined && !isValidResourceId(id)) {
      res.status(400).json({
        code: 'INVALID_BOARD_ID',
        message: 'Board identifier contains invalid characters.',
      });
      return;
    }
    const board = createBoardForUser({
      id: typeof id === 'string' ? id.trim() : undefined,
      userId: user.id,
      title:
        typeof title === 'string' && title.trim()
          ? title.trim()
          : 'Untitled board',
      mode: normalizeGenerationMode(mode),
      aspectRatio: normalizeAspectRatio(aspectRatio),
      skillTitle: typeof skillTitle === 'string' ? skillTitle.slice(0, 80) : null,
    });
    res.status(201).json({ board });
  });

  app.patch('/api/boards/:id', (req, res) => {
    const user = getReqUser(res);
    const boardId = req.params.id?.trim();
    if (!isValidResourceId(boardId)) {
      res.status(400).json({
        code: 'INVALID_BOARD_ID',
        message: 'Valid board ID is required.',
      });
      return;
    }

    const { title, lastMode, aspectRatio, projectReferences } = req.body ?? {};
    let validatedRefs: ProjectReference[] | undefined;
    if (Array.isArray(projectReferences)) {
      validatedRefs = projectReferences
        .filter(
          (ref): ref is ProjectReference =>
            Boolean(ref) &&
            typeof ref === 'object' &&
            typeof ref.id === 'string' &&
            typeof ref.url === 'string' &&
            isAllowedFalMediaUrl(ref.url),
        )
        .slice(0, 24);
    }

    const updated = updateBoardForUser(boardId, user.id, {
      title: typeof title === 'string' ? title : undefined,
      lastMode: lastMode === 'image' || lastMode === 'video' ? lastMode : undefined,
      aspectRatio:
        aspectRatio === '16:9' || aspectRatio === '9:16' || aspectRatio === '1:1'
          ? aspectRatio
          : undefined,
      projectReferences: validatedRefs,
    });

    if (!updated) {
      res.status(404).json({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found.',
      });
      return;
    }
    res.json({ board: updated });
  });

  app.delete('/api/boards/:id', (req, res) => {
    const user = getReqUser(res);
    const boardId = req.params.id?.trim();
    if (!isValidResourceId(boardId)) {
      res.status(400).json({
        code: 'INVALID_BOARD_ID',
        message: 'Valid board ID is required.',
      });
      return;
    }
    const deleted = deleteBoardForUser(boardId, user.id);
    if (!deleted) {
      res.status(404).json({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found.',
      });
      return;
    }
    res.json({ ok: true, id: boardId });
  });

  app.delete('/api/boards', (_req, res) => {
    const user = getReqUser(res);
    const deletedCount = deleteAllBoardsForUser(user.id);
    res.json({ ok: true, deletedCount });
  });

  app.get('/api/boards/:id/messages', (req, res) => {
    const user = getReqUser(res);
    const boardId = req.params.id?.trim();
    if (!isValidResourceId(boardId)) {
      res.status(400).json({
        code: 'INVALID_BOARD_ID',
        message: 'Valid board ID is required.',
      });
      return;
    }
    const board = getBoardForUser(boardId, user.id);
    if (!board) {
      res.status(404).json({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found.',
      });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      board,
      messages: listMessagesForBoard(boardId, user.id),
    });
  });

  app.get('/api/assets', (req, res) => {
    const user = getReqUser(res);
    const typeParam =
      req.query.type === 'image' || req.query.type === 'video'
        ? req.query.type
        : undefined;
    const boardId =
      typeof req.query.boardId === 'string' && isValidResourceId(req.query.boardId)
        ? req.query.boardId.trim()
        : undefined;
    const savedOnly = req.query.saved === '1' || req.query.saved === 'true';
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      assets: listAssetsForUser(user.id, {
        type: typeParam,
        boardId,
        savedOnly,
        q,
      }),
    });
  });

  app.patch('/api/assets/:id', (req, res) => {
    const user = getReqUser(res);
    const assetId = req.params.id?.trim();
    if (!isValidResourceId(assetId)) {
      res.status(400).json({
        code: 'INVALID_ASSET_ID',
        message: 'Valid asset ID is required.',
      });
      return;
    }
    const isSaved =
      typeof req.body?.isSaved === 'boolean' ? req.body.isSaved : undefined;
    const result = toggleAssetSavedForUser(assetId, user.id, isSaved);
    if (!result.found) {
      res.status(404).json({
        code: 'ASSET_NOT_FOUND',
        message: 'Asset not found.',
      });
      return;
    }
    res.json({ ok: true, id: assetId, isSaved: result.isSaved });
  });

  app.delete('/api/assets/:id', (req, res) => {
    const user = getReqUser(res);
    const assetId = req.params.id?.trim();
    if (!isValidResourceId(assetId)) {
      res.status(400).json({
        code: 'INVALID_ASSET_ID',
        message: 'Valid asset ID is required.',
      });
      return;
    }
    const deleted = deleteAssetForUser(assetId, user.id);
    if (!deleted) {
      res.status(404).json({
        code: 'ASSET_NOT_FOUND',
        message: 'Asset not found.',
      });
      return;
    }
    res.json({ ok: true, id: assetId });
  });

  // 1. Health & fal Agent SDK connection status (never exposes FAL_KEY or session BYOK keys)
  app.get('/api/agent/health', async (req, res) => {
    const force = req.query.force === '1' || req.query.force === 'true';
    const sessionFalKey = getSessionFalKey(getSessionTokenFromRequest(req));
    const hasCustomFalKey = Boolean(sessionFalKey);
    const probe = await probeFalConnection({ force, overrideKey: sessionFalKey });
    const keySource: 'session' | 'server' | 'none' = hasCustomFalKey
      ? 'session'
      : isFalConfigured()
        ? 'server'
        : 'none';

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.json({
      provider: 'fal' as AgentProvider,
      engine:
        probe.executionMode === 'direct'
          ? FAL_DIRECT_ENGINE_LABEL
          : FAL_ENGINE_LABEL,
      configured: probe.configured,
      connectionStatus: probe.connectionStatus,
      executionMode: probe.executionMode,
      directFallbackActive: probe.directFallbackActive,
      statusLabel: probe.statusLabel,
      errorCategory: probe.errorCategory,
      authError: probe.authError,
      recoveryHint: probe.recoveryHint,
      httpStatus: probe.httpStatus,
      checkedAt: probe.checkedAt,
      sdk: FAL_SDK_NAME,
      sdkVersion: FAL_SDK_VERSION,
      hasCustomFalKey,
      keySource,
      pollinationsConfigured: isPollinationsConfigured(),
      capabilities: {
        reasoning: probe.executionMode === 'agent',
        clarifications: probe.executionMode === 'agent',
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

      const sessionFalKey = getSessionFalKey(getSessionTokenFromRequest(req));
      const client = getServerFalClient(sessionFalKey);
      const file = new File([buffer], safeName, { type: mimeType });
      const url = await client.storage.upload(file);

      res.json({
        url,
        mimeType,
        size: buffer.length,
        name: safeName,
        provider: 'fal' as AgentProvider,
      });
    } catch (error) {
      const sessionFalKey = getSessionFalKey(getSessionTokenFromRequest(req));
      const formatted = formatAgentError(error, sessionFalKey);
      syncAuthStatusFromError(formatted, Boolean(sessionFalKey));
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
    const user = getReqUser(res);
    const {
      prompt,
      mode = 'image',
      aspectRatio = '16:9',
      boardId,
      userMessageId,
      assistantMessageId,
      skillId,
      skillTitle,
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
    const normalizedRatio: AspectRatioOption = normalizeAspectRatio(aspectRatio);

    const validatedAttachmentsForDb: Array<{
      id: string;
      name: string;
      mimeType: string;
      size: number;
      url: string;
      artifactId?: string;
    }> = [];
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
        const rawName =
          att && typeof att.name === 'string' ? att.name.slice(0, 120) : 'reference.png';

        if (rawArtifactId && isRealFalArtifactId(rawArtifactId)) {
          validatedArtifactIds.push(rawArtifactId);
          if (isAllowedFalMediaUrl(rawUrl)) {
            validatedAttachmentsForDb.push({
              id: `att_${crypto.randomBytes(4).toString('hex')}`,
              name: rawName,
              mimeType: rawMime || 'image/png',
              size: 0,
              url: rawUrl,
              artifactId: rawArtifactId,
            });
          }
        } else if (isAllowedFalMediaUrl(rawUrl)) {
          validatedAttachmentsForDb.push({
            id: `att_${crypto.randomBytes(4).toString('hex')}`,
            name: rawName,
            mimeType: rawMime || 'image/png',
            size: 0,
            url: rawUrl,
          });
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

    if (
      boardId !== undefined &&
      boardId !== null &&
      boardId !== '' &&
      !isValidResourceId(boardId)
    ) {
      res.status(400).json({
        code: 'INVALID_BOARD_ID',
        message: 'Board identifier is invalid.',
      });
      return;
    }

    // Verify board ownership BEFORE calling fal if boardId was provided
    let resolvedBoard =
      typeof boardId === 'string' && boardId.trim().length > 0
        ? getBoardForUser(boardId.trim(), user.id)
        : null;

    if (typeof boardId === 'string' && boardId.trim().length > 0 && !resolvedBoard) {
      res.status(404).json({
        code: 'BOARD_NOT_FOUND',
        message: 'Board not found.',
      });
      return;
    }

    const sessionFalKey = getSessionFalKey(getSessionTokenFromRequest(req));
    const isSessionOverride = Boolean(sessionFalKey);

    if (!isFalConfigured(sessionFalKey)) {
      if (!isSessionOverride) {
        recordFalAuthStatus('NOT_CONFIGURED', null, null);
      }
      res.status(503).json({
        code: 'FAL_KEY_MISSING',
        message:
          'FAL_KEY is not configured on the server. Add a fal API key with the AGENT permission preset to your environment variables or enter your own key in Connection settings.',
      });
      return;
    }

    if (!resolvedBoard) {
      resolvedBoard = createBoardForUser({
        userId: user.id,
        title: generateConversationTitle(prompt),
        mode: normalizedMode,
        aspectRatio: normalizedRatio,
        skillTitle: typeof skillTitle === 'string' ? skillTitle.slice(0, 80) : null,
      });
    }

    const startedAt = Date.now();
    const persistedUserMsgId =
      typeof userMessageId === 'string' && isValidResourceId(userMessageId)
        ? userMessageId.trim()
        : `msg_${crypto.randomBytes(6).toString('hex')}`;
    const persistedAssistantMsgId =
      typeof assistantMessageId === 'string' && isValidResourceId(assistantMessageId)
        ? assistantMessageId.trim()
        : `msg_${crypto.randomBytes(6).toString('hex')}`;

    const mergedBoardRefs = [...(resolvedBoard.projectReferences ?? [])];
    const seenRefUrls = new Set(mergedBoardRefs.map((r) => r.url));
    for (const att of validatedAttachmentsForDb) {
      if (!seenRefUrls.has(att.url)) {
        seenRefUrls.add(att.url);
        mergedBoardRefs.unshift({
          id: att.id,
          name: att.name,
          mimeType: att.mimeType,
          size: att.size,
          url: att.url,
          artifactId: att.artifactId,
          source: att.artifactId ? 'generated' : 'upload',
          addedAt: startedAt,
        });
      }
    }

    updateBoardForUser(resolvedBoard.id, user.id, {
      lastMode: normalizedMode,
      aspectRatio: normalizedRatio,
      projectReferences: mergedBoardRefs,
      updatedAt: startedAt,
    });

    upsertMessageForBoard({
      id: persistedUserMsgId,
      boardId: resolvedBoard.id,
      userId: user.id,
      role: 'user',
      content: prompt.trim(),
      createdAt: startedAt,
      metadata: {
        mode: normalizedMode,
        aspectRatio: normalizedRatio,
        skillId: typeof skillId === 'string' ? skillId : undefined,
        attachments:
          validatedAttachmentsForDb.length > 0
            ? validatedAttachmentsForDb
            : undefined,
      },
    });

    upsertMessageForBoard({
      id: persistedAssistantMsgId,
      boardId: resolvedBoard.id,
      userId: user.id,
      role: 'assistant',
      content: '',
      createdAt: startedAt + 1,
      metadata: {
        mode: normalizedMode,
        aspectRatio: normalizedRatio,
        provider: 'fal',
        status: 'queued',
        phase: 'queued',
        sourcePrompt: prompt.trim(),
        skillId: typeof skillId === 'string' ? skillId : undefined,
        startedAt,
      },
    });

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

    let attemptedDirectMode = false;

    const tryPollinationsFallback = async (
      falFormatted: ReturnType<typeof formatAgentError>,
    ): Promise<boolean> => {
      const isExhaustedBalance =
        falFormatted.code === 'FAL_INSUFFICIENT_CREDITS' &&
        (falFormatted.status === 402 || falFormatted.status === 403);
      if (!isExhaustedBalance) return false;
      if (normalizedMode !== 'image') return false;
      if (!isPollinationsConfigured()) return false;

      const finalFallback = await runPollinationsFallbackGeneration({
        prompt: prompt.trim(),
        aspectRatio: normalizedRatio,
        userId: user.id,
        boardId: resolvedBoard!.id,
        falReason: `HTTP ${falFormatted.httpStatus ?? falFormatted.status}`,
        signal: abortController.signal,
        onSnapshot: (snapshot) => {
          const payload: AgentSnapshot = {
            ...snapshot,
            provider: 'pollinations',
            executionMode: 'pollinations',
          };
          if (payload.status === 'completed') {
            persistAgentSnapshot({
              boardId: resolvedBoard!.id,
              userId: user.id,
              assistantMsgId: persistedAssistantMsgId,
              prompt: prompt.trim(),
              mode: normalizedMode,
              aspectRatio: normalizedRatio,
              snapshot: payload,
              startedAt,
              skillId: typeof skillId === 'string' ? skillId : undefined,
            });
          }
          sendSseEvent(res, 'snapshot', payload);
        },
      });

      persistAgentSnapshot({
        boardId: resolvedBoard!.id,
        userId: user.id,
        assistantMsgId: persistedAssistantMsgId,
        prompt: prompt.trim(),
        mode: normalizedMode,
        aspectRatio: normalizedRatio,
        snapshot: finalFallback,
        startedAt,
        skillId: typeof skillId === 'string' ? skillId : undefined,
      });

      sendSseEvent(res, 'done', {
        ok: true,
        executionMode: 'pollinations',
        provider: 'pollinations',
        boardId: resolvedBoard!.id,
        userMessageId: persistedUserMsgId,
        assistantMessageId: persistedAssistantMsgId,
      });
      return true;
    };

    try {
      const client = getServerFalClient(sessionFalKey);
      const guidedPrompt = buildGuidedPrompt(
        prompt,
        normalizedMode,
        normalizedRatio,
      );
      const cachedProbe = isSessionOverride ? null : getCachedFalProbe();

      if (cachedProbe?.connectionStatus === 'INSUFFICIENT_PERMISSIONS') {
        attemptedDirectMode = true;
        const finalDirect = await runDirectFalGeneration({
          client,
          prompt,
          mode: normalizedMode,
          aspectRatio: normalizedRatio,
          imageUrls: validatedImageUrls,
          signal: abortController.signal,
          onSnapshot: (snapshot) => {
            const payload: AgentSnapshot = {
              ...snapshot,
              provider: 'fal',
              executionMode: 'direct',
            };
            if (payload.status === 'completed') {
              persistAgentSnapshot({
                boardId: resolvedBoard!.id,
                userId: user.id,
                assistantMsgId: persistedAssistantMsgId,
                prompt: prompt.trim(),
                mode: normalizedMode,
                aspectRatio: normalizedRatio,
                snapshot: payload,
                startedAt,
                skillId: typeof skillId === 'string' ? skillId : undefined,
              });
            }
            sendSseEvent(res, 'snapshot', payload);
          },
        });
        persistAgentSnapshot({
          boardId: resolvedBoard.id,
          userId: user.id,
          assistantMsgId: persistedAssistantMsgId,
          prompt: prompt.trim(),
          mode: normalizedMode,
          aspectRatio: normalizedRatio,
          snapshot: finalDirect,
          startedAt,
          skillId: typeof skillId === 'string' ? skillId : undefined,
        });
        sendSseEvent(res, 'done', {
          ok: true,
          executionMode: 'direct',
          boardId: resolvedBoard.id,
          userMessageId: persistedUserMsgId,
          assistantMessageId: persistedAssistantMsgId,
        });
        return;
      }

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

      const falConvIdToUse =
        typeof conversationId === 'string' && conversationId.trim().length > 0
          ? conversationId.trim()
          : resolvedBoard.falConversationId;

      const requestPayload: Parameters<typeof client.agent.stream>[0] = {
        input: inputPayload,
        ...(falConvIdToUse ? { conversation: falConvIdToUse } : {}),
        ...(Object.keys(falOptions).length > 0 ? { fal: falOptions } : {}),
      };

      let lastSnapshot: ReturnType<typeof serializeAgentResponseView> | null = null;
      let agentAccepted = false;

      try {
        const stream = client.agent.stream(requestPayload, {
          signal: abortController.signal,
          onAccepted: (accepted) => {
            agentAccepted = true;
            if (!isSessionOverride) {
              recordFalAuthStatus('CONNECTED', null, 200);
            }
            const serialized = serializeAgentResponseView(accepted);
            lastSnapshot = serialized;
            sendSseEvent(res, 'snapshot', {
              ...serialized,
              provider: 'fal' as AgentProvider,
              executionMode: 'agent',
            });
          },
        });

        for await (const snapshot of stream) {
          agentAccepted = true;
          if (!isSessionOverride) {
            recordFalAuthStatus('CONNECTED', null, 200);
          }
          const serialized = serializeAgentResponseView(snapshot);
          lastSnapshot = serialized;
          sendSseEvent(res, 'snapshot', {
            ...serialized,
            provider: 'fal' as AgentProvider,
            executionMode: 'agent',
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
            lastSnapshot = finalSerialized;
            sendSseEvent(res, 'snapshot', {
              ...finalSerialized,
              provider: 'fal' as AgentProvider,
              executionMode: 'agent',
            });
          } catch {
            // Stream already delivered best-available snapshot
          }
        }

        if (lastSnapshot) {
          if (lastSnapshot.status === 'failed' && lastSnapshot.error) {
            logFalServerError({
              route: '/api/agent/stream',
              executionMode: 'agent',
              formatted: {
                code: lastSnapshot.error.code || 'AGENT_EXECUTION_ERROR',
                message:
                  lastSnapshot.error.message ||
                  'fal Agent returned a failed snapshot.',
                status: 500,
                httpStatus: lastSnapshot.error.httpStatus ?? null,
                connectionStatus: 'UNKNOWN_ERROR',
              },
            });
          }
          persistAgentSnapshot({
            boardId: resolvedBoard.id,
            userId: user.id,
            assistantMsgId: persistedAssistantMsgId,
            prompt: prompt.trim(),
            mode: normalizedMode,
            aspectRatio: normalizedRatio,
            snapshot: {
              ...lastSnapshot,
              provider: 'fal',
              executionMode: 'agent',
            },
            startedAt,
            skillId: typeof skillId === 'string' ? skillId : undefined,
          });
        }

        sendSseEvent(res, 'done', {
          ok: true,
          executionMode: 'agent',
          boardId: resolvedBoard.id,
          userMessageId: persistedUserMsgId,
          assistantMessageId: persistedAssistantMsgId,
        });
      } catch (agentError) {
        if (abortController.signal.aborted) {
          return;
        }
        const formatted = formatAgentError(agentError, sessionFalKey);
        logFalServerError({
          route: '/api/agent/stream',
          executionMode: 'agent',
          formatted,
          error: agentError,
        });
        syncAuthStatusFromError(formatted, isSessionOverride);

        if (!agentAccepted && (await tryPollinationsFallback(formatted))) {
          return;
        }

        if (
          !agentAccepted &&
          formatted.connectionStatus === 'INSUFFICIENT_PERMISSIONS'
        ) {
          attemptedDirectMode = true;
          const finalDirect = await runDirectFalGeneration({
            client,
            prompt,
            mode: normalizedMode,
            aspectRatio: normalizedRatio,
            imageUrls: validatedImageUrls,
            signal: abortController.signal,
            onSnapshot: (snapshot) => {
              const payload: AgentSnapshot = {
                ...snapshot,
                provider: 'fal',
                executionMode: 'direct',
              };
              if (payload.status === 'completed') {
                persistAgentSnapshot({
                  boardId: resolvedBoard!.id,
                  userId: user.id,
                  assistantMsgId: persistedAssistantMsgId,
                  prompt: prompt.trim(),
                  mode: normalizedMode,
                  aspectRatio: normalizedRatio,
                  snapshot: payload,
                  startedAt,
                  skillId: typeof skillId === 'string' ? skillId : undefined,
                });
              }
              sendSseEvent(res, 'snapshot', payload);
            },
          });
          persistAgentSnapshot({
            boardId: resolvedBoard.id,
            userId: user.id,
            assistantMsgId: persistedAssistantMsgId,
            prompt: prompt.trim(),
            mode: normalizedMode,
            aspectRatio: normalizedRatio,
            snapshot: finalDirect,
            startedAt,
            skillId: typeof skillId === 'string' ? skillId : undefined,
          });
          sendSseEvent(res, 'done', {
            ok: true,
            executionMode: 'direct',
            boardId: resolvedBoard.id,
            userMessageId: persistedUserMsgId,
            assistantMessageId: persistedAssistantMsgId,
          });
          return;
        }

        throw agentError;
      }
    } catch (error) {
      if (!abortController.signal.aborted) {
        if (error instanceof PollinationsFallbackError) {
          logFalServerError({
            route: '/api/agent/stream',
            executionMode: 'pollinations',
            formatted: {
              code: error.code,
              message: error.message,
              status: error.status,
              httpStatus: error.status,
              connectionStatus: 'UNKNOWN_ERROR',
            },
          });
          upsertMessageForBoard({
            id: persistedAssistantMsgId,
            boardId: resolvedBoard.id,
            userId: user.id,
            role: 'assistant',
            content: '',
            createdAt: startedAt + 1,
            metadata: {
              mode: normalizedMode,
              aspectRatio: normalizedRatio,
              provider: 'pollinations',
              status: 'failed',
              phase: 'finished',
              error: {
                code: error.code,
                message: error.message,
                httpStatus: error.status,
              },
              sourcePrompt: prompt.trim(),
              startedAt,
              completedAt: Date.now(),
            },
          });
          sendSseEvent(res, 'error', {
            code: error.code,
            message: error.message,
            httpStatus: error.status,
            executionMode: 'pollinations',
          });
          return;
        }

        const formatted = formatAgentError(error, sessionFalKey);
        const executionMode = attemptedDirectMode ? 'direct' : 'agent';
        const httpStatus = formatted.httpStatus ?? formatted.status;

        if (
          !(
            attemptedDirectMode &&
            formatted.status === 403 &&
            formatted.code === 'FAL_INSUFFICIENT_PERMISSIONS'
          )
        ) {
          syncAuthStatusFromError(formatted, isSessionOverride);
        }

        logFalServerError({
          route: '/api/agent/stream',
          executionMode,
          formatted,
          error,
        });

        // If Direct Mode also hit exhausted balance on an image prompt, try Pollinations fallback.
        if (attemptedDirectMode) {
          try {
            if (await tryPollinationsFallback(formatted)) {
              return;
            }
          } catch (fallbackErr) {
            const fbCode =
              fallbackErr instanceof PollinationsFallbackError
                ? fallbackErr.code
                : 'POLLINATIONS_ERROR';
            const fbStatus =
              fallbackErr instanceof PollinationsFallbackError
                ? fallbackErr.status
                : 502;
            const fbMessage =
              fallbackErr instanceof Error
                ? fallbackErr.message
                : 'Pollinations free fallback failed.';
            upsertMessageForBoard({
              id: persistedAssistantMsgId,
              boardId: resolvedBoard.id,
              userId: user.id,
              role: 'assistant',
              content: '',
              createdAt: startedAt + 1,
              metadata: {
                mode: normalizedMode,
                aspectRatio: normalizedRatio,
                provider: 'pollinations',
                status: 'failed',
                phase: 'finished',
                error: {
                  code: fbCode,
                  message: fbMessage,
                  httpStatus: fbStatus,
                },
                sourcePrompt: prompt.trim(),
                startedAt,
                completedAt: Date.now(),
              },
            });
            sendSseEvent(res, 'error', {
              code: fbCode,
              message: fbMessage,
              httpStatus: fbStatus,
              executionMode: 'pollinations',
            });
            return;
          }
        }

        const userFacingMessage =
          formatted.code === 'FAL_INSUFFICIENT_CREDITS' &&
          normalizedMode === 'video' &&
          isPollinationsConfigured()
            ? `${formatted.message} Note: the free Pollinations FLUX fallback supports image generation only — video requires active fal.ai credits or your own funded fal.ai key in Connection settings.`
            : formatted.message;

        upsertMessageForBoard({
          id: persistedAssistantMsgId,
          boardId: resolvedBoard.id,
          userId: user.id,
          role: 'assistant',
          content: '',
          createdAt: startedAt + 1,
          metadata: {
            mode: normalizedMode,
            aspectRatio: normalizedRatio,
            provider: 'fal',
            status: 'failed',
            phase: 'finished',
            error: {
              code: formatted.code,
              message: userFacingMessage,
              httpStatus,
            },
            sourcePrompt: prompt.trim(),
            startedAt,
            completedAt: Date.now(),
          },
        });

        sendSseEvent(res, 'error', {
          code: formatted.code,
          message: userFacingMessage,
          httpStatus,
          executionMode,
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
    const user = getReqUser(res);
    const {
      planId,
      conversationId,
      expectedRevision = 1,
      boardId,
      assistantMessageId,
      prompt,
      mode = 'image',
      aspectRatio = '16:9',
    } = req.body ?? {};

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

    const validBoard =
      typeof boardId === 'string' && isValidResourceId(boardId)
        ? getBoardForUser(boardId.trim(), user.id)
        : null;
    if (typeof boardId === 'string' && boardId.trim() && !validBoard) {
      res.status(404).json({ code: 'BOARD_NOT_FOUND', message: 'Board not found.' });
      return;
    }

    const sessionFalKey = getSessionFalKey(getSessionTokenFromRequest(req));
    const isSessionOverride = Boolean(sessionFalKey);
    if (!isFalConfigured(sessionFalKey)) {
      if (!isSessionOverride) recordFalAuthStatus('NOT_CONFIGURED', null, null);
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

    const startedAt = Date.now();
    try {
      const client = getServerFalClient(sessionFalKey);
      const started = await client.agent.plans.run(
        planId.trim(),
        {
          conversation: conversationId.trim(),
          expected_revision: revNum,
        },
        { signal: abortController.signal },
      );

      if (!isSessionOverride) recordFalAuthStatus('CONNECTED', null, 200);
      let lastSnapshot = serializeAgentResponseView(started);
      sendSseEvent(res, 'snapshot', {
        ...lastSnapshot,
        provider: 'fal' as AgentProvider,
        executionMode: 'agent',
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
            executionMode: 'agent',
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
          lastSnapshot = serializeAgentResponseView(authoritative);
          sendSseEvent(res, 'snapshot', {
            ...lastSnapshot,
            provider: 'fal' as AgentProvider,
            executionMode: 'agent',
          });
        } catch {
          // Best-available snapshot already emitted
        }
      }

      if (validBoard && typeof assistantMessageId === 'string' && isValidResourceId(assistantMessageId)) {
        persistAgentSnapshot({
          boardId: validBoard.id,
          userId: user.id,
          assistantMsgId: assistantMessageId.trim(),
          prompt: typeof prompt === 'string' && prompt.trim() ? prompt.trim() : validBoard.title,
          mode: normalizeGenerationMode(mode),
          aspectRatio: normalizeAspectRatio(aspectRatio),
          snapshot: { ...lastSnapshot, provider: 'fal', executionMode: 'agent' },
          startedAt,
        });
      }

      sendSseEvent(res, 'done', { ok: true, executionMode: 'agent' });
    } catch (error) {
      if (!abortController.signal.aborted) {
        const formatted = formatAgentError(error, sessionFalKey);
        const httpStatus = formatted.httpStatus ?? formatted.status;
        logFalServerError({
          route: '/api/agent/plan/run',
          executionMode: 'agent',
          formatted,
          error,
        });
        syncAuthStatusFromError(formatted, isSessionOverride);
        sendSseEvent(res, 'error', {
          code: formatted.code,
          message: formatted.message,
          httpStatus,
          executionMode: 'agent',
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
    const user = getReqUser(res);
    const {
      responseId,
      inputRequestId,
      answer,
      boardId,
      assistantMessageId,
      prompt,
      mode = 'image',
      aspectRatio = '16:9',
    } = req.body ?? {};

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

    const validBoard =
      typeof boardId === 'string' && isValidResourceId(boardId)
        ? getBoardForUser(boardId.trim(), user.id)
        : null;
    if (typeof boardId === 'string' && boardId.trim() && !validBoard) {
      res.status(404).json({ code: 'BOARD_NOT_FOUND', message: 'Board not found.' });
      return;
    }

    const sessionFalKey = getSessionFalKey(getSessionTokenFromRequest(req));
    const isSessionOverride = Boolean(sessionFalKey);
    if (!isFalConfigured(sessionFalKey)) {
      if (!isSessionOverride) recordFalAuthStatus('NOT_CONFIGURED', null, null);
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

    const startedAt = Date.now();
    try {
      const client = getServerFalClient(sessionFalKey);
      const answered = await client.agent.responses.answer(
        responseId.trim(),
        {
          input_request_id: inputRequestId.trim(),
          answer: answer as AgentAnswerPayload,
        },
        { signal: abortController.signal },
      );

      if (!isSessionOverride) recordFalAuthStatus('CONNECTED', null, 200);
      let lastAnswered = serializeAgentResponseView(answered);
      sendSseEvent(res, 'snapshot', {
        ...lastAnswered,
        provider: 'fal' as AgentProvider,
        executionMode: 'agent',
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
            executionMode: 'agent',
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
            lastAnswered = serializeAgentResponseView(authoritative);
            sendSseEvent(res, 'snapshot', {
              ...lastAnswered,
              provider: 'fal' as AgentProvider,
              executionMode: 'agent',
            });
          } catch {
            // Stream already delivered best-available snapshot
          }
        }
      }

      if (validBoard && typeof assistantMessageId === 'string' && isValidResourceId(assistantMessageId)) {
        persistAgentSnapshot({
          boardId: validBoard.id,
          userId: user.id,
          assistantMsgId: assistantMessageId.trim(),
          prompt: typeof prompt === 'string' && prompt.trim() ? prompt.trim() : validBoard.title,
          mode: normalizeGenerationMode(mode),
          aspectRatio: normalizeAspectRatio(aspectRatio),
          snapshot: { ...lastAnswered, provider: 'fal', executionMode: 'agent' },
          startedAt,
        });
      }

      sendSseEvent(res, 'done', { ok: true, executionMode: 'agent' });
    } catch (error) {
      if (!abortController.signal.aborted) {
        const formatted = formatAgentError(error, sessionFalKey);
        const httpStatus = formatted.httpStatus ?? formatted.status;
        logFalServerError({
          route: '/api/agent/answer',
          executionMode: 'agent',
          formatted,
          error,
        });
        syncAuthStatusFromError(formatted, isSessionOverride);
        sendSseEvent(res, 'error', {
          code: formatted.code,
          message: formatted.message,
          httpStatus,
          executionMode: 'agent',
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
    const sessionFalKey = getSessionFalKey(getSessionTokenFromRequest(req));
    try {
      const { responseId } = req.body ?? {};
      if (!isValidResourceId(responseId)) {
        res.status(400).json({
          code: 'INVALID_RESPONSE_ID',
          message: 'A valid response ID is required to cancel.',
        });
        return;
      }

      const client = getServerFalClient(sessionFalKey);
      const cancelled = await client.agent.responses.cancel(responseId.trim());
      if (!sessionFalKey) recordFalAuthStatus('CONNECTED', null, 200);
      res.json({
        ...serializeAgentResponseView(cancelled),
        provider: 'fal' as AgentProvider,
      });
    } catch (error) {
      const formatted = formatAgentError(error, sessionFalKey);
      syncAuthStatusFromError(formatted, Boolean(sessionFalKey));
      res.status(formatted.status).json({
        code: formatted.code,
        message: formatted.message,
      });
    }
  });

  // 6. Retrieve an existing response via client.agent.responses.retrieve()
  app.get('/api/agent/responses/:id', async (req, res) => {
    const sessionFalKey = getSessionFalKey(getSessionTokenFromRequest(req));
    try {
      const responseId = req.params.id?.trim();
      if (!isValidResourceId(responseId)) {
        res.status(400).json({
          code: 'INVALID_RESPONSE_ID',
          message: 'Valid response ID is required.',
        });
        return;
      }
      const client = getServerFalClient(sessionFalKey);
      const snapshot = await client.agent.responses.retrieve(responseId);
      if (!sessionFalKey) recordFalAuthStatus('CONNECTED', null, 200);
      res.json({
        ...serializeAgentResponseView(snapshot),
        provider: 'fal' as AgentProvider,
      });
    } catch (error) {
      const formatted = formatAgentError(error, sessionFalKey);
      syncAuthStatusFromError(formatted, Boolean(sessionFalKey));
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

    const sessionFalKey = getSessionFalKey(getSessionTokenFromRequest(req));
    if (!isFalConfigured(sessionFalKey)) {
      if (!sessionFalKey) recordFalAuthStatus('NOT_CONFIGURED', null, null);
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
      const client = getServerFalClient(sessionFalKey);
      const stream = client.agent.responses.stream(responseId, {
        signal: abortController.signal,
      });
      for await (const snapshot of stream) {
        if (!sessionFalKey) recordFalAuthStatus('CONNECTED', null, 200);
        sendSseEvent(res, 'snapshot', {
          ...serializeAgentResponseView(snapshot),
          provider: 'fal' as AgentProvider,
          executionMode: 'agent',
        });
      }
      sendSseEvent(res, 'done', { ok: true, executionMode: 'agent' });
    } catch (error) {
      if (!abortController.signal.aborted) {
        const formatted = formatAgentError(error, sessionFalKey);
        const httpStatus = formatted.httpStatus ?? formatted.status;
        logFalServerError({
          route: '/api/agent/responses/:id/stream',
          executionMode: 'agent',
          formatted,
          error,
        });
        syncAuthStatusFromError(formatted, Boolean(sessionFalKey));
        sendSseEvent(res, 'error', {
          code: formatted.code,
          message: formatted.message,
          httpStatus,
          executionMode: 'agent',
        });
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // 6c. Serve user-scoped SQLite local media generated via Pollinations free fallback
  app.get('/api/media/local/:id', (req, res) => {
    const user = getReqUser(res);
    const id = req.params.id?.trim();
    if (!id || !/^lm_[A-Za-z0-9_-]{8,64}$/.test(id)) {
      res.status(400).json({
        code: 'INVALID_MEDIA_ID',
        message: 'Valid media identifier is required.',
      });
      return;
    }

    const row = getLocalMediaForUser(id, user.id);
    if (!row) {
      res.status(404).json({
        code: 'MEDIA_NOT_FOUND',
        message: 'Media asset not found.',
      });
      return;
    }

    const safeMime =
      row.mimeType === 'image/jpeg' ||
      row.mimeType === 'image/webp' ||
      row.mimeType === 'image/gif'
        ? row.mimeType
        : 'image/png';
    const ext =
      safeMime === 'image/jpeg'
        ? 'jpg'
        : safeMime === 'image/webp'
          ? 'webp'
          : safeMime === 'image/gif'
            ? 'gif'
            : 'png';

    res.setHeader('Content-Type', safeMime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=86400');

    const wantsDownload =
      req.query.download === '1' || req.query.download === 'true';
    if (wantsDownload) {
      const requestedName =
        typeof req.query.filename === 'string' ? req.query.filename : undefined;
      const filename = sanitizeDownloadFilename(requestedName, ext);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filename}"`,
      );
    }

    res.status(200).send(row.data);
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
