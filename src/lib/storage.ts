import type { MediaAsset } from '../types/agent';
import type { Conversation, WorkspaceSettings } from '../types/conversation';

export const STORAGE_KEYS = {
  conversations: 'creativeflow.v1.conversations',
  savedMedia: 'creativeflow.v1.saved_media',
  settings: 'creativeflow.v1.settings',
} as const;

export const DEFAULT_SETTINGS: WorkspaceSettings = {
  defaultMode: 'image',
  defaultAspectRatio: '16:9',
  askClarifications: true,
  reviewBeforeGenerating: false,
  studioBackdrop: 'celestial',
  profileName: 'Creative Director',
  profileRole: 'CREATIVEFLOW Studio',
};

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function resolveStorage(custom?: StorageLike): StorageLike | null {
  if (custom) return custom;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

function isValidConversation(value: unknown): value is Conversation {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.title === 'string' &&
    typeof candidate.createdAt === 'number' &&
    typeof candidate.updatedAt === 'number' &&
    Array.isArray(candidate.messages)
  );
}

function isValidMediaAsset(value: unknown): value is MediaAsset {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    (candidate.type === 'image' || candidate.type === 'video') &&
    typeof candidate.url === 'string' &&
    candidate.url.length > 0
  );
}

export function loadConversations(storage?: StorageLike): Conversation[] {
  const store = resolveStorage(storage);
  if (!store) return [];

  try {
    const raw = store.getItem(STORAGE_KEYS.conversations);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter(isValidConversation)
      .map((conv): Conversation => ({
        ...conv,
        lastMode: conv.lastMode === 'video' ? 'video' : 'image',
        messages: conv.messages.filter(
          (msg) =>
            msg &&
            typeof msg === 'object' &&
            typeof msg.id === 'string' &&
            (msg.role === 'user' || msg.role === 'assistant'),
        ),
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

function compactConversationsForStorage(
  conversations: Conversation[],
): Conversation[] {
  return conversations.map((conv) => ({
    ...conv,
    messages: conv.messages.map((msg) => ({
      ...msg,
      activities: msg.activities
        ? msg.activities.slice(-16).map((act) => ({
            ...act,
            content:
              act.content && act.content.length > 240
                ? `${act.content.slice(0, 237)}...`
                : act.content,
          }))
        : msg.activities,
    })),
  }));
}

export function saveConversations(
  conversations: Conversation[],
  storage?: StorageLike,
): { ok: boolean; error?: string } {
  const store = resolveStorage(storage);
  if (!store) return { ok: false, error: 'Storage unavailable' };

  const compacted = compactConversationsForStorage(conversations);

  try {
    store.setItem(STORAGE_KEYS.conversations, JSON.stringify(compacted));
    return { ok: true };
  } catch (err) {
    // Graceful recovery when quota is exceeded: trim oldest conversations
    try {
      if (compacted.length > 25) {
        store.setItem(
          STORAGE_KEYS.conversations,
          JSON.stringify(compacted.slice(0, 25)),
        );
        return { ok: true };
      }
    } catch {
      // Fall through to structured error
    }
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Could not save conversation history locally.',
    };
  }
}

export function loadSavedMedia(storage?: StorageLike): MediaAsset[] {
  const store = resolveStorage(storage);
  if (!store) return [];

  try {
    const raw = store.getItem(STORAGE_KEYS.savedMedia);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidMediaAsset);
  } catch {
    return [];
  }
}

export function saveSavedMedia(
  items: MediaAsset[],
  storage?: StorageLike,
): { ok: boolean } {
  const store = resolveStorage(storage);
  if (!store) return { ok: false };

  try {
    store.setItem(STORAGE_KEYS.savedMedia, JSON.stringify(items));
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export function loadSettings(storage?: StorageLike): WorkspaceSettings {
  const store = resolveStorage(storage);
  if (!store) return { ...DEFAULT_SETTINGS };

  try {
    const raw = store.getItem(STORAGE_KEYS.settings);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<WorkspaceSettings>;
    return {
      defaultMode: parsed.defaultMode === 'video' ? 'video' : 'image',
      defaultAspectRatio:
        parsed.defaultAspectRatio === '9:16' || parsed.defaultAspectRatio === '1:1'
          ? parsed.defaultAspectRatio
          : '16:9',
      askClarifications:
        typeof parsed.askClarifications === 'boolean'
          ? parsed.askClarifications
          : DEFAULT_SETTINGS.askClarifications,
      reviewBeforeGenerating:
        typeof parsed.reviewBeforeGenerating === 'boolean'
          ? parsed.reviewBeforeGenerating
          : DEFAULT_SETTINGS.reviewBeforeGenerating,
      studioBackdrop:
        parsed.studioBackdrop === 'minimal' ? 'minimal' : 'celestial',
      profileName:
        typeof parsed.profileName === 'string' && parsed.profileName.trim()
          ? parsed.profileName.trim().slice(0, 48)
          : DEFAULT_SETTINGS.profileName,
      profileRole:
        typeof parsed.profileRole === 'string' && parsed.profileRole.trim()
          ? parsed.profileRole.trim().slice(0, 48)
          : DEFAULT_SETTINGS.profileRole,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(
  settings: WorkspaceSettings,
  storage?: StorageLike,
): { ok: boolean } {
  const store = resolveStorage(storage);
  if (!store) return { ok: false };

  try {
    store.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export function clearWorkspaceStorage(storage?: StorageLike): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.removeItem(STORAGE_KEYS.conversations);
    store.removeItem(STORAGE_KEYS.savedMedia);
  } catch {
    // Ignore storage removal errors
  }
}
