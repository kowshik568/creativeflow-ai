import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AgentAnswerPayload,
  AgentHealthStatus,
  AgentSnapshot,
  FalConnectionStatus,
  GenerationMode,
} from '../types/agent';
import type { MessageAttachment } from '../types/conversation';
import { createSseParser, type SseFrame } from '../lib/sse';

interface StreamCallbacks {
  onSnapshot: (snapshot: AgentSnapshot) => void;
  onError: (err: { code: string; message: string }) => void;
  onDone: () => void;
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
): Promise<void> {
  if (!response.ok) {
    let code = 'AGENT_HTTP_ERROR';
    let message = `Request failed (${response.status}).`;
    try {
      const payload = await response.json();
      if (payload?.code) code = String(payload.code);
      if (payload?.message) message = String(payload.message);
    } catch {
      // Non-JSON error body
    }
    callbacks.onError({ code, message });
    return;
  }

  if (!response.body) {
    callbacks.onError({
      code: 'EMPTY_STREAM',
      message: 'The server closed the stream without sending a response.',
    });
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser();
  let receivedValidSnapshot = false;
  let receivedError = false;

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
          });
        } else if (frame.event === 'done') {
          callbacks.onDone();
        }
      } catch (parseErr) {
        console.warn('[CREATIVEFLOW] Malformed SSE event payload:', frame.event, parseErr);
        if (frame.event === 'error' || (!receivedValidSnapshot && frame.event === 'snapshot')) {
          receivedError = true;
          callbacks.onError({
            code: 'STREAM_PARSE_ERROR',
            message: 'Received an unreadable response payload from the creative agent.',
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

  if (!receivedValidSnapshot && !receivedError) {
    callbacks.onDone();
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

export function useAgent() {
  const [health, setHealth] = useState<AgentHealthStatus | null>(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(true);
  const [isStreaming, setIsStreaming] = useState(false);
  const [activeResponseId, setActiveResponseId] = useState<string | null>(null);
  const activeResponseIdRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);

  const setTrackedResponseId = useCallback((id: string | null) => {
    activeResponseIdRef.current = id;
    setActiveResponseId(id);
  }, []);

  const refreshHealth = useCallback(async (force = false) => {
    setIsCheckingHealth(true);
    try {
      const res = await fetch(
        force ? '/api/agent/health?force=1' : '/api/agent/health',
        { cache: 'no-store' },
      );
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
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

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
    setHealth((prev) =>
      prev
        ? {
            ...prev,
            configured: nextStatus !== 'NOT_CONFIGURED',
            connectionStatus: nextStatus,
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

  const markConnected = useCallback(() => {
    setHealth((prev) =>
      prev && prev.connectionStatus !== 'CONNECTED'
        ? {
            ...prev,
            configured: true,
            connectionStatus: 'CONNECTED',
            statusLabel: 'Connected',
            errorCategory: null,
            authError: null,
            recoveryHint: null,
            httpStatus: 200,
            checkedAt: Date.now(),
          }
        : prev,
    );
  }, []);

  const runStream = useCallback(
    async (
      params: {
        prompt: string;
        mode: GenerationMode;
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

      let completed = false;
      const wrappedCallbacks: StreamCallbacks = {
        onSnapshot: (snapshot) => {
          markConnected();
          if (snapshot.id) {
            setTrackedResponseId(snapshot.id);
          }
          callbacks.onSnapshot(snapshot);
        },
        onError: (err) => {
          completed = true;
          syncAuthError(err);
          callbacks.onError(err);
        },
        onDone: () => {
          completed = true;
          callbacks.onDone();
        },
      };

      try {
        const response = await fetch('/api/agent/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: params.prompt,
            mode: params.mode,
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

        await consumeSseStream(response, wrappedCallbacks);
        if (!completed) {
          callbacks.onDone();
        }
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
    [markConnected, setTrackedResponseId, syncAuthError],
  );

  const submitAnswer = useCallback(
    async (
      params: {
        responseId: string;
        inputRequestId: string;
        answer: AgentAnswerPayload;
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

      let completed = false;
      try {
        const response = await fetch('/api/agent/answer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
          signal: controller.signal,
        });

        await consumeSseStream(response, {
          onSnapshot: (snapshot) => {
            markConnected();
            if (snapshot.id) {
              setTrackedResponseId(snapshot.id);
            }
            callbacks.onSnapshot(snapshot);
          },
          onError: (err) => {
            completed = true;
            syncAuthError(err);
            callbacks.onError(err);
          },
          onDone: () => {
            completed = true;
            callbacks.onDone();
          },
        });
        if (!completed) {
          callbacks.onDone();
        }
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
    [markConnected, setTrackedResponseId, syncAuthError],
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
        );
        if (!res.ok) return null;
        return (await res.json()) as AgentSnapshot;
      } catch {
        return null;
      }
    },
    [],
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

      let completed = false;
      try {
        const response = await fetch(
          `/api/agent/responses/${encodeURIComponent(responseId)}/stream`,
          { signal: controller.signal },
        );
        await consumeSseStream(response, {
          onSnapshot: (snapshot) => {
            markConnected();
            if (snapshot.id) {
              setTrackedResponseId(snapshot.id);
            }
            callbacks.onSnapshot(snapshot);
          },
          onError: (err) => {
            completed = true;
            syncAuthError(err);
            callbacks.onError(err);
          },
          onDone: () => {
            completed = true;
            callbacks.onDone();
          },
        });
        if (!completed) {
          callbacks.onDone();
        }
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
    [markConnected, setTrackedResponseId, syncAuthError],
  );

  const uploadReferenceImage = useCallback(
    async (
      file: File,
    ): Promise<{ url: string; mimeType: string; size: number; name: string }> => {
      const dataBase64 = await fileToBase64(file);
      const res = await fetch('/api/agent/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataBase64,
          mimeType: file.type,
          fileName: file.name,
        }),
      });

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
      markConnected();
      return payload;
    },
    [markConnected, syncAuthError],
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
        body: JSON.stringify({ url, name, mimeType }),
      });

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
    [syncAuthError],
  );

  const runPlan = useCallback(
    async (
      params: {
        planId: string;
        conversationId: string;
        expectedRevision?: number;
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

      let completed = false;
      try {
        const response = await fetch('/api/agent/plan/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            planId: params.planId,
            conversationId: params.conversationId,
            expectedRevision: params.expectedRevision ?? 1,
          }),
          signal: controller.signal,
        });

        await consumeSseStream(response, {
          onSnapshot: (snapshot) => {
            markConnected();
            if (snapshot.id) {
              setTrackedResponseId(snapshot.id);
            }
            callbacks.onSnapshot(snapshot);
          },
          onError: (err) => {
            completed = true;
            syncAuthError(err);
            callbacks.onError(err);
          },
          onDone: () => {
            completed = true;
            callbacks.onDone();
          },
        });
        if (!completed) {
          callbacks.onDone();
        }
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
    [markConnected, setTrackedResponseId, syncAuthError],
  );

  return useMemo(
    () => ({
      health,
      isCheckingHealth,
      isStreaming,
      activeResponseId,
      refreshHealth,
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
