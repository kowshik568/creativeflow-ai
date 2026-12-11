import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GenerationMode, MediaAsset } from '../types/agent';
import type {
  ChatMessage,
  Conversation,
  WorkspaceSettings,
} from '../types/conversation';
import { generateConversationTitle } from '../lib/agentUtils';
import {
  clearWorkspaceStorage,
  loadConversations,
  loadSavedMedia,
  loadSettings,
  saveConversations,
  saveSavedMedia,
  saveSettings,
} from '../lib/storage';

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function useConversations() {
  const [conversations, setConversations] = useState<Conversation[]>(() =>
    loadConversations(),
  );
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    null,
  );
  const [savedMedia, setSavedMedia] = useState<MediaAsset[]>(() =>
    loadSavedMedia(),
  );
  const [settings, setSettings] = useState<WorkspaceSettings>(() =>
    loadSettings(),
  );
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  useEffect(() => {
    const result = saveConversations(conversations);
    if (!result.ok && result.error) {
      setStorageWarning(result.error);
    } else {
      setStorageWarning(null);
    }
  }, [conversations]);

  useEffect(() => {
    saveSavedMedia(savedMedia);
  }, [savedMedia]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId],
  );

  const allGeneratedMedia = useMemo(() => {
    const collected: MediaAsset[] = [];
    const seen = new Set<string>();
    for (const conv of conversations) {
      for (const msg of conv.messages) {
        if (msg.media) {
          for (const asset of msg.media) {
            if (!seen.has(asset.url)) {
              seen.add(asset.url);
              collected.push({
                ...asset,
                assetCategory: asset.assetCategory || 'generated',
                projectTitle: conv.title,
              });
            }
          }
        }
        if (msg.intermediateMedia) {
          for (const asset of msg.intermediateMedia) {
            if (!seen.has(asset.url)) {
              seen.add(asset.url);
              collected.push({
                ...asset,
                assetCategory: 'intermediate',
                projectTitle: conv.title,
              });
            }
          }
        }
      }
    }
    return collected.sort((a, b) => b.createdAt - a.createdAt);
  }, [conversations]);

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

  const savedMediaUrls = useMemo(
    () => new Set(savedMedia.map((m) => m.url)),
    [savedMedia],
  );

  const createConversation = useCallback(
    (firstPrompt: string, mode: GenerationMode, skillTitle?: string): Conversation => {
      const now = Date.now();
      const newConv: Conversation = {
        id: makeId('conv'),
        title: generateConversationTitle(firstPrompt),
        createdAt: now,
        updatedAt: now,
        lastMode: mode,
        skillTitle,
        projectReferences: [],
        messages: [],
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveConversationId(newConv.id);
      return newConv;
    },
    [],
  );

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
            return {
              ...conv,
              updatedAt: now,
              lastMode: mode,
              projectReferences: Array.from(refByUrl.values()),
              messages: [...conv.messages, ...messagesToAdd],
            };
          })
          .sort((a, b) => b.updatedAt - a.updatedAt),
      );
    },
    [],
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
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== conversationId) return conv;
          const existing = conv.projectReferences ?? [];
          if (existing.some((r) => r.url === ref.url)) return conv;
          return {
            ...conv,
            updatedAt: Date.now(),
            projectReferences: [
              { ...ref, addedAt: Date.now() },
              ...existing,
            ],
          };
        }),
      );
    },
    [],
  );

  const removeProjectReference = useCallback(
    (conversationId: string, refUrl: string) => {
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== conversationId) return conv;
          return {
            ...conv,
            projectReferences: (conv.projectReferences ?? []).filter(
              (r) => r.url !== refUrl,
            ),
          };
        }),
      );
    },
    [],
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
          return {
            ...conv,
            updatedAt: Date.now(),
            falConversationId: remoteConversationId || conv.falConversationId,
            messages: conv.messages.map((msg) =>
              msg.id === messageId ? updater(msg) : msg,
            ),
          };
        }),
      );
    },
    [],
  );

  const renameConversation = useCallback((id: string, nextTitle: string) => {
    const cleaned = nextTitle.trim().slice(0, 80);
    if (!cleaned) return;
    setConversations((prev) =>
      prev.map((conv) =>
        conv.id === id ? { ...conv, title: cleaned } : conv,
      ),
    );
  }, []);

  const deleteConversation = useCallback(
    (id: string) => {
      setConversations((prev) => prev.filter((conv) => conv.id !== id));
      setActiveConversationId((current) => (current === id ? null : current));
    },
    [],
  );

  const deleteMediaAsset = useCallback((asset: MediaAsset) => {
    setSavedMedia((prev) => prev.filter((item) => item.url !== asset.url));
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
  }, []);

  const toggleSaveMedia = useCallback(
    (asset: MediaAsset): boolean => {
      const willAdd = !savedMediaUrls.has(asset.url);
      setSavedMedia((prev) => {
        const exists = prev.some((item) => item.url === asset.url);
        if (exists) {
          return prev.filter((item) => item.url !== asset.url);
        }
        return [{ ...asset }, ...prev];
      });
      return willAdd;
    },
    [savedMediaUrls],
  );

  const updateSettings = useCallback((patch: Partial<WorkspaceSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const clearAllHistory = useCallback(() => {
    clearWorkspaceStorage();
    setConversations([]);
    setSavedMedia([]);
    setActiveConversationId(null);
  }, []);

  return {
    conversations,
    activeConversation,
    activeConversationId,
    setActiveConversationId,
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
