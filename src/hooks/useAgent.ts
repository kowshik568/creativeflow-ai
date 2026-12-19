import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AgentAnswerPayload,
  AgentHealthStatus,
  AgentSnapshot,
  AspectRatioOption,
  FalConnectionStatus,
  GenerationMode,
} from '../types/agent';
import type { MessageAttachment } from '../types/conversation';
import { createSseParser, type SseFrame } from '../lib/sse';

export interface StreamDoneMeta {
  boardId?: string;
  userMessageId?: string;
  assistantMessageId?: string;
}

interface StreamCallbacks {
  onSnapshot: (snapshot: AgentSnapshot) => void;
  onError: (err: {
    code: string;
    message: string;
    httpStatus?: number | null;
  }) => void;
  onDone: (meta?: StreamDoneMeta) => void;
}

function getClientStatusMeta(status: FalConnectionStatus): {
  statusLabel: string;
  recoveryHint: string | null;
} {
  switch (status) {
    case 'CONNECTED':
      return { statusLabel: 'Connected', recoveryHint: null };
    case 'CONNECTING':
      return { statusLabel: 'Connecting…', recoveryHint: null };
    case 'NOT_CONFIGURED':
      return {
        statusLabel: 'Not configured',
        recoveryHint:
          'Add a server-side FAL_KEY created with the AGENT permission preset in your hosting Secrets panel, then restart the server.',
      };
    case 'INVALID_KEY':
      return {
        statusLabel: 'Invalid API key',
        recoveryHint:
          'Verify FAL_KEY in your hosting Secrets panel (format key_id:key_secret) or generate a new key with the AGENT permission preset.',
      };
    case 'INSUFFICIENT_PERMISSIONS':
      return {
        statusLabel: 'Insufficient permissions',
        recoveryHint:
          'Create a new fal API key with the AGENT permission preset (fal.ai/dashboard/keys), replace FAL_KEY in your Secrets panel, and restart.',
      };
    case 'SERVICE_UNAVAILABLE':
      return {
        statusLabel: 'Service unavailable',
        recoveryHint:
          'The CREATIVEFLOW server or fal Agent API is temporarily unreachable or rate-limited. Wait a moment and click Retry connection.',
      };
    default:
      return {
        statusLabel: 'Connection error',
        recoveryHint:
          'Check server logs and click Retry connection to test fal Agent SDK authentication again.',
      };
  }
}

async function consumeSseStream(
  response: Response,
  callbacks: StreamCallbacks,
  onUnauthorized?: () => void,
): Promise<void> {
  if (!response.ok) {
    if (response.status === 401) {
      onUnauthorized?.();
    }
    let code = 'AGENT_HTTP_ERROR';
    let message = `Request failed (${response.status}).`;
    try {
      const payload = await response.json();
      if (payload?.code) code = String(payload.code);
      if (payload?.message) message = String(payload.message);
    } catch {
      // Non-JSON error body
    }
    callbacks.onError({ code, message, httpStatus: response.status });
    return;
  }

  if (!response.body) {
    callbacks.onError({
      code: 'EMPTY_STREAM',
      message: 'The server closed the stream without sending a response.',
      httpStatus: null,
    });
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser();
  let receivedValidSnapshot = false;
  let receivedError = false;
  let receivedDone = false;

  const handleFrames = (frames: SseFrame[]) => {
    for (const frame of frames) {
      if (!frame.data.trim()) continue;
      try {
        const parsed = JSON.parse(frame.data);
        if (frame.event === 'snapshot') {
          receivedValidSnapshot = true;
          callbacks.onSnapshot(parsed as AgentSnapshot);
        } else if (frame.event === 'error') {
          receivedError = true;
          callbacks.onError({
            code: String(parsed?.code ?? 'AGENT_ERROR'),
            message: String(parsed?.message ?? 'An unexpected error occurred.'),
            httpStatus:
              typeof parsed?.httpStatus === 'number' ? parsed.httpStatus : null,
          });
        } else if (frame.event === 'done') {
          receivedDone = true;
          callbacks.onDone(parsed as StreamDoneMeta);
        }
      } catch (parseErr) {
        console.warn('[CREATIVEFLOW] Malformed SSE event payload:', frame.event, parseErr);
        if (frame.event === 'error' || (!receivedValidSnapshot && frame.event === 'snapshot')) {
          receivedError = true;
          callbacks.onError({
            code: 'STREAM_PARSE_ERROR',
            message: 'Received an unreadable response payload from the creative agent.',
            httpStatus: null,
          });
        }
      }
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    const text = decoder.decode(value, { stream: true });
    handleFrames(parser.feed(text));
  }

  // Flush remaining UTF-8 bytes and any trailing buffered SSE frame at EOF
  const remaining = decoder.decode();
  if (remaining) {
    handleFrames(parser.feed(remaining));
  }
  handleFrames(parser.flush());

  if (!receivedDone && !receivedError) {
    callbacks.onError({
      code: 'STREAM_INTERRUPTED',
      message: 'The generation stream ended before completing. Please retry.',
      httpStatus: null,
    });
  }
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export function useAgent(options?: {
  enabled?: boolean;
  onUnauthorized?: () => void;
}) {
  const enabled = options?.enabled ?? true;
  const onUnauthorized = options?.onUnauthorized;
  const [health, setHealth] = useState<AgentHealthStatus | null>(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(enabled);
  const [isStreaming, setIsStreaming] = useState(false);
  const [activeResponseId, setActiveResponseId] = useState<string | null>(null);
  const activeResponseIdRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);

  const setTrackedResponseId = useCallback((id: string | null) => {
    activeResponseIdRef.current = id;
    setActiveResponseId(id);
  }, []);

  const refreshHealth = useCallback(
    async (force = false) => {
      if (!enabled) {
        setIsCheckingHealth(false);
        return;
      }
      setIsCheckingHealth(true);
      try {
        const res = await fetch(
          force ? '/api/agent/health?force=1' : '/api/agent/health',
          { cache: 'no-store', credentials: 'same-origin' },
        );
        if (res.status === 401) {
          onUnauthorized?.();
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as AgentHealthStatus;
          setHealth(data);
          return;
        }

        const meta = getClientStatusMeta('SERVICE_UNAVAILABLE');
        setHealth((prev) => ({
          provider: 'fal',
          engine: prev?.engine ?? 'Official fal Agent',
          configured: prev?.configured ?? false,
          connectionStatus: 'SERVICE_UNAVAILABLE',
          executionMode: prev?.executionMode ?? 'unavailable',
          directFallbackActive: prev?.directFallbackActive ?? false,
          statusLabel: meta.statusLabel,
          errorCategory: 'SERVICE_UNAVAILABLE',
          authError: `Health check failed with HTTP ${res.status}.`,
          recoveryHint: meta.recoveryHint,
          httpStatus: res.status,
          checkedAt: Date.now(),
          sdk: prev?.sdk ?? '@fal-ai/client',
          sdkVersion: prev?.sdkVersion ?? '1.11.0-alpha.4',
          capabilities: prev?.capabilities ?? {
            reasoning: true,
            clarifications: true,
            referenceAnalysis: true,
            imageGeneration: true,
            videoGeneration: true,
          },
        }));
      } catch {
        const meta = getClientStatusMeta('SERVICE_UNAVAILABLE');
        setHealth((prev) => ({
          provider: 'fal',
          engine: prev?.engine ?? 'Official fal Agent',
          configured: prev?.configured ?? false,
          connectionStatus: 'SERVICE_UNAVAILABLE',
          executionMode: prev?.executionMode ?? 'unavailable',
          directFallbackActive: prev?.directFallbackActive ?? false,
          statusLabel: meta.statusLabel,
          errorCategory: 'SERVICE_UNAVAILABLE',
          authError:
            'Unable to reach the CREATIVEFLOW server. Check that the server is running and retry.',
          recoveryHint: meta.recoveryHint,
          httpStatus: null,
          checkedAt: Date.now(),
          sdk: prev?.sdk ?? '@fal-ai/client',
          sdkVersion: prev?.sdkVersion ?? '1.11.0-alpha.4',
          capabilities: prev?.capabilities ?? {
            reasoning: true,
            clarifications: true,
            referenceAnalysis: true,
            imageGeneration: true,
            videoGeneration: true,
          },
        }));
      } finally {
        setIsCheckingHealth(false);
      }
    },
    [enabled, onUnauthorized],
  );

  useEffect(() => {
    if (!enabled) {
      setHealth(null);
      setIsCheckingHealth(false);
      return;
    }
    void refreshHealth();
  }, [enabled, refreshHealth]);

  const syncAuthError = useCallback((err: { code: string; message: string }) => {
    let nextStatus: FalConnectionStatus | null = null;
    let httpStatus: number | null = null;

    if (err.code === 'FAL_KEY_MISSING') {
      nextStatus = 'NOT_CONFIGURED';
    } else if (err.code === 'FAL_INVALID_KEY') {
      nextStatus = 'INVALID_KEY';
      httpStatus = 401;
    } else if (
      err.code === 'FAL_INSUFFICIENT_PERMISSIONS' ||
      err.code === 'FAL_AUTH_ERROR'
    ) {
      nextStatus = 'INSUFFICIENT_PERMISSIONS';
      httpStatus = 403;
    } else if (
      err.code === 'FAL_RATE_LIMITED' ||
      err.code === 'FAL_SERVICE_UNAVAILABLE'
    ) {
      nextStatus = 'SERVICE_UNAVAILABLE';
      httpStatus = err.code === 'FAL_RATE_LIMITED' ? 429 : 503;
    }

    if (!nextStatus) return;

    const meta = getClientStatusMeta(nextStatus);
    const nextExecutionMode =
      nextStatus === 'INSUFFICIENT_PERMISSIONS' ? 'direct' : 'unavailable';
    setHealth((prev) =>
      prev
        ? {
            ...prev,
            configured: nextStatus !== 'NOT_CONFIGURED',
            connectionStatus: nextStatus,
            executionMode: nextExecutionMode,
            directFallbackActive: nextExecutionMode === 'direct',
            engine:
              nextExecutionMode === 'direct'
                ? 'Official fal Direct API'
                : prev.engine,
            statusLabel: meta.statusLabel,
            errorCategory: nextStatus,
            authError: nextStatus === 'NOT_CONFIGURED' ? null : err.message,
            recoveryHint: meta.recoveryHint,
            httpStatus,
            checkedAt: Date.now(),
          }
        : prev,
    );
  }, []);

  const markConnected = useCallback((mode: 'agent' | 'direct' = 'agent') => {
    setHealth((prev) => {
      if (!prev) return prev;
      if (mode === 'direct') {
        if (prev.executionMode === 'direct' && prev.directFallbackActive) {
          return prev;
        }
        return {
          ...prev,
          configured: true,
          engine: 'Official fal Direct API',
          connectionStatus: 'INSUFFICIENT_PERMISSIONS',
          executionMode: 'direct',
          directFallbackActive: true,
          statusLabel: 'Connected · Direct Mode',
          httpStatus: 403,
          checkedAt: Date.now(),
        };
      }
      if (prev.connectionStatus === 'CONNECTED' && prev.executionMode === 'agent') {
        return prev;
      }
      return {
        ...prev,
        configured: true,
        engine: 'Official fal Agent',
        connectionStatus: 'CONNECTED',
        executionMode: 'agent',
        directFallbackActive: false,
        statusLabel: 'Connected',
        errorCategory: null,
        authError: null,
        recoveryHint: null,
        httpStatus: 200,
        checkedAt: Date.now(),
      };
    });
  }, []);

  const runStream = useCallback(
    async (
      params: {
        prompt: string;
        mode: GenerationMode;
        aspectRatio?: AspectRatioOption;
        boardId?: string;
        userMessageId?: string;
        assistantMessageId?: string;
        skillId?: string;
        skillTitle?: string;
        remoteConversationId?: string;
        attachments?: MessageAttachment[];
        askClarifications?: boolean;
        reviewBeforeGenerating?: boolean;
      },
      callbacks: StreamCallbacks,
    ) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);
      setTrackedResponseId(null);

      const wrappedCallbacks: StreamCallbacks = {
        onSnapshot: (snapshot) => {
          if (snapshot.executionMode !== 'pollinations') {
            markConnected(snapshot.executionMode === 'direct' ? 'direct' : 'agent');
          }
          if (snapshot.id) {
            setTrackedResponseId(snapshot.id);
          }
          callbacks.onSnapshot(snapshot);
        },
        onError: (err) => {
          syncAuthError(err);
          callbacks.onError(err);
        },
        onDone: (meta) => {
          callbacks.onDone(meta);
        },
      };

      try {
        const response = await fetch('/api/agent/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            prompt: params.prompt,
            mode: params.mode,
            aspectRatio: params.aspectRatio ?? '16:9',
            boardId: params.boardId,
            userMessageId: params.userMessageId,
            assistantMessageId: params.assistantMessageId,
            skillId: params.skillId,
            skillTitle: params.skillTitle,
            conversationId: params.remoteConversationId,
            attachments: params.attachments?.map((att) => ({
              url: att.url,
              mimeType: att.mimeType,
              name: att.name,
              artifactId: att.artifactId,
            })),
            askClarifications: params.askClarifications ?? true,
            reviewBeforeGenerating: Boolean(params.reviewBeforeGenerating),
          }),
          signal: controller.signal,
        });

        await consumeSseStream(response, wrappedCallbacks, onUnauthorized);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          callbacks.onDone();
        } else {
          callbacks.onError({
            code: 'NETWORK_ERROR',
            message:
              err instanceof Error
                ? err.message
                : 'Network error while communicating with CREATIVEFLOW server.',
          });
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        inFlightRef.current = false;
        setIsStreaming(false);
        setTrackedResponseId(null);
      }
    },
    [markConnected, onUnauthorized, setTrackedResponseId, syncAuthError],
  );

  const submitAnswer = useCallback(
    async (
      params: {
        responseId: string;
        inputRequestId: string;
        answer: AgentAnswerPayload;
        boardId?: string;
        assistantMessageId?: string;
        prompt?: string;
        mode?: GenerationMode;
        aspectRatio?: AspectRatioOption;
      },
      callbacks: StreamCallbacks,
    ) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);
      setTrackedResponseId(params.responseId);

      try {
        const response = await fetch('/api/agent/answer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(params),
          signal: controller.signal,
        });

        await consumeSseStream(
          response,
          {
            onSnapshot: (snapshot) => {
              if (snapshot.executionMode !== 'pollinations') {
                markConnected(snapshot.executionMode === 'direct' ? 'direct' : 'agent');
              }
              if (snapshot.id) {
                setTrackedResponseId(snapshot.id);
              }
              callbacks.onSnapshot(snapshot);
            },
            onError: (err) => {
              syncAuthError(err);
              callbacks.onError(err);
            },
            onDone: (meta) => {
              callbacks.onDone(meta);
            },
          },
          onUnauthorized,
        );
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          callbacks.onError({
            code: 'ANSWER_FAILED',
            message:
              err instanceof Error
                ? err.message
                : 'Failed to submit response to fal Agent.',
          });
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        inFlightRef.current = false;
        setIsStreaming(false);
        setTrackedResponseId(null);
      }
    },
    [markConnected, onUnauthorized, setTrackedResponseId, syncAuthError],
  );

  const cancelActiveRun = useCallback(async () => {
    const idToCancel = activeResponseIdRef.current;
    abortRef.current?.abort();
    abortRef.current = null;
    inFlightRef.current = false;
    setIsStreaming(false);
    setTrackedResponseId(null);

    if (idToCancel) {
      try {
        await fetch('/api/agent/cancel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ responseId: idToCancel }),
        });
      } catch {
        // Best-effort server-side cancellation
      }
    }
  }, [setTrackedResponseId]);

  const recoverResponse = useCallback(
    async (responseId: string): Promise<AgentSnapshot | null> => {
      try {
        const res = await fetch(
          `/api/agent/responses/${encodeURIComponent(responseId)}`,
          { credentials: 'same-origin' },
        );
        if (res.status === 401) {
          onUnauthorized?.();
          return null;
        }
        if (!res.ok) return null;
        return (await res.json()) as AgentSnapshot;
      } catch {
        return null;
      }
    },
    [onUnauthorized],
  );

  const resumeStream = useCallback(
    async (responseId: string, callbacks: StreamCallbacks) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);
      setTrackedResponseId(responseId);

      try {
        const response = await fetch(
          `/api/agent/responses/${encodeURIComponent(responseId)}/stream`,
          { signal: controller.signal, credentials: 'same-origin' },
        );
        await consumeSseStream(
          response,
          {
            onSnapshot: (snapshot) => {
              markConnected();
              if (snapshot.id) {
                setTrackedResponseId(snapshot.id);
              }
              callbacks.onSnapshot(snapshot);
            },
            onError: (err) => {
              syncAuthError(err);
              callbacks.onError(err);
            },
            onDone: () => {
              callbacks.onDone();
            },
          },
          onUnauthorized,
        );
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          callbacks.onError({
            code: 'RECOVERY_ERROR',
            message:
              err instanceof Error
                ? err.message
                : 'Failed to resume generation stream.',
          });
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        inFlightRef.current = false;
        setIsStreaming(false);
        setTrackedResponseId(null);
      }
    },
    [markConnected, onUnauthorized, setTrackedResponseId, syncAuthError],
  );

  const uploadReferenceImage = useCallback(
    async (
      file: File,
    ): Promise<{ url: string; mimeType: string; size: number; name: string }> => {
      const dataBase64 = await fileToBase64(file);
      const res = await fetch('/api/agent/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          dataBase64,
          mimeType: file.type,
          fileName: file.name,
        }),
      });

      if (res.status === 401) {
        onUnauthorized?.();
      }
      const payload = await res.json();
      if (!res.ok) {
        if (payload?.code) {
          syncAuthError({
            code: String(payload.code),
            message: String(payload.message || 'Image upload failed.'),
          });
        }
        throw new Error(payload?.message || 'Image upload failed.');
      }
      return payload;
    },
    [onUnauthorized, syncAuthError],
  );

  const importReferenceImage = useCallback(
    async (
      url: string,
      name: string,
      mimeType?: string,
    ): Promise<{ url: string; mimeType: string; size: number; name: string }> => {
      const res = await fetch('/api/agent/import-reference', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ url, name, mimeType }),
      });

      if (res.status === 401) {
        onUnauthorized?.();
      }
      const payload = await res.json();
      if (!res.ok) {
        if (payload?.code) {
          syncAuthError({
            code: String(payload.code),
            message: String(
              payload.message || 'Could not attach generated image as reference.',
            ),
          });
        }
        throw new Error(
          payload?.message || 'Could not attach generated image as reference.',
        );
      }
      return payload;
    },
    [onUnauthorized, syncAuthError],
  );

  const runPlan = useCallback(
    async (
      params: {
        planId: string;
        conversationId: string;
        expectedRevision?: number;
        boardId?: string;
        assistantMessageId?: string;
        prompt?: string;
        mode?: GenerationMode;
        aspectRatio?: AspectRatioOption;
      },
      callbacks: StreamCallbacks,
    ) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);
      setTrackedResponseId(null);

      try {
        const response = await fetch('/api/agent/plan/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            planId: params.planId,
            conversationId: params.conversationId,
            expectedRevision: params.expectedRevision ?? 1,
            boardId: params.boardId,
            assistantMessageId: params.assistantMessageId,
            prompt: params.prompt,
            mode: params.mode,
            aspectRatio: params.aspectRatio,
          }),
          signal: controller.signal,
        });

        await consumeSseStream(
          response,
          {
            onSnapshot: (snapshot) => {
              markConnected(snapshot.executionMode === 'direct' ? 'direct' : 'agent');
              if (snapshot.id) {
                setTrackedResponseId(snapshot.id);
              }
              callbacks.onSnapshot(snapshot);
            },
            onError: (err) => {
              syncAuthError(err);
              callbacks.onError(err);
            },
            onDone: (meta) => {
              callbacks.onDone(meta);
            },
          },
          onUnauthorized,
        );
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          callbacks.onError({
            code: 'PLAN_RUN_FAILED',
            message:
              err instanceof Error
                ? err.message
                : 'Failed to execute production plan with fal Agent.',
          });
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        inFlightRef.current = false;
        setIsStreaming(false);
        setTrackedResponseId(null);
      }
    },
    [markConnected, onUnauthorized, setTrackedResponseId, syncAuthError],
  );

  const saveSessionFalKey = useCallback(
    async (falKey: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch('/api/auth/fal-key', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ falKey }),
        });
        if (res.status === 401) {
          onUnauthorized?.();
          return { ok: false, error: 'Session expired. Please sign in again.' };
        }
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          return {
            ok: false,
            error: String(payload?.message || 'Could not save custom fal.ai API key.'),
          };
        }
        await refreshHealth(true);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while saving your API key.' };
      }
    },
    [onUnauthorized, refreshHealth],
  );

  const clearSessionFalKey = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    try {
      const res = await fetch('/api/auth/fal-key', {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (res.status === 401) {
        onUnauthorized?.();
        return { ok: false, error: 'Session expired. Please sign in again.' };
      }
      if (!res.ok) {
        return { ok: false, error: 'Could not clear custom fal.ai API key.' };
      }
      await refreshHealth(true);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error while clearing your API key.' };
    }
  }, [onUnauthorized, refreshHealth]);

  return useMemo(
    () => ({
      health,
      isCheckingHealth,
      isStreaming,
      activeResponseId,
      refreshHealth,
      saveSessionFalKey,
      clearSessionFalKey,
      runStream,
      runPlan,
      submitAnswer,
      cancelActiveRun,
      recoverResponse,
      resumeStream,
      uploadReferenceImage,
      importReferenceImage,
    }),
    [
      health,
      isCheckingHealth,
      isStreaming,
      activeResponseId,
      refreshHealth,
      saveSessionFalKey,
      clearSessionFalKey,
      runStream,
      runPlan,
      submitAnswer,
      cancelActiveRun,
      recoverResponse,
      resumeStream,
      uploadReferenceImage,
      importReferenceImage,
    ],
  );
}
