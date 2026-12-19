import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AspectRatioOption,
  GenerationMode,
  MediaAsset,
} from '../types/agent';
import type {
  ChatMessage,
  Conversation,
  ProjectReference,
  WorkspaceSettings,
} from '../types/conversation';
import { generateConversationTitle } from '../lib/agentUtils';
import { loadSettings, saveSettings } from '../lib/storage';

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

interface UseConversationsOptions {
  userId?: string;
  onUnauthorized?: () => void;
}

export function useConversations(options?: UseConversationsOptions) {
  const userId = options?.userId;
  const onUnauthorized = options?.onUnauthorized;

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    null,
  );
  const [serverAssets, setServerAssets] = useState<MediaAsset[]>([]);
  const [isLoadingBoards, setIsLoadingBoards] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [settings, setSettings] = useState<WorkspaceSettings>(() =>
    loadSettings(),
  );
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  const loadedBoardIdsRef = useRef<Set<string>>(new Set());
  const pendingBoardCreationsRef = useRef<Map<string, Promise<boolean>>>(
    new Map(),
  );

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const refreshBoards = useCallback(async () => {
    if (!userId) return;
    setIsLoadingBoards(true);
    try {
      const res = await fetch('/api/boards', {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (res.status === 401) {
        onUnauthorized?.();
        return;
      }
      if (!res.ok) {
        setStorageWarning('Could not load boards from server.');
        return;
      }
      const data = (await res.json()) as { boards?: Conversation[] };
      const incoming = Array.isArray(data.boards) ? data.boards : [];
      setConversations((prev) => {
        const prevMap = new Map(prev.map((c) => [c.id, c]));
        return incoming.map((board) => {
          const existing = prevMap.get(board.id);
          if (existing && existing.messages.length > 0) {
            return {
              ...board,
              messages: existing.messages,
            };
          }
          return board;
        });
      });
      setStorageWarning(null);
    } catch {
      setStorageWarning('Network error while loading boards.');
    } finally {
      setIsLoadingBoards(false);
    }
  }, [onUnauthorized, userId]);

  const refreshAssets = useCallback(async () => {
    if (!userId) return;
    try {
      const res = await fetch('/api/assets', {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (res.status === 401) {
        onUnauthorized?.();
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { assets?: MediaAsset[] };
      if (Array.isArray(data.assets)) {
        setServerAssets(data.assets);
      }
    } catch {
      // Non-fatal background sync
    }
  }, [onUnauthorized, userId]);

  // Reset and load fresh user-isolated state whenever authenticated user changes
  useEffect(() => {
    loadedBoardIdsRef.current.clear();
    pendingBoardCreationsRef.current.clear();
    setConversations([]);
    setServerAssets([]);
    setActiveConversationId(null);
    setStorageWarning(null);

    if (!userId) return;
    void refreshBoards();
    void refreshAssets();
  }, [refreshAssets, refreshBoards, userId]);

  const loadBoardMessages = useCallback(
    async (boardId: string) => {
      if (!userId || !boardId) return;
      setIsLoadingMessages(true);
      try {
        const res = await fetch(
          `/api/boards/${encodeURIComponent(boardId)}/messages`,
          {
            cache: 'no-store',
            credentials: 'same-origin',
          },
        );
        if (res.status === 401) {
          onUnauthorized?.();
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          board?: Conversation;
          messages?: ChatMessage[];
        };
        loadedBoardIdsRef.current.add(boardId);
        const loadedMessages = Array.isArray(data.messages) ? data.messages : [];
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === boardId);
          if (!exists && data.board) {
            return [
              { ...data.board, messages: loadedMessages },
              ...prev,
            ].sort((a, b) => b.updatedAt - a.updatedAt);
          }
          return prev.map((c) => {
            if (c.id !== boardId) return c;
            // Keep newer optimistic messages if already streaming locally
            const mergedMessages =
              c.messages.length > loadedMessages.length
                ? c.messages
                : loadedMessages;
            return {
              ...c,
              ...(data.board ?? {}),
              messages: mergedMessages,
            };
          });
        });
      } finally {
        setIsLoadingMessages(false);
      }
    },
    [onUnauthorized, userId],
  );

  // Automatically hydrate active board messages from SQLite if not loaded yet
  useEffect(() => {
    if (!activeConversationId || !userId) return;
    if (loadedBoardIdsRef.current.has(activeConversationId)) return;
    void loadBoardMessages(activeConversationId);
  }, [activeConversationId, loadBoardMessages, userId]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId],
  );

  // Combine persisted SQLite assets with any live in-session generated media not yet flushed
  const allGeneratedMedia = useMemo(() => {
    const collected: MediaAsset[] = [];
    const seenUrls = new Set<string>();

    for (const asset of serverAssets) {
      if (!seenUrls.has(asset.url)) {
        seenUrls.add(asset.url);
        collected.push({
          ...asset,
          assetCategory: asset.assetCategory || 'generated',
        });
      }
    }

    for (const conv of conversations) {
      for (const msg of conv.messages) {
        if (msg.media) {
          for (const asset of msg.media) {
            if (!seenUrls.has(asset.url)) {
              seenUrls.add(asset.url);
              collected.push({
                ...asset,
                aspectRatio: asset.aspectRatio ?? msg.aspectRatio ?? conv.aspectRatio,
                assetCategory: asset.assetCategory || 'generated',
                projectTitle: conv.title,
              });
            }
          }
        }
        if (msg.intermediateMedia) {
          for (const asset of msg.intermediateMedia) {
            if (!seenUrls.has(asset.url)) {
              seenUrls.add(asset.url);
              collected.push({
                ...asset,
                aspectRatio: asset.aspectRatio ?? msg.aspectRatio ?? conv.aspectRatio,
                assetCategory: 'intermediate',
                projectTitle: conv.title,
              });
            }
          }
        }
      }
    }

    return collected.sort((a, b) => b.createdAt - a.createdAt);
  }, [conversations, serverAssets]);

  const allReferenceMedia = useMemo(() => {
    const collected: MediaAsset[] = [];
    const seen = new Set<string>();
    for (const conv of conversations) {
      const refs = conv.projectReferences ?? [];
      for (const ref of refs) {
        if (seen.has(ref.url)) continue;
        seen.add(ref.url);
        collected.push({
          id: ref.id,
          artifactId: ref.artifactId ?? '',
          type: ref.mimeType?.startsWith('video/') ? 'video' : 'image',
          url: ref.url,
          mimeType: ref.mimeType,
          role: 'reference',
          prompt: `Reference image · ${ref.name}`,
          conversationId: conv.id,
          messageId: ref.id,
          createdAt: ref.addedAt,
          assetCategory: 'reference',
          projectTitle: conv.title,
        });
      }
      for (const msg of conv.messages) {
        if (msg.attachments) {
          for (const att of msg.attachments) {
            if (seen.has(att.url)) continue;
            seen.add(att.url);
            collected.push({
              id: att.id,
              artifactId: att.artifactId ?? '',
              type: att.mimeType?.startsWith('video/') ? 'video' : 'image',
              url: att.url,
              mimeType: att.mimeType,
              role: 'reference',
              prompt: `Reference image · ${att.name}`,
              conversationId: conv.id,
              messageId: msg.id,
              createdAt: msg.createdAt,
              assetCategory: 'reference',
              projectTitle: conv.title,
            });
          }
        }
      }
    }
    return collected.sort((a, b) => b.createdAt - a.createdAt);
  }, [conversations]);

  const savedMedia = useMemo(
    () => allGeneratedMedia.filter((item) => item.isSaved),
    [allGeneratedMedia],
  );

  const savedMediaUrls = useMemo(
    () => new Set(savedMedia.map((m) => m.url)),
    [savedMedia],
  );

  const createConversation = useCallback(
    (
      firstPrompt: string,
      mode: GenerationMode,
      skillTitle?: string,
      aspectRatio: AspectRatioOption = '16:9',
    ): Conversation => {
      const now = Date.now();
      const id = makeId('board');
      const title = generateConversationTitle(firstPrompt);
      const newConv: Conversation = {
        id,
        title,
        createdAt: now,
        updatedAt: now,
        lastMode: mode,
        aspectRatio,
        skillTitle,
        projectReferences: [],
        messages: [],
        previewUrl: null,
        imageCount: 0,
        videoCount: 0,
        messageCount: 0,
      };
      loadedBoardIdsRef.current.add(id);
      setConversations((prev) => [newConv, ...prev]);
      setActiveConversationId(id);

      const createPromise = fetch('/api/boards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          id,
          title,
          mode,
          aspectRatio,
          skillTitle,
        }),
      })
        .then((res) => {
          if (res.status === 401) {
            onUnauthorized?.();
            return false;
          }
          return res.ok;
        })
        .catch(() => false);

      pendingBoardCreationsRef.current.set(id, createPromise);
      void createPromise.finally(() => {
        pendingBoardCreationsRef.current.delete(id);
      });

      return newConv;
    },
    [onUnauthorized],
  );

  const ensureBoardReady = useCallback(async (boardId: string): Promise<boolean> => {
    const pending = pendingBoardCreationsRef.current.get(boardId);
    if (pending) {
      return await pending;
    }
    return true;
  }, []);

  const appendMessages = useCallback(
    (conversationId: string, messagesToAdd: ChatMessage[], mode: GenerationMode) => {
      const now = Date.now();
      setConversations((prev) =>
        prev
          .map((conv) => {
            if (conv.id !== conversationId) return conv;
            const existingRefs = conv.projectReferences ?? [];
            const refByUrl = new Map(existingRefs.map((r) => [r.url, r]));
            for (const msg of messagesToAdd) {
              if (msg.attachments) {
                for (const att of msg.attachments) {
                  if (!refByUrl.has(att.url)) {
                    refByUrl.set(att.url, {
                      id: att.id,
                      name: att.name,
                      mimeType: att.mimeType,
                      size: att.size,
                      url: att.url,
                      artifactId: att.artifactId,
                      source: att.artifactId ? 'generated' : 'upload',
                      addedAt: now,
                    });
                  }
                }
              }
            }
            const nextMessages = [...conv.messages, ...messagesToAdd];
            return {
              ...conv,
              updatedAt: now,
              lastMode: mode,
              projectReferences: Array.from(refByUrl.values()),
              messages: nextMessages,
              messageCount: nextMessages.length,
            };
          })
          .sort((a, b) => b.updatedAt - a.updatedAt),
      );
    },
    [],
  );

  const syncBoardPatch = useCallback(
    async (
      boardId: string,
      patch: {
        title?: string;
        lastMode?: GenerationMode;
        aspectRatio?: AspectRatioOption;
        projectReferences?: ProjectReference[];
      },
    ) => {
      try {
        await ensureBoardReady(boardId);
        const res = await fetch(`/api/boards/${encodeURIComponent(boardId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(patch),
        });
        if (res.status === 401) {
          onUnauthorized?.();
        }
      } catch {
        // Optimistic UI remains intact
      }
    },
    [ensureBoardReady, onUnauthorized],
  );

  const addProjectReference = useCallback(
    (
      conversationId: string,
      ref: {
        id: string;
        name: string;
        mimeType: string;
        size: number;
        url: string;
        artifactId?: string;
        source: 'upload' | 'generated';
      },
    ) => {
      let nextRefs: ProjectReference[] | null = null;
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== conversationId) return conv;
          const existing = conv.projectReferences ?? [];
          if (existing.some((r) => r.url === ref.url)) return conv;
          nextRefs = [{ ...ref, addedAt: Date.now() }, ...existing];
          return {
            ...conv,
            updatedAt: Date.now(),
            projectReferences: nextRefs,
          };
        }),
      );
      if (nextRefs) {
        void syncBoardPatch(conversationId, { projectReferences: nextRefs });
      }
    },
    [syncBoardPatch],
  );

  const removeProjectReference = useCallback(
    (conversationId: string, refUrl: string) => {
      let nextRefs: ProjectReference[] | null = null;
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== conversationId) return conv;
          nextRefs = (conv.projectReferences ?? []).filter(
            (r) => r.url !== refUrl,
          );
          return {
            ...conv,
            projectReferences: nextRefs,
          };
        }),
      );
      if (nextRefs) {
        void syncBoardPatch(conversationId, { projectReferences: nextRefs });
      }
    },
    [syncBoardPatch],
  );

  const updateBoardPreferences = useCallback(
    (
      boardId: string,
      patch: { lastMode?: GenerationMode; aspectRatio?: AspectRatioOption },
    ) => {
      setConversations((prev) =>
        prev.map((conv) =>
          conv.id === boardId ? { ...conv, ...patch } : conv,
        ),
      );
      void syncBoardPatch(boardId, patch);
    },
    [syncBoardPatch],
  );

  const updateMessage = useCallback(
    (
      conversationId: string,
      messageId: string,
      updater: (msg: ChatMessage) => ChatMessage,
      remoteConversationId?: string,
    ) => {
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== conversationId) return conv;
          const nextMessages = conv.messages.map((msg) =>
            msg.id === messageId ? updater(msg) : msg,
          );
          const mediaItems = nextMessages.flatMap((m) => m.media ?? []);
          const firstPreview =
            mediaItems.find((m) => m.type === 'image')?.url ??
            conv.previewUrl ??
            null;
          return {
            ...conv,
            updatedAt: Date.now(),
            falConversationId: remoteConversationId || conv.falConversationId,
            messages: nextMessages,
            previewUrl: firstPreview,
            imageCount: mediaItems.filter((m) => m.type === 'image').length,
            videoCount: mediaItems.filter((m) => m.type === 'video').length,
            messageCount: nextMessages.length,
          };
        }),
      );
    },
    [],
  );

  const renameConversation = useCallback(
    (id: string, nextTitle: string) => {
      const cleaned = nextTitle.trim().slice(0, 80);
      if (!cleaned) return;
      setConversations((prev) =>
        prev.map((conv) =>
          conv.id === id ? { ...conv, title: cleaned } : conv,
        ),
      );
      void syncBoardPatch(id, { title: cleaned });
    },
    [syncBoardPatch],
  );

  const deleteConversation = useCallback(
    (id: string) => {
      loadedBoardIdsRef.current.delete(id);
      setConversations((prev) => prev.filter((conv) => conv.id !== id));
      setServerAssets((prev) =>
        prev.filter((asset) => asset.conversationId !== id),
      );
      setActiveConversationId((current) => (current === id ? null : current));

      void fetch(`/api/boards/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      }).then((res) => {
        if (res.status === 401) onUnauthorized?.();
      });
    },
    [onUnauthorized],
  );

  const deleteMediaAsset = useCallback(
    (asset: MediaAsset) => {
      const matchedServerAsset = serverAssets.find(
        (item) => item.id === asset.id || item.url === asset.url,
      );
      const targetId = matchedServerAsset?.id || asset.id;

      setServerAssets((prev) =>
        prev.filter((item) => item.id !== targetId && item.url !== asset.url),
      );
      setConversations((prev) =>
        prev.map((conv) => {
          if (asset.conversationId && conv.id !== asset.conversationId) {
            return conv;
          }
          return {
            ...conv,
            projectReferences: (conv.projectReferences ?? []).filter(
              (r) => r.url !== asset.url,
            ),
            messages: conv.messages.map((msg) => ({
              ...msg,
              media: msg.media?.filter((m) => m.url !== asset.url),
              intermediateMedia: msg.intermediateMedia?.filter(
                (m) => m.url !== asset.url,
              ),
              attachments: msg.attachments?.filter((a) => a.url !== asset.url),
            })),
          };
        }),
      );

      if (targetId) {
        void fetch(`/api/assets/${encodeURIComponent(targetId)}`, {
          method: 'DELETE',
          credentials: 'same-origin',
        }).then((res) => {
          if (res.status === 401) onUnauthorized?.();
        });
      }
    },
    [onUnauthorized, serverAssets],
  );

  const toggleSaveMedia = useCallback(
    (asset: MediaAsset): boolean => {
      const matched = serverAssets.find(
        (item) => item.id === asset.id || item.url === asset.url,
      );
      const currentlySaved = Boolean(matched?.isSaved ?? asset.isSaved);
      const nextSaved = !currentlySaved;
      const targetId = matched?.id || asset.id;

      setServerAssets((prev) => {
        const exists = prev.some(
          (item) => item.id === targetId || item.url === asset.url,
        );
        if (exists) {
          return prev.map((item) =>
            item.id === targetId || item.url === asset.url
              ? { ...item, isSaved: nextSaved }
              : item,
          );
        }
        return [{ ...asset, id: targetId, isSaved: nextSaved }, ...prev];
      });

      if (targetId) {
        void fetch(`/api/assets/${encodeURIComponent(targetId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ isSaved: nextSaved }),
        }).then((res) => {
          if (res.status === 401) onUnauthorized?.();
        });
      }

      return nextSaved;
    },
    [onUnauthorized, serverAssets],
  );

  const updateSettings = useCallback((patch: Partial<WorkspaceSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const clearAllHistory = useCallback(() => {
    loadedBoardIdsRef.current.clear();
    setConversations([]);
    setServerAssets([]);
    setActiveConversationId(null);

    void fetch('/api/boards', {
      method: 'DELETE',
      credentials: 'same-origin',
    }).then((res) => {
      if (res.status === 401) onUnauthorized?.();
    });
  }, [onUnauthorized]);

  return {
    conversations,
    activeConversation,
    activeConversationId,
    setActiveConversationId,
    isLoadingBoards,
    isLoadingMessages,
    refreshBoards,
    refreshAssets,
    loadBoardMessages,
    ensureBoardReady,
    allGeneratedMedia,
    allReferenceMedia,
    savedMedia,
    savedMediaUrls,
    settings,
    storageWarning,
    createConversation,
    appendMessages,
    addProjectReference,
    removeProjectReference,
    updateBoardPreferences,
    updateMessage,
    renameConversation,
    deleteConversation,
    deleteMediaAsset,
    toggleSaveMedia,
    updateSettings,
    clearAllHistory,
    makeId,
  };
}
