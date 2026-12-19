import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createBoardForUser,
  deleteAllBoardsForUser,
  deleteAssetForUser,
  deleteBoardForUser,
  findUserByEmail,
  getBoardForUser,
  getDb,
  listAssetsForUser,
  listBoardsByUser,
  listMessagesForBoard,
  resetDatabaseForTests,
  setDatabasePathForTests,
  toggleAssetSavedForUser,
  updateBoardForUser,
  upsertAssetForUser,
  upsertMessageForBoard,
  upsertUser,
} from './db';

test('SQLite schema initializes with WAL mode on disk and cascades foreign keys', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-sqlite-test-'));
  const dbFile = path.join(tempDir, 'studio.db');
  try {
    setDatabasePathForTests(dbFile);
    const db = getDb();

    const journalRow = db.prepare('PRAGMA journal_mode').get() as {
      journal_mode: string;
    };
    assert.equal(journalRow.journal_mode.toLowerCase(), 'wal');

    const fkRow = db.prepare('PRAGMA foreign_keys').get() as {
      foreign_keys: number;
    };
    assert.equal(fkRow.foreign_keys, 1);

    const tables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('users','boards','messages','assets') ORDER BY name",
      )
      .all() as Array<{ name: string }>;
    assert.deepEqual(
      tables.map((t) => t.name),
      ['assets', 'boards', 'messages', 'users'],
    );
  } finally {
    resetDatabaseForTests();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('SQLite enforces strict per-user isolation across boards, messages, and assets', () => {
  resetDatabaseForTests();

  const alice = upsertUser({
    id: 'usr_alice',
    email: 'alice@studio.test',
    name: 'Alice',
    passwordHash: 'hash_alice',
    role: 'Creator',
  });
  const bob = upsertUser({
    id: 'usr_bob',
    email: 'bob@studio.test',
    name: 'Bob',
    passwordHash: 'hash_bob',
    role: 'Creator',
  });

  assert.equal(findUserByEmail('ALICE@studio.test')?.id, alice.id);

  const aliceBoard = createBoardForUser({
    userId: alice.id,
    title: 'Perfume Campaign',
    mode: 'image',
    aspectRatio: '9:16',
  });
  const bobBoard = createBoardForUser({
    userId: bob.id,
    title: 'Car Launch Film',
    mode: 'video',
    aspectRatio: '16:9',
  });

  upsertMessageForBoard({
    id: 'msg_alice_1',
    boardId: aliceBoard.id,
    userId: alice.id,
    role: 'user',
    content: 'Studio glass bottle on slate',
    metadata: { mode: 'image', aspectRatio: '9:16' },
  });

  upsertAssetForUser({
    id: 'asset_alice_1',
    boardId: aliceBoard.id,
    userId: alice.id,
    messageId: 'msg_alice_1',
    type: 'image',
    url: 'https://v3b.fal.media/files/alice-bottle.png',
    prompt: 'Studio glass bottle on slate',
    aspectRatio: '9:16',
    status: 'completed',
  });

  upsertAssetForUser({
    id: 'asset_bob_1',
    boardId: bobBoard.id,
    userId: bob.id,
    type: 'video',
    url: 'https://v3b.fal.media/files/bob-car.mp4',
    prompt: 'Car driving through fog',
    aspectRatio: '16:9',
    status: 'completed',
  });

  // Alice sees only Alice's board, messages, and assets
  assert.equal(listBoardsByUser(alice.id).length, 1);
  assert.equal(listBoardsByUser(alice.id)[0]?.id, aliceBoard.id);
  assert.equal(
    listBoardsByUser(alice.id)[0]?.previewUrl,
    'https://v3b.fal.media/files/alice-bottle.png',
  );
  assert.equal(listMessagesForBoard(aliceBoard.id, alice.id).length, 1);
  assert.equal(listAssetsForUser(alice.id).length, 1);

  // Bob cannot read, mutate, or delete Alice's board or assets
  assert.equal(getBoardForUser(aliceBoard.id, bob.id), null);
  assert.deepEqual(listMessagesForBoard(aliceBoard.id, bob.id), []);
  assert.equal(
    updateBoardForUser(aliceBoard.id, bob.id, { title: 'Hijacked' }),
    null,
  );
  assert.equal(deleteBoardForUser(aliceBoard.id, bob.id), false);
  assert.deepEqual(toggleAssetSavedForUser('asset_alice_1', bob.id), {
    found: false,
    isSaved: false,
  });
  assert.equal(deleteAssetForUser('asset_alice_1', bob.id), false);

  // Alice can bookmark & delete her own asset, and cascade-delete her board
  const toggled = toggleAssetSavedForUser('asset_alice_1', alice.id);
  assert.deepEqual(toggled, { found: true, isSaved: true });
  assert.equal(listAssetsForUser(alice.id, { savedOnly: true }).length, 1);

  assert.equal(deleteAssetForUser('asset_alice_1', alice.id), true);
  assert.equal(listAssetsForUser(alice.id).length, 0);

  assert.equal(deleteBoardForUser(aliceBoard.id, alice.id), true);
  assert.equal(listBoardsByUser(alice.id).length, 0);
  assert.deepEqual(listMessagesForBoard(aliceBoard.id, alice.id), []);

  // Bob's board remains untouched until Bob deletes all his boards
  assert.equal(listBoardsByUser(bob.id).length, 1);
  assert.equal(deleteAllBoardsForUser(bob.id), 1);
  assert.equal(listAssetsForUser(bob.id).length, 0);
});
