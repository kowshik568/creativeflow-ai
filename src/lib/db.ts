import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AspectRatioOption, GenerationMode, MediaAsset } from '../types/agent.ts';
import type {
  ChatMessage,
  Conversation,
  ProjectReference,
} from '../types/conversation.ts';

export interface DbUserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: string;
  created_at: number;
}

export interface DbBoardSummary extends Conversation {
  messageCount: number;
  imageCount: number;
  videoCount: number;
  previewUrl: string | null;
}

export interface DbAssetRecord extends MediaAsset {
  boardId: string;
  boardTitle: string;
  status: 'queued' | 'in_progress' | 'completed' | 'incomplete' | 'failed' | 'cancelled';
  aspectRatio: AspectRatioOption;
  isSaved: boolean;
}

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'creativeflow.db');

let activeDbPath: string =
  process.env.DATABASE_PATH?.trim() ||
  (process.execArgv.some((arg) => arg.includes('--test')) ? ':memory:' : DEFAULT_DB_PATH);
let dbInstance: DatabaseSync | null = null;

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS boards (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      fal_conversation_id TEXT,
      last_mode TEXT NOT NULL DEFAULT 'image',
      aspect_ratio TEXT NOT NULL DEFAULT '16:9',
      skill_title TEXT,
      project_references_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      board_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL,
      FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS assets (
      id TEXT PRIMARY KEY,
      board_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      message_id TEXT,
      type TEXT NOT NULL CHECK (type IN ('image', 'video')),
      url TEXT NOT NULL,
      mime_type TEXT,
      artifact_id TEXT,
      prompt TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'completed',
      aspect_ratio TEXT NOT NULL DEFAULT '16:9',
      width INTEGER,
      height INTEGER,
      duration REAL,
      model TEXT,
      asset_category TEXT NOT NULL DEFAULT 'generated',
      is_saved INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS local_media (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      board_id TEXT,
      mime_type TEXT NOT NULL,
      data BLOB NOT NULL,
      byte_size INTEGER NOT NULL,
      provider TEXT NOT NULL DEFAULT 'pollinations',
      model TEXT NOT NULL DEFAULT 'flux',
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_boards_user_updated
      ON boards(user_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_messages_board_user_created
      ON messages(board_id, user_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_assets_user_created
      ON assets(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_assets_board_user
      ON assets(board_id, user_id);
    CREATE INDEX IF NOT EXISTS idx_local_media_user
      ON local_media(user_id, created_at DESC);
  `);
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  if (activeDbPath !== ':memory:') {
    const dir = path.dirname(activeDbPath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(activeDbPath);
  initSchema(db);
  dbInstance = db;
  return db;
}

export function setDatabasePathForTests(nextPath: string): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // Ignore close error during test teardown
    }
    dbInstance = null;
  }
  activeDbPath = nextPath;
}

export function resetDatabaseForTests(): void {
  setDatabasePathForTests(':memory:');
  getDb();
}

export function switchToInMemoryDatabaseIfDefaultForTests(): void {
  if (activeDbPath !== ':memory:' && !process.env.DATABASE_PATH?.trim()) {
    setDatabasePathForTests(':memory:');
  }
}

export function normalizeAspectRatio(raw: unknown): AspectRatioOption {
  if (raw === '9:16') return '9:16';
  if (raw === '1:1') return '1:1';
  return '16:9';
}

export function normalizeGenerationMode(raw: unknown): GenerationMode {
  return raw === 'video' ? 'video' : 'image';
}

export function deriveStableUserId(email: string): string {
  const normalized = email.trim().toLowerCase();
  const digest = crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);
  return `usr_${digest}`;
}

export function findUserByEmail(email: string): DbUserRow | null {
  const normalized = email.trim().toLowerCase();
  const row = getDb()
    .prepare(
      'SELECT id, email, name, password_hash, role, created_at FROM users WHERE email = ?',
    )
    .get(normalized) as DbUserRow | undefined;
  return row ?? null;
}

export function findUserById(id: string): DbUserRow | null {
  const row = getDb()
    .prepare(
      'SELECT id, email, name, password_hash, role, created_at FROM users WHERE id = ?',
    )
    .get(id) as DbUserRow | undefined;
  return row ?? null;
}

export function countUsers(): number {
  const row = getDb()
    .prepare('SELECT COUNT(*) as total FROM users')
    .get() as { total: number } | undefined;
  return Number(row?.total ?? 0);
}

export function upsertUser(params: {
  id?: string;
  email: string;
  name: string;
  passwordHash: string;
  role: string;
  createdAt?: number;
}): DbUserRow {
  const normalizedEmail = params.email.trim().toLowerCase();
  const existing = findUserByEmail(normalizedEmail);
  const id = existing?.id || params.id || deriveStableUserId(normalizedEmail);
  const createdAt = existing?.created_at || params.createdAt || Date.now();

  getDb()
    .prepare(
      `INSERT INTO users (id, email, name, password_hash, role, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET
         name = excluded.name,
         role = excluded.role,
         password_hash = CASE
           WHEN excluded.password_hash != '' THEN excluded.password_hash
           ELSE users.password_hash
         END`,
    )
    .run(id, normalizedEmail, params.name, params.passwordHash, params.role, createdAt);

  return {
    id,
    email: normalizedEmail,
    name: params.name,
    password_hash: params.passwordHash,
    role: params.role,
    created_at: createdAt,
  };
}

export function clearAllUsersForTests(): void {
  switchToInMemoryDatabaseIfDefaultForTests();
  getDb().exec('DELETE FROM users;');
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function createBoardForUser(params: {
  id?: string;
  userId: string;
  title: string;
  mode?: GenerationMode;
  aspectRatio?: AspectRatioOption;
  skillTitle?: string | null;
  falConversationId?: string | null;
  projectReferences?: ProjectReference[];
}): DbBoardSummary {
  const id =
    params.id?.trim() ||
    `brd_${crypto.randomBytes(6).toString('hex')}`;
  const now = Date.now();
  const title = params.title.trim().slice(0, 80) || 'Untitled board';
  const lastMode = normalizeGenerationMode(params.mode);
  const aspectRatio = normalizeAspectRatio(params.aspectRatio);
  const refsJson = JSON.stringify(params.projectReferences ?? []);

  getDb()
    .prepare(
      `INSERT INTO boards (
         id, user_id, title, fal_conversation_id, last_mode, aspect_ratio,
         skill_title, project_references_json, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      params.userId,
      title,
      params.falConversationId ?? null,
      lastMode,
      aspectRatio,
      params.skillTitle ?? null,
      refsJson,
      now,
      now,
    );

  return {
    id,
    title,
    createdAt: now,
    updatedAt: now,
    falConversationId: params.falConversationId ?? undefined,
    lastMode,
    aspectRatio,
    skillTitle: params.skillTitle ?? undefined,
    projectReferences: params.projectReferences ?? [],
    messages: [],
    messageCount: 0,
    imageCount: 0,
    videoCount: 0,
    previewUrl: null,
  };
}

export function getBoardForUser(
  boardId: string,
  userId: string,
): DbBoardSummary | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT
         b.id,
         b.title,
         b.fal_conversation_id,
         b.last_mode,
         b.aspect_ratio,
         b.skill_title,
         b.project_references_json,
         b.created_at,
         b.updated_at,
         (SELECT COUNT(*) FROM messages m WHERE m.board_id = b.id AND m.user_id = b.user_id) AS message_count,
         (SELECT COUNT(*) FROM assets a WHERE a.board_id = b.id AND a.user_id = b.user_id AND a.type = 'image' AND a.asset_category != 'reference') AS image_count,
         (SELECT COUNT(*) FROM assets a WHERE a.board_id = b.id AND a.user_id = b.user_id AND a.type = 'video') AS video_count,
         (SELECT a.url FROM assets a WHERE a.board_id = b.id AND a.user_id = b.user_id AND a.type = 'image' ORDER BY a.created_at DESC LIMIT 1) AS preview_url
       FROM boards b
       WHERE b.id = ? AND b.user_id = ?`,
    )
    .get(boardId, userId) as Record<string, unknown> | undefined;

  if (!row) return null;

  const projectReferences = parseJsonSafe<ProjectReference[]>(
    row.project_references_json,
    [],
  );

  return {
    id: String(row.id),
    title: String(row.title),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    falConversationId:
      typeof row.fal_conversation_id === 'string' && row.fal_conversation_id
        ? row.fal_conversation_id
        : undefined,
    lastMode: normalizeGenerationMode(row.last_mode),
    aspectRatio: normalizeAspectRatio(row.aspect_ratio),
    skillTitle:
      typeof row.skill_title === 'string' && row.skill_title
        ? row.skill_title
        : undefined,
    projectReferences,
    messages: [],
    messageCount: Number(row.message_count ?? 0),
    imageCount: Number(row.image_count ?? 0),
    videoCount: Number(row.video_count ?? 0),
    previewUrl:
      typeof row.preview_url === 'string' && row.preview_url
        ? row.preview_url
        : projectReferences[0]?.url ?? null,
  };
}

export function listBoardsByUser(userId: string): DbBoardSummary[] {
  const rows = getDb()
    .prepare(
      `SELECT
         b.id,
         b.title,
         b.fal_conversation_id,
         b.last_mode,
         b.aspect_ratio,
         b.skill_title,
         b.project_references_json,
         b.created_at,
         b.updated_at,
         (SELECT COUNT(*) FROM messages m WHERE m.board_id = b.id AND m.user_id = b.user_id) AS message_count,
         (SELECT COUNT(*) FROM assets a WHERE a.board_id = b.id AND a.user_id = b.user_id AND a.type = 'image' AND a.asset_category != 'reference') AS image_count,
         (SELECT COUNT(*) FROM assets a WHERE a.board_id = b.id AND a.user_id = b.user_id AND a.type = 'video') AS video_count,
         (SELECT a.url FROM assets a WHERE a.board_id = b.id AND a.user_id = b.user_id AND a.type = 'image' ORDER BY a.created_at DESC LIMIT 1) AS preview_url
       FROM boards b
       WHERE b.user_id = ?
       ORDER BY b.updated_at DESC`,
    )
    .all(userId) as Array<Record<string, unknown>>;

  return rows.map((row) => {
    const projectReferences = parseJsonSafe<ProjectReference[]>(
      row.project_references_json,
      [],
    );
    return {
      id: String(row.id),
      title: String(row.title),
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
      falConversationId:
        typeof row.fal_conversation_id === 'string' && row.fal_conversation_id
          ? row.fal_conversation_id
          : undefined,
      lastMode: normalizeGenerationMode(row.last_mode),
      aspectRatio: normalizeAspectRatio(row.aspect_ratio),
      skillTitle:
        typeof row.skill_title === 'string' && row.skill_title
          ? row.skill_title
          : undefined,
      projectReferences,
      messages: [],
      messageCount: Number(row.message_count ?? 0),
      imageCount: Number(row.image_count ?? 0),
      videoCount: Number(row.video_count ?? 0),
      previewUrl:
        typeof row.preview_url === 'string' && row.preview_url
          ? row.preview_url
          : projectReferences[0]?.url ?? null,
    };
  });
}

export function updateBoardForUser(
  boardId: string,
  userId: string,
  patch: {
    title?: string;
    falConversationId?: string;
    lastMode?: GenerationMode;
    aspectRatio?: AspectRatioOption;
    projectReferences?: ProjectReference[];
    updatedAt?: number;
  },
): DbBoardSummary | null {
  const existing = getBoardForUser(boardId, userId);
  if (!existing) return null;

  const nextTitle =
    typeof patch.title === 'string' && patch.title.trim()
      ? patch.title.trim().slice(0, 80)
      : existing.title;
  const nextFalConvId =
    typeof patch.falConversationId === 'string' && patch.falConversationId.trim()
      ? patch.falConversationId.trim()
      : existing.falConversationId ?? null;
  const nextMode = patch.lastMode
    ? normalizeGenerationMode(patch.lastMode)
    : existing.lastMode;
  const nextRatio = patch.aspectRatio
    ? normalizeAspectRatio(patch.aspectRatio)
    : existing.aspectRatio ?? '16:9';
  const nextRefs = patch.projectReferences ?? existing.projectReferences ?? [];
  const nextUpdatedAt = patch.updatedAt ?? Date.now();

  getDb()
    .prepare(
      `UPDATE boards
       SET title = ?,
           fal_conversation_id = ?,
           last_mode = ?,
           aspect_ratio = ?,
           project_references_json = ?,
           updated_at = ?
       WHERE id = ? AND user_id = ?`,
    )
    .run(
      nextTitle,
      nextFalConvId,
      nextMode,
      nextRatio,
      JSON.stringify(nextRefs),
      nextUpdatedAt,
      boardId,
      userId,
    );

  return getBoardForUser(boardId, userId);
}

export function deleteBoardForUser(boardId: string, userId: string): boolean {
  const result = getDb()
    .prepare('DELETE FROM boards WHERE id = ? AND user_id = ?')
    .run(boardId, userId);
  return Number(result.changes) > 0;
}

export function deleteAllBoardsForUser(userId: string): number {
  const result = getDb()
    .prepare('DELETE FROM boards WHERE user_id = ?')
    .run(userId);
  return Number(result.changes);
}

export function upsertMessageForBoard(params: {
  id: string;
  boardId: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt?: number;
  metadata?: Omit<ChatMessage, 'id' | 'role' | 'content' | 'createdAt'>;
}): void {
  const createdAt = params.createdAt ?? Date.now();
  const metadataJson = JSON.stringify(params.metadata ?? {});

  getDb()
    .prepare(
      `INSERT INTO messages (id, board_id, user_id, role, content, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         content = excluded.content,
         metadata_json = excluded.metadata_json
       WHERE messages.user_id = excluded.user_id AND messages.board_id = excluded.board_id`,
    )
    .run(
      params.id,
      params.boardId,
      params.userId,
      params.role,
      params.content,
      metadataJson,
      createdAt,
    );
}

export function listMessagesForBoard(
  boardId: string,
  userId: string,
): ChatMessage[] {
  const rows = getDb()
    .prepare(
      `SELECT id, role, content, metadata_json, created_at
       FROM messages
       WHERE board_id = ? AND user_id = ?
       ORDER BY created_at ASC`,
    )
    .all(boardId, userId) as Array<Record<string, unknown>>;

  return rows.map((row) => {
    const meta = parseJsonSafe<Partial<ChatMessage>>(row.metadata_json, {});
    return {
      ...meta,
      id: String(row.id),
      role: row.role === 'user' ? 'user' : 'assistant',
      content: String(row.content ?? ''),
      mode: normalizeGenerationMode(meta.mode),
      aspectRatio: meta.aspectRatio
        ? normalizeAspectRatio(meta.aspectRatio)
        : undefined,
      createdAt: Number(row.created_at),
    };
  });
}

export function upsertAssetForUser(params: {
  id: string;
  boardId: string;
  userId: string;
  messageId?: string;
  type: 'image' | 'video';
  url: string;
  mimeType?: string;
  artifactId?: string;
  prompt: string;
  status?: DbAssetRecord['status'];
  aspectRatio?: AspectRatioOption;
  width?: number;
  height?: number;
  duration?: number;
  model?: string;
  assetCategory?: 'generated' | 'intermediate' | 'reference';
  isSaved?: boolean;
  createdAt?: number;
}): void {
  const createdAt = params.createdAt ?? Date.now();
  const aspectRatio = normalizeAspectRatio(params.aspectRatio);
  const status = params.status || 'completed';
  const category = params.assetCategory || 'generated';

  getDb()
    .prepare(
      `INSERT INTO assets (
         id, board_id, user_id, message_id, type, url, mime_type, artifact_id,
         prompt, status, aspect_ratio, width, height, duration, model,
         asset_category, is_saved, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         url = excluded.url,
         mime_type = COALESCE(excluded.mime_type, assets.mime_type),
         status = excluded.status,
         width = COALESCE(excluded.width, assets.width),
         height = COALESCE(excluded.height, assets.height),
         duration = COALESCE(excluded.duration, assets.duration),
         model = COALESCE(excluded.model, assets.model),
         asset_category = excluded.asset_category
       WHERE assets.user_id = excluded.user_id`,
    )
    .run(
      params.id,
      params.boardId,
      params.userId,
      params.messageId ?? null,
      params.type === 'video' ? 'video' : 'image',
      params.url,
      params.mimeType ?? (params.type === 'video' ? 'video/mp4' : 'image/png'),
      params.artifactId ?? '',
      params.prompt,
      status,
      aspectRatio,
      typeof params.width === 'number' ? params.width : null,
      typeof params.height === 'number' ? params.height : null,
      typeof params.duration === 'number' ? params.duration : null,
      params.model ?? null,
      category,
      params.isSaved ? 1 : 0,
      createdAt,
    );
}

export function listAssetsForUser(
  userId: string,
  filters?: {
    type?: 'image' | 'video';
    boardId?: string;
    savedOnly?: boolean;
    q?: string;
  },
): DbAssetRecord[] {
  const clauses: string[] = ['a.user_id = ?'];
  const values: Array<string | number> = [userId];

  if (filters?.type === 'image' || filters?.type === 'video') {
    clauses.push('a.type = ?');
    values.push(filters.type);
  }
  if (filters?.boardId) {
    clauses.push('a.board_id = ?');
    values.push(filters.boardId);
  }
  if (filters?.savedOnly) {
    clauses.push('a.is_saved = 1');
  }
  if (filters?.q && filters.q.trim()) {
    const q = `%${filters.q.trim().toLowerCase()}%`;
    clauses.push(
      '(LOWER(a.prompt) LIKE ? OR LOWER(COALESCE(a.model, "")) LIKE ? OR LOWER(b.title) LIKE ?)',
    );
    values.push(q, q, q);
  }

  const sql = `
    SELECT
      a.id,
      a.board_id,
      b.title AS board_title,
      a.message_id,
      a.type,
      a.url,
      a.mime_type,
      a.artifact_id,
      a.prompt,
      a.status,
      a.aspect_ratio,
      a.width,
      a.height,
      a.duration,
      a.model,
      a.asset_category,
      a.is_saved,
      a.created_at
    FROM assets a
    INNER JOIN boards b ON b.id = a.board_id AND b.user_id = a.user_id
    WHERE ${clauses.join(' AND ')}
    ORDER BY a.created_at DESC
  `;

  const rows = getDb()
    .prepare(sql)
    .all(...values) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    id: String(row.id),
    artifactId: String(row.artifact_id ?? ''),
    type: row.type === 'video' ? 'video' : 'image',
    url: String(row.url),
    mimeType: String(
      row.mime_type || (row.type === 'video' ? 'video/mp4' : 'image/png'),
    ),
    role: 'primary',
    prompt: String(row.prompt ?? ''),
    conversationId: String(row.board_id),
    boardId: String(row.board_id),
    boardTitle: String(row.board_title ?? ''),
    projectTitle: String(row.board_title ?? ''),
    messageId: String(row.message_id ?? ''),
    createdAt: Number(row.created_at),
    width: typeof row.width === 'number' ? row.width : undefined,
    height: typeof row.height === 'number' ? row.height : undefined,
    duration: typeof row.duration === 'number' ? row.duration : undefined,
    model: typeof row.model === 'string' ? row.model : undefined,
    aspectRatio: normalizeAspectRatio(row.aspect_ratio),
    status: (typeof row.status === 'string'
      ? row.status
      : 'completed') as DbAssetRecord['status'],
    assetCategory:
      row.asset_category === 'intermediate' || row.asset_category === 'reference'
        ? row.asset_category
        : 'generated',
    isSaved: Number(row.is_saved ?? 0) === 1,
  }));
}

export function toggleAssetSavedForUser(
  assetId: string,
  userId: string,
  isSaved?: boolean,
): { found: boolean; isSaved: boolean } {
  const existing = getDb()
    .prepare('SELECT id, is_saved FROM assets WHERE id = ? AND user_id = ?')
    .get(assetId, userId) as { id: string; is_saved: number } | undefined;

  if (!existing) {
    return { found: false, isSaved: false };
  }

  const nextSaved =
    typeof isSaved === 'boolean' ? isSaved : Number(existing.is_saved) !== 1;
  getDb()
    .prepare('UPDATE assets SET is_saved = ? WHERE id = ? AND user_id = ?')
    .run(nextSaved ? 1 : 0, assetId, userId);

  return { found: true, isSaved: nextSaved };
}

export function deleteAssetForUser(assetId: string, userId: string): boolean {
  const db = getDb();
  const existing = db
    .prepare('SELECT id, board_id, message_id, url FROM assets WHERE id = ? AND user_id = ?')
    .get(assetId, userId) as
    | { id: string; board_id: string; message_id: string | null; url: string }
    | undefined;

  if (!existing) return false;

  const del = db
    .prepare('DELETE FROM assets WHERE id = ? AND user_id = ?')
    .run(assetId, userId);

  // Also strip the deleted URL from the parent message metadata JSON if present
  if (existing.message_id) {
    const msgRow = db
      .prepare(
        'SELECT metadata_json FROM messages WHERE id = ? AND board_id = ? AND user_id = ?',
      )
      .get(existing.message_id, existing.board_id, userId) as
      | { metadata_json: string }
      | undefined;
    if (msgRow?.metadata_json) {
      const meta = parseJsonSafe<Partial<ChatMessage>>(msgRow.metadata_json, {});
      let changed = false;
      if (Array.isArray(meta.media)) {
        const filtered = meta.media.filter((m) => m.url !== existing.url);
        if (filtered.length !== meta.media.length) {
          meta.media = filtered;
          changed = true;
        }
      }
      if (Array.isArray(meta.intermediateMedia)) {
        const filtered = meta.intermediateMedia.filter(
          (m) => m.url !== existing.url,
        );
        if (filtered.length !== meta.intermediateMedia.length) {
          meta.intermediateMedia = filtered;
          changed = true;
        }
      }
      if (changed) {
        db.prepare(
          'UPDATE messages SET metadata_json = ? WHERE id = ? AND board_id = ? AND user_id = ?',
        ).run(
          JSON.stringify(meta),
          existing.message_id,
          existing.board_id,
          userId,
        );
      }
    }
  }

  if (existing.url.startsWith('/api/media/local/')) {
    const localId = existing.url.slice('/api/media/local/'.length).split('?')[0];
    if (localId && /^[A-Za-z0-9_-]+$/.test(localId)) {
      db.prepare('DELETE FROM local_media WHERE id = ? AND user_id = ?').run(
        localId,
        userId,
      );
    }
  }

  return Number(del.changes) > 0;
}

export interface LocalMediaRow {
  id: string;
  userId: string;
  boardId: string | null;
  mimeType: string;
  data: Buffer;
  byteSize: number;
  provider: string;
  model: string;
  createdAt: number;
}

export function saveLocalMediaForUser(params: {
  id?: string;
  userId: string;
  boardId?: string | null;
  mimeType: string;
  data: Buffer | Uint8Array;
  provider?: string;
  model?: string;
  createdAt?: number;
}): { id: string; url: string; byteSize: number } {
  const id = params.id ?? `lm_${crypto.randomBytes(12).toString('hex')}`;
  const bytes = Buffer.isBuffer(params.data) ? params.data : Buffer.from(params.data);
  const createdAt = params.createdAt ?? Date.now();

  getDb()
    .prepare(
      `INSERT INTO local_media (
         id, user_id, board_id, mime_type, data, byte_size, provider, model, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      params.userId,
      params.boardId ?? null,
      params.mimeType,
      bytes,
      bytes.byteLength,
      params.provider ?? 'pollinations',
      params.model ?? 'flux',
      createdAt,
    );

  return {
    id,
    url: `/api/media/local/${id}`,
    byteSize: bytes.byteLength,
  };
}

export function getLocalMediaForUser(
  id: string,
  userId: string,
): LocalMediaRow | null {
  const row = getDb()
    .prepare(
      `SELECT id, user_id, board_id, mime_type, data, byte_size, provider, model, created_at
       FROM local_media
       WHERE id = ? AND user_id = ?`,
    )
    .get(id, userId) as Record<string, unknown> | undefined;

  if (!row) return null;
  const rawData = row.data;
  const data = Buffer.isBuffer(rawData)
    ? rawData
    : rawData instanceof Uint8Array
      ? Buffer.from(rawData.buffer, rawData.byteOffset, rawData.byteLength)
      : Buffer.alloc(0);

  return {
    id: String(row.id),
    userId: String(row.user_id),
    boardId: typeof row.board_id === 'string' ? row.board_id : null,
    mimeType: String(row.mime_type || 'image/png'),
    data,
    byteSize: Number(row.byte_size ?? data.byteLength),
    provider: String(row.provider || 'pollinations'),
    model: String(row.model || 'flux'),
    createdAt: Number(row.created_at),
  };
}
