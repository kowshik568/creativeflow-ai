import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  STORAGE_KEYS,
  clearWorkspaceStorage,
  loadConversations,
  loadSavedMedia,
  loadSettings,
  saveConversations,
  saveSavedMedia,
  saveSettings,
  type StorageLike,
} from './storage';
import type { Conversation } from '../types/conversation';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test('DEFAULT_SETTINGS provides clean studio defaults with no multi-provider switcher', () => {
  assert.equal(DEFAULT_SETTINGS.defaultMode, 'image');
  assert.equal(DEFAULT_SETTINGS.askClarifications, true);
  assert.equal(DEFAULT_SETTINGS.reviewBeforeGenerating, false);
  assert.equal(DEFAULT_SETTINGS.studioBackdrop, 'celestial');
  assert.equal('provider' in DEFAULT_SETTINGS, false);

  const store = createMemoryStorage();
  store.setItem(
    STORAGE_KEYS.settings,
    JSON.stringify({ provider: 'legacy', defaultMode: 'video' }),
  );
  const loaded = loadSettings(store);
  assert.equal(loaded.defaultMode, 'video');
  assert.equal('provider' in loaded, false);
});

test('loadConversations recovers safely from malformed JSON', () => {
  const store = createMemoryStorage();
  store.setItem(STORAGE_KEYS.conversations, '{broken-json');
  assert.deepEqual(loadConversations(store), []);

  store.setItem(STORAGE_KEYS.conversations, JSON.stringify({ notAnArray: true }));
  assert.deepEqual(loadConversations(store), []);
});

test('saveConversations and loadConversations round-trip valid history sorted by recency', () => {
  const store = createMemoryStorage();
  const list: Conversation[] = [
    {
      id: 'c_old',
      title: 'Older Session',
      createdAt: 1000,
      updatedAt: 1000,
      lastMode: 'image',
      messages: [],
    },
    {
      id: 'c_new',
      title: 'Recent Session',
      createdAt: 2000,
      updatedAt: 5000,
      lastMode: 'video',
      messages: [
        {
          id: 'm1',
          role: 'user',
          content: 'Create a video',
          mode: 'video',
          createdAt: 5000,
        },
      ],
    },
  ];

  const result = saveConversations(list, store);
  assert.equal(result.ok, true);

  const loaded = loadConversations(store);
  assert.equal(loaded.length, 2);
  assert.equal(loaded[0].id, 'c_new');
  assert.equal(loaded[1].id, 'c_old');
});

test('saved media and settings persist and clear cleanly', () => {
  const store = createMemoryStorage();

  saveSavedMedia(
    [
      {
        id: 'asset_1',
        artifactId: 'art_1',
        type: 'image',
        url: 'https://v3b.fal.media/files/perfume.png',
        mimeType: 'image/png',
        role: 'primary',
        prompt: 'Luxury perfume',
        conversationId: 'c1',
        messageId: 'm1',
        createdAt: 1000,
      },
    ],
    store,
  );
  assert.equal(loadSavedMedia(store).length, 1);

  saveSettings(
    {
      ...DEFAULT_SETTINGS,
      defaultMode: 'video',
      reviewBeforeGenerating: true,
      studioBackdrop: 'minimal',
      profileName: 'Amina Vance',
    },
    store,
  );
  const loadedSettings = loadSettings(store);
  assert.equal(loadedSettings.defaultMode, 'video');
  assert.equal(loadedSettings.reviewBeforeGenerating, true);
  assert.equal(loadedSettings.studioBackdrop, 'minimal');
  assert.equal(loadedSettings.profileName, 'Amina Vance');

  clearWorkspaceStorage(store);
  assert.equal(loadConversations(store).length, 0);
  assert.equal(loadSavedMedia(store).length, 0);
});
