import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import type {
  AppSettings,
  BootstrapPayload,
  Character,
  CharacterDraft,
  Chat,
  ChatBundle,
  ChatMessage,
  ChatSummary,
  CreateChatInput,
  GameState,
  Memory,
  MemoryDraft,
  MessageMeta,
  ModelConfig,
  ModelConfigInput,
  Persona,
  PersonaDraft,
  PromptPreset,
  Worldbook,
  WorldbookDraft,
  WorldbookEntry,
  WorldbookEntryDraft,
  WorldbookSummary,
} from '../shared/types';
import { DEFAULT_SETTINGS, APP_VERSION, EMPTY_STATE } from '../shared/constants';
import { createDefaultPresets, createFullPreset, createLitePreset } from '../shared/promptPresets';
import { getPaths } from './paths';
import { decryptSecret, encryptSecret, hasStoredSecret } from './secrets';

let db: Database.Database | null = null;

const now = () => Date.now();
const uid = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function json(value: unknown): string {
  return JSON.stringify(value ?? null);
}

export function initDatabase(): Database.Database {
  if (db) return db;
  const paths = getPaths();
  db = new Database(paths.db);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  migrate(db);
  seed(db);
  return db;
}

export function getDb(): Database.Database {
  if (!db) return initDatabase();
  return db;
}

export function closeDatabase(): void {
  db?.close();
  db = null;
}

function migrate(database: Database.Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS characters (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      avatar_path TEXT,
      worldbook_id TEXT,
      default_model_id TEXT,
      data_json TEXT NOT NULL,
      card_json TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS personas (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      data_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS worldbooks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'native',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS worldbook_entries (
      id TEXT PRIMARY KEY,
      worldbook_id TEXT NOT NULL REFERENCES worldbooks(id) ON DELETE CASCADE,
      keywords_json TEXT NOT NULL DEFAULT '[]',
      secondary_keywords_json TEXT NOT NULL DEFAULT '[]',
      priority INTEGER NOT NULL DEFAULT 50,
      position TEXT NOT NULL DEFAULT 'before_char',
      constant INTEGER NOT NULL DEFAULT 0,
      content TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      case_sensitive INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_wb_entries_book ON worldbook_entries(worldbook_id, sort_order);

    CREATE TABLE IF NOT EXISTS model_configs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      provider TEXT NOT NULL,
      base_url TEXT NOT NULL,
      api_key_encrypted TEXT,
      model TEXT NOT NULL,
      context_length INTEGER NOT NULL DEFAULT 8192,
      temperature REAL NOT NULL DEFAULT 0.85,
      top_p REAL NOT NULL DEFAULT 0.9,
      repeat_penalty REAL NOT NULL DEFAULT 1.08,
      max_tokens INTEGER NOT NULL DEFAULT 1024,
      num_ctx INTEGER NOT NULL DEFAULT 8192,
      last_test_json TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS prompt_presets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      target TEXT NOT NULL DEFAULT 'custom',
      is_builtin INTEGER NOT NULL DEFAULT 0,
      max_world_entries INTEGER NOT NULL DEFAULT 5,
      data_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
      persona_id TEXT REFERENCES personas(id) ON DELETE SET NULL,
      model_id TEXT REFERENCES model_configs(id) ON DELETE SET NULL,
      preset_id TEXT,
      scene TEXT NOT NULL DEFAULT '',
      active_leaf_id TEXT,
      branch_of_chat_id TEXT,
      branch_from_message_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_chats_updated ON chats(updated_at DESC);

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      parent_id TEXT,
      role TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      meta_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_messages_chat ON messages(chat_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_messages_parent ON messages(parent_id);

    CREATE TABLE IF NOT EXISTS chat_states (
      chat_id TEXT PRIMARY KEY REFERENCES chats(id) ON DELETE CASCADE,
      data_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      content TEXT NOT NULL,
      importance INTEGER NOT NULL DEFAULT 3,
      pinned INTEGER NOT NULL DEFAULT 0,
      turn INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_memories_chat ON memories(chat_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS skills (
      id TEXT PRIMARY KEY,
      character_id TEXT,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      when_to_use TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      tags_json TEXT NOT NULL DEFAULT '[]',
      enabled INTEGER NOT NULL DEFAULT 1,
      current_version INTEGER NOT NULL DEFAULT 1,
      source TEXT NOT NULL DEFAULT 'manual',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_skills_character ON skills(character_id);

    CREATE TABLE IF NOT EXISTS skill_versions (
      id TEXT PRIMARY KEY,
      skill_id TEXT NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
      version INTEGER NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_skill_versions ON skill_versions(skill_id, version DESC);

    CREATE TABLE IF NOT EXISTS skill_bindings (
      character_id TEXT NOT NULL,
      skill_id TEXT NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
      enabled INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (character_id, skill_id)
    );

    CREATE TABLE IF NOT EXISTS skill_drafts (
      id TEXT PRIMARY KEY,
      task_id TEXT,
      character_id TEXT,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      when_to_use TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      diff_of TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_skill_drafts_status ON skill_drafts(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS skill_tasks (
      id TEXT PRIMARY KEY,
      character_id TEXT,
      source_name TEXT NOT NULL,
      source_chars INTEGER NOT NULL DEFAULT 0,
      model_id TEXT,
      stage TEXT NOT NULL DEFAULT 'queued',
      status TEXT NOT NULL DEFAULT 'pending',
      chunk_total INTEGER NOT NULL DEFAULT 0,
      chunk_done INTEGER NOT NULL DEFAULT 0,
      chunks_json TEXT NOT NULL DEFAULT '[]',
      error TEXT,
      draft_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  // 1.1 settings migration: existing users keep their current look and never
  // see the first-run onboarding again; a fresh install has no row at all.
  const existing = database.prepare('SELECT value_json FROM settings WHERE key = ?').get('app') as
    | { value_json: string }
    | undefined;
  if (existing) {
    const parsed = parseJson<Partial<Omit<AppSettings, 'theme'>> & { theme?: string }>(
      existing.value_json,
      {},
    );
    const uiModeMissing = parsed.uiMode === undefined;
    const legacyTheme = parsed.theme === 'dark' || parsed.theme === 'light';
    if (uiModeMissing || legacyTheme) {
      const theme = (
        parsed.theme === 'light' ? 'paper' : parsed.theme === 'dark' ? 'deepSpace' : parsed.theme
      ) as AppSettings['theme'];
      writeSettings({
        ...DEFAULT_SETTINGS,
        ...parsed,
        theme: theme ?? DEFAULT_SETTINGS.theme,
        uiMode: parsed.uiMode ?? 'detailed',
        onboardingDone: parsed.onboardingDone ?? true,
      });
    }
  }

}

/**
 * First run is intentionally empty: no characters, chats, worldbooks, personas,
 * models or skills. Only the built-in prompt presets are written, because the
 * prompt builder needs a valid preset before the user creates one.
 */
function seed(database: Database.Database): void {
  const seeded = database.prepare('SELECT value FROM meta WHERE key = ?').get('seeded_v1') as
    | { value: string }
    | undefined;
  if (seeded) return;

  const transaction = database.transaction(() => {
    const presetCount = database.prepare('SELECT COUNT(*) AS count FROM prompt_presets').get() as {
      count: number;
    };
    if (!presetCount.count) {
      for (const preset of createDefaultPresets()) savePresetInternal(preset);
    }
    database.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run('seeded_v1', '1');
  });
  transaction();
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function getSettings(): AppSettings {
  const database = getDb();
  const row = database.prepare('SELECT value_json FROM settings WHERE key = ?').get('app') as
    | { value_json: string }
    | undefined;
  return { ...DEFAULT_SETTINGS, ...parseJson<Partial<AppSettings>>(row?.value_json, {}) };
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const next = { ...getSettings(), ...patch };
  writeSettings(next);
  return next;
}

function writeSettings(settings: AppSettings): void {
  getDb()
    .prepare(
      'INSERT INTO settings (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json',
    )
    .run('app', json(settings));
}

// ---------------------------------------------------------------------------
// Characters
// ---------------------------------------------------------------------------

function characterDefaults(): Omit<Character, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name: '新角色',
    age: '',
    identity: '',
    appearance: '',
    personality: '',
    speechStyle: '',
    background: '',
    scenario: '',
    currentGoal: '',
    secret: '',
    taboos: '',
    relation: '',
    examples: '',
    greeting: '',
    altGreetings: [],
    systemPrompt: '',
    creatorNotes: '',
    tags: [],
    defaultState: null,
    worldbookId: null,
    defaultModelId: null,
    avatarPath: null,
    sourceFormat: 'native',
    cardJson: undefined,
  };
}

function insertCharacterInternal(character: Character, card: unknown): void {
  const data = { ...character };
  delete (data as any).cardJson;
  getDb()
    .prepare(
      `INSERT INTO characters (id, name, avatar_path, worldbook_id, default_model_id, data_json, card_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      character.id,
      character.name,
      character.avatarPath,
      character.worldbookId,
      character.defaultModelId,
      json(data),
      card ? json(card) : null,
      character.createdAt,
      character.updatedAt,
    );
}

function rowToCharacter(row: any, includeCard = false): Character {
  const data = parseJson<Partial<Character>>(row.data_json, {});
  return {
    ...characterDefaults(),
    ...data,
    id: row.id,
    name: row.name,
    avatarPath: row.avatar_path ?? data.avatarPath ?? null,
    worldbookId: row.worldbook_id ?? data.worldbookId ?? null,
    defaultModelId: row.default_model_id ?? data.defaultModelId ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    cardJson: includeCard ? parseJson(row.card_json, undefined) : undefined,
  };
}

export function listCharacters(): Character[] {
  const rows = getDb().prepare('SELECT * FROM characters ORDER BY updated_at DESC').all();
  return rows.map((row) => rowToCharacter(row));
}

export function getCharacter(id: string): Character | null {
  const row = getDb().prepare('SELECT * FROM characters WHERE id = ?').get(id);
  return row ? rowToCharacter(row, true) : null;
}

export function createCharacter(draft: CharacterDraft, card?: unknown): Character {
  const timestamp = now();
  const character: Character = {
    ...characterDefaults(),
    ...draft,
    id: draft.id ?? uid('char'),
    createdAt: timestamp,
    updatedAt: timestamp,
    cardJson: card,
  };
  insertCharacterInternal(character, card);
  updateSettings({ activeCharacterId: character.id });
  return getCharacter(character.id)!;
}

export function updateCharacter(id: string, patch: Partial<CharacterDraft>): Character {
  const existing = getCharacter(id);
  if (!existing) throw new Error('角色不存在');
  const merged: Character = {
    ...existing,
    ...patch,
    id,
    updatedAt: now(),
  };
  const data = { ...merged };
  delete (data as any).cardJson;
  getDb()
    .prepare(
      `UPDATE characters SET name = ?, avatar_path = ?, worldbook_id = ?, default_model_id = ?, data_json = ?, card_json = ?, updated_at = ? WHERE id = ?`,
    )
    .run(
      merged.name,
      merged.avatarPath,
      merged.worldbookId,
      merged.defaultModelId,
      json(data),
      patch.cardJson !== undefined ? json(patch.cardJson) : existing.cardJson ? json(existing.cardJson) : null,
      merged.updatedAt,
      id,
    );
  return getCharacter(id)!;
}

export function deleteCharacter(id: string): void {
  getDb().prepare('DELETE FROM characters WHERE id = ?').run(id);
  const settings = getSettings();
  if (settings.activeCharacterId === id) {
    const next = listCharacters()[0];
    updateSettings({ activeCharacterId: next?.id ?? null });
  }
}

export function duplicateCharacter(id: string): Character {
  const source = getCharacter(id);
  if (!source) throw new Error('角色不存在');
  const draft: CharacterDraft = {
    ...source,
    name: `${source.name} 副本`,
  };
  return createCharacter(draft, source.cardJson);
}

export function setCharacterAvatar(id: string, avatarPath: string | null): Character {
  return updateCharacter(id, { avatarPath });
}

// ---------------------------------------------------------------------------
// Personas
// ---------------------------------------------------------------------------

function personaDefaults(): Omit<Persona, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name: '新旅人',
    identity: '',
    appearance: '',
    relation: '',
    knownInfo: '',
    taboos: '',
    isDefault: false,
  };
}

function insertPersonaInternal(persona: Persona): void {
  const data = { ...persona };
  getDb()
    .prepare(
      `INSERT INTO personas (id, name, is_default, data_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(persona.id, persona.name, persona.isDefault ? 1 : 0, json(data), persona.createdAt, persona.updatedAt);
}

function rowToPersona(row: any): Persona {
  const data = parseJson<Partial<Persona>>(row.data_json, {});
  return {
    ...personaDefaults(),
    ...data,
    id: row.id,
    name: row.name,
    isDefault: row.is_default === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listPersonas(): Persona[] {
  return getDb()
    .prepare('SELECT * FROM personas ORDER BY is_default DESC, updated_at DESC')
    .all()
    .map(rowToPersona);
}

export function getPersona(id: string | null | undefined): Persona | null {
  if (!id) return null;
  const row = getDb().prepare('SELECT * FROM personas WHERE id = ?').get(id);
  return row ? rowToPersona(row) : null;
}

export function createPersona(draft: PersonaDraft): Persona {
  const timestamp = now();
  const persona: Persona = {
    ...personaDefaults(),
    ...draft,
    id: draft.id ?? uid('persona'),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  if (persona.isDefault) {
    getDb().prepare('UPDATE personas SET is_default = 0').run();
  }
  insertPersonaInternal(persona);
  updateSettings({ activePersonaId: persona.id });
  return getPersona(persona.id)!;
}

export function updatePersona(id: string, patch: Partial<PersonaDraft>): Persona {
  const existing = getPersona(id);
  if (!existing) throw new Error('用户人设不存在');
  const merged: Persona = { ...existing, ...patch, id, updatedAt: now() };
  if (merged.isDefault && !existing.isDefault) {
    getDb().prepare('UPDATE personas SET is_default = 0').run();
  }
  getDb()
    .prepare('UPDATE personas SET name = ?, is_default = ?, data_json = ?, updated_at = ? WHERE id = ?')
    .run(merged.name, merged.isDefault ? 1 : 0, json(merged), merged.updatedAt, id);
  return getPersona(id)!;
}

export function deletePersona(id: string): void {
  getDb().prepare('DELETE FROM personas WHERE id = ?').run(id);
  const settings = getSettings();
  if (settings.activePersonaId === id) updateSettings({ activePersonaId: listPersonas()[0]?.id ?? null });
}

// ---------------------------------------------------------------------------
// Worldbooks
// ---------------------------------------------------------------------------

function rowToWorldbookSummary(row: any): WorldbookSummary {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    source: row.source ?? 'native',
    entryCount: Number(row.entry_count ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToWorldbookEntry(row: any): WorldbookEntry {
  return {
    id: row.id,
    worldbookId: row.worldbook_id,
    keywords: parseJson<string[]>(row.keywords_json, []),
    secondaryKeywords: parseJson<string[]>(row.secondary_keywords_json, []),
    priority: Number(row.priority ?? 50),
    position: row.position ?? 'before_char',
    constant: row.constant === 1,
    content: row.content ?? '',
    enabled: row.enabled === 1,
    order: Number(row.sort_order ?? 0),
    caseSensitive: row.case_sensitive === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listWorldbooks(): WorldbookSummary[] {
  return getDb()
    .prepare(
      `SELECT w.*, (SELECT COUNT(*) FROM worldbook_entries e WHERE e.worldbook_id = w.id) AS entry_count
       FROM worldbooks w ORDER BY w.updated_at DESC`,
    )
    .all()
    .map(rowToWorldbookSummary);
}

export function getWorldbook(id: string): Worldbook | null {
  const row = getDb().prepare('SELECT * FROM worldbooks WHERE id = ?').get(id) as any;
  if (!row) return null;
  const entries = getDb()
    .prepare('SELECT * FROM worldbook_entries WHERE worldbook_id = ? ORDER BY sort_order ASC, created_at ASC')
    .all(id)
    .map(rowToWorldbookEntry);
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    source: row.source ?? 'native',
    entries,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function insertWorldbookInternal(book: Worldbook, entries: Array<Partial<WorldbookEntry>>): void {
  const database = getDb();
  database
    .prepare(
      'INSERT INTO worldbooks (id, name, description, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run(book.id, book.name, book.description, book.source, book.createdAt, book.updatedAt);
  entries.forEach((entry, index) => {
    const id = entry.id ?? uid('wb-entry');
    const timestamp = now();
    database
      .prepare(
        `INSERT INTO worldbook_entries
         (id, worldbook_id, keywords_json, secondary_keywords_json, priority, position, constant, content, enabled, sort_order, case_sensitive, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        book.id,
        json(entry.keywords ?? []),
        json(entry.secondaryKeywords ?? []),
        entry.priority ?? 50,
        entry.position ?? 'before_char',
        entry.constant ? 1 : 0,
        entry.content ?? '',
        entry.enabled === false ? 0 : 1,
        entry.order ?? index,
        entry.caseSensitive ? 1 : 0,
        entry.createdAt ?? timestamp,
        entry.updatedAt ?? timestamp,
      );
  });
}

export function createWorldbook(draft: WorldbookDraft, entries: Array<Partial<WorldbookEntry>> = []): Worldbook {
  const timestamp = now();
  const book: Worldbook = {
    id: draft.id ?? uid('worldbook'),
    name: draft.name || '未命名世界书',
    description: draft.description ?? '',
    source: 'native',
    entries: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  insertWorldbookInternal(book, entries);
  return getWorldbook(book.id)!;
}

export function createImportedWorldbook(
  name: string,
  description: string,
  entries: Array<Partial<WorldbookEntry>>,
): Worldbook {
  const timestamp = now();
  const book: Worldbook = {
    id: uid('worldbook'),
    name: name || '导入的世界书',
    description,
    source: 'sillytavern',
    entries: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  insertWorldbookInternal(book, entries);
  return getWorldbook(book.id)!;
}

export function updateWorldbook(id: string, patch: Partial<WorldbookDraft>): Worldbook {
  const existing = getWorldbook(id);
  if (!existing) throw new Error('世界书不存在');
  getDb()
    .prepare('UPDATE worldbooks SET name = ?, description = ?, updated_at = ? WHERE id = ?')
    .run(patch.name ?? existing.name, patch.description ?? existing.description, now(), id);
  return getWorldbook(id)!;
}

export function deleteWorldbook(id: string): void {
  const database = getDb();
  database.prepare('DELETE FROM worldbooks WHERE id = ?').run(id);
  // Characters store the binding inside data_json.
  const rows = database.prepare("SELECT * FROM characters WHERE worldbook_id = ?").all(id) as any[];
  for (const row of rows) {
    const data = parseJson<Partial<Character>>(row.data_json, {});
    data.worldbookId = null;
    database
      .prepare('UPDATE characters SET worldbook_id = NULL, data_json = ? WHERE id = ?')
      .run(json(data), row.id);
  }
}

export function upsertWorldbookEntry(
  worldbookId: string,
  draft: WorldbookEntryDraft,
): WorldbookEntry {
  const database = getDb();
  const existing = draft.id
    ? (database.prepare('SELECT * FROM worldbook_entries WHERE id = ? AND worldbook_id = ?').get(draft.id, worldbookId) as any)
    : null;
  const timestamp = now();
  if (existing) {
    database
      .prepare(
        `UPDATE worldbook_entries SET keywords_json = ?, secondary_keywords_json = ?, priority = ?, position = ?,
         constant = ?, content = ?, enabled = ?, sort_order = ?, case_sensitive = ?, updated_at = ? WHERE id = ?`,
      )
      .run(
        json(draft.keywords),
        json(draft.secondaryKeywords),
        draft.priority,
        draft.position,
        draft.constant ? 1 : 0,
        draft.content,
        draft.enabled ? 1 : 0,
        draft.order,
        draft.caseSensitive ? 1 : 0,
        timestamp,
        draft.id,
      );
    database.prepare('UPDATE worldbooks SET updated_at = ? WHERE id = ?').run(timestamp, worldbookId);
    return rowToWorldbookEntry(
      database.prepare('SELECT * FROM worldbook_entries WHERE id = ?').get(draft.id),
    );
  }
  const id = uid('wb-entry');
  const maxOrder = database
    .prepare('SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM worldbook_entries WHERE worldbook_id = ?')
    .get(worldbookId) as { max_order: number };
  const order = Number.isFinite(draft.order) && draft.order > 0 ? draft.order : maxOrder.max_order + 1;
  database
    .prepare(
      `INSERT INTO worldbook_entries
       (id, worldbook_id, keywords_json, secondary_keywords_json, priority, position, constant, content, enabled, sort_order, case_sensitive, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      worldbookId,
      json(draft.keywords),
      json(draft.secondaryKeywords),
      draft.priority,
      draft.position,
      draft.constant ? 1 : 0,
      draft.content,
      draft.enabled ? 1 : 0,
      order,
      draft.caseSensitive ? 1 : 0,
      timestamp,
      timestamp,
    );
  database.prepare('UPDATE worldbooks SET updated_at = ? WHERE id = ?').run(timestamp, worldbookId);
  return rowToWorldbookEntry(
    database.prepare('SELECT * FROM worldbook_entries WHERE id = ?').get(id),
  );
}

export function deleteWorldbookEntry(worldbookId: string, entryId: string): void {
  getDb()
    .prepare('DELETE FROM worldbook_entries WHERE id = ? AND worldbook_id = ?')
    .run(entryId, worldbookId);
  getDb().prepare('UPDATE worldbooks SET updated_at = ? WHERE id = ?').run(now(), worldbookId);
}

export function getWorldbookEntries(worldbookId: string | null): WorldbookEntry[] {
  if (!worldbookId) return [];
  return getDb()
    .prepare('SELECT * FROM worldbook_entries WHERE worldbook_id = ? ORDER BY sort_order ASC')
    .all(worldbookId)
    .map(rowToWorldbookEntry);
}

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------

function rowToModel(row: any): ModelConfig {
  return {
    id: row.id,
    name: row.name,
    provider: row.provider === 'ollama' ? 'ollama' : 'openai',
    baseUrl: row.base_url,
    model: row.model,
    hasApiKey: hasStoredSecret(row.api_key_encrypted),
    contextLength: Number(row.context_length ?? 8192),
    temperature: Number(row.temperature ?? 0.85),
    topP: Number(row.top_p ?? 0.9),
    repeatPenalty: Number(row.repeat_penalty ?? 1.08),
    maxTokens: Number(row.max_tokens ?? 1024),
    numCtx: Number(row.num_ctx ?? 8192),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastTest: parseJson(row.last_test_json, null),
  };
}

function insertModelInternal(model: ModelConfig, encryptedKey: string): void {
  getDb()
    .prepare(
      `INSERT INTO model_configs
       (id, name, provider, base_url, api_key_encrypted, model, context_length, temperature, top_p, repeat_penalty, max_tokens, num_ctx, last_test_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      model.id,
      model.name,
      model.provider,
      model.baseUrl,
      encryptedKey || null,
      model.model,
      model.contextLength,
      model.temperature,
      model.topP,
      model.repeatPenalty,
      model.maxTokens,
      model.numCtx,
      model.lastTest ? json(model.lastTest) : null,
      model.createdAt,
      model.updatedAt,
    );
}

export function listModels(): ModelConfig[] {
  return getDb().prepare('SELECT * FROM model_configs ORDER BY created_at ASC').all().map(rowToModel);
}

export function getModel(id: string | null | undefined): ModelConfig | null {
  if (!id) return null;
  const row = getDb().prepare('SELECT * FROM model_configs WHERE id = ?').get(id);
  return row ? rowToModel(row) : null;
}

export function getModelSecret(id: string): string {
  const row = getDb().prepare('SELECT api_key_encrypted FROM model_configs WHERE id = ?').get(id) as
    | { api_key_encrypted: string | null }
    | undefined;
  return decryptSecret(row?.api_key_encrypted);
}

export function createModel(input: ModelConfigInput): ModelConfig {
  const timestamp = now();
  const model: ModelConfig = {
    id: uid('model'),
    name: input.name || input.model || '新模型',
    provider: input.provider,
    baseUrl: input.baseUrl,
    model: input.model,
    hasApiKey: Boolean(input.apiKey),
    contextLength: input.contextLength,
    temperature: input.temperature,
    topP: input.topP,
    repeatPenalty: input.repeatPenalty,
    maxTokens: input.maxTokens,
    numCtx: input.numCtx,
    createdAt: timestamp,
    updatedAt: timestamp,
    lastTest: null,
  };
  insertModelInternal(model, encryptSecret(input.apiKey ?? ''));
  updateSettings({ activeModelId: model.id });
  return getModel(model.id)!;
}

export function updateModel(id: string, input: Partial<ModelConfigInput>): ModelConfig {
  const existing = getModel(id);
  if (!existing) throw new Error('模型配置不存在');
  const timestamp = now();
  const keyRow = getDb().prepare('SELECT api_key_encrypted FROM model_configs WHERE id = ?').get(id) as {
    api_key_encrypted: string | null;
  };
  let encrypted = keyRow?.api_key_encrypted ?? null;
  if (input.clearApiKey) encrypted = null;
  else if (input.apiKey !== undefined && input.apiKey.trim()) encrypted = encryptSecret(input.apiKey);
  getDb()
    .prepare(
      `UPDATE model_configs SET name = ?, provider = ?, base_url = ?, api_key_encrypted = ?, model = ?,
       context_length = ?, temperature = ?, top_p = ?, repeat_penalty = ?, max_tokens = ?, num_ctx = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      input.name ?? existing.name,
      input.provider ?? existing.provider,
      input.baseUrl ?? existing.baseUrl,
      encrypted,
      input.model ?? existing.model,
      input.contextLength ?? existing.contextLength,
      input.temperature ?? existing.temperature,
      input.topP ?? existing.topP,
      input.repeatPenalty ?? existing.repeatPenalty,
      input.maxTokens ?? existing.maxTokens,
      input.numCtx ?? existing.numCtx,
      timestamp,
      id,
    );
  return getModel(id)!;
}

export function updateModelTestResult(id: string, result: ModelConfig['lastTest']): void {
  getDb().prepare('UPDATE model_configs SET last_test_json = ? WHERE id = ?').run(json(result), id);
}

export function deleteModel(id: string): void {
  getDb().prepare('DELETE FROM model_configs WHERE id = ?').run(id);
  const settings = getSettings();
  if (settings.activeModelId === id) updateSettings({ activeModelId: listModels()[0]?.id ?? null });
}

// ---------------------------------------------------------------------------
// Prompt presets
// ---------------------------------------------------------------------------

function rowToPreset(row: any): PromptPreset {
  const data = parseJson<Partial<PromptPreset>>(row.data_json, {});
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    target: (row.target ?? 'custom') as PromptPreset['target'],
    isBuiltin: row.is_builtin === 1,
    maxWorldEntries: Number(row.max_world_entries ?? 5),
    blocks: data.blocks ?? createFullPreset().blocks,
    templates: data.templates ?? createFullPreset().templates,
    updatedAt: row.updated_at,
  };
}

export function listPresets(): PromptPreset[] {
  return getDb().prepare('SELECT * FROM prompt_presets ORDER BY is_builtin DESC, updated_at DESC').all().map(rowToPreset);
}

export function getPreset(id: string | null | undefined): PromptPreset | null {
  if (!id) return null;
  const row = getDb().prepare('SELECT * FROM prompt_presets WHERE id = ?').get(id);
  return row ? rowToPreset(row) : null;
}

function savePresetInternal(preset: PromptPreset): void {
  const data = { blocks: preset.blocks, templates: preset.templates };
  getDb()
    .prepare(
      `INSERT INTO prompt_presets (id, name, description, target, is_builtin, max_world_entries, data_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description, target=excluded.target,
         max_world_entries=excluded.max_world_entries, data_json=excluded.data_json, updated_at=excluded.updated_at`,
    )
    .run(
      preset.id,
      preset.name,
      preset.description,
      preset.target,
      preset.isBuiltin ? 1 : 0,
      preset.maxWorldEntries,
      json(data),
      preset.updatedAt,
    );
}

export function savePreset(preset: PromptPreset): PromptPreset {
  const existing = getPreset(preset.id);
  const next: PromptPreset = {
    ...preset,
    // Built-in presets remain built-in only when edited in place; custom copies are not.
    isBuiltin: existing?.isBuiltin ?? false,
    updatedAt: now(),
  };
  savePresetInternal(next);
  return getPreset(next.id)!;
}

export function resetPreset(id: string): PromptPreset {
  const timestamp = now();
  const fresh = id === 'preset-ollama-lite' ? createLitePreset(timestamp) : createFullPreset(timestamp);
  savePresetInternal(fresh);
  return fresh;
}

export function createPresetFrom(id: string, name: string): PromptPreset {
  const source = getPreset(id);
  if (!source) throw new Error('提示词预设不存在');
  const fresh: PromptPreset = {
    ...JSON.parse(JSON.stringify(source)),
    id: uid('preset'),
    name: name || `${source.name} 副本`,
    isBuiltin: false,
    updatedAt: now(),
  };
  savePresetInternal(fresh);
  return fresh;
}

// ---------------------------------------------------------------------------
// Chats & messages
// ---------------------------------------------------------------------------

function rowToChat(row: any): Chat {
  return {
    id: row.id,
    title: row.title,
    characterId: row.character_id,
    personaId: row.persona_id ?? null,
    modelId: row.model_id ?? null,
    presetId: row.preset_id ?? null,
    scene: row.scene ?? '',
    activeLeafId: row.active_leaf_id ?? null,
    branchOfChatId: row.branch_of_chat_id ?? null,
    branchFromMessageId: row.branch_from_message_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToMessage(row: any): ChatMessage {
  return {
    id: row.id,
    chatId: row.chat_id,
    parentId: row.parent_id ?? null,
    role: row.role,
    content: row.content ?? '',
    createdAt: row.created_at,
    meta: parseJson<MessageMeta>(row.meta_json, {}),
  };
}

export function listChats(): ChatSummary[] {
  const rows = getDb()
    .prepare(
      `SELECT c.*,
        (SELECT COUNT(*) FROM messages m WHERE m.chat_id = c.id) AS message_count,
        (SELECT m.content FROM messages m WHERE m.chat_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
        (SELECT m.meta_json FROM messages m WHERE m.chat_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_meta
       FROM chats c ORDER BY c.updated_at DESC`,
    )
    .all() as any[];
  return rows.map((row) => {
    const lastMeta = parseJson<MessageMeta>(row.last_meta, {});
    return {
      id: row.id,
      title: row.title,
      characterId: row.character_id,
      personaId: row.persona_id ?? null,
      modelId: row.model_id ?? null,
      presetId: row.preset_id ?? null,
      scene: row.scene ?? '',
      messageCount: Number(row.message_count ?? 0),
      lastMessage: String(row.last_message ?? '')
        .replace(/\s+/g, ' ')
        .slice(0, 90),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      branchOfChatId: row.branch_of_chat_id ?? null,
      ooc: Boolean(lastMeta.ooc),
    };
  });
}

export function getChat(id: string): Chat | null {
  const row = getDb().prepare('SELECT * FROM chats WHERE id = ?').get(id);
  return row ? rowToChat(row) : null;
}

export function getPathMessages(chat: Chat): ChatMessage[] {
  const database = getDb();
  const map = new Map<string, ChatMessage>();
  let cursor = chat.activeLeafId;
  let guard = 0;
  while (cursor && guard < 5000) {
    const row = database.prepare('SELECT * FROM messages WHERE id = ? AND chat_id = ?').get(cursor, chat.id);
    if (!row) break;
    const message = rowToMessage(row);
    map.set(message.id, message);
    cursor = message.parentId;
    guard += 1;
  }
  return Array.from(map.values()).sort((a, b) => a.createdAt - b.createdAt);
}

export function getMessage(id: string): ChatMessage | null {
  const row = getDb().prepare('SELECT * FROM messages WHERE id = ?').get(id);
  return row ? rowToMessage(row) : null;
}

/** Walk parents from an arbitrary leaf (used for regenerating older branches). */
export function getPathToMessage(chatId: string, leafId: string | null): ChatMessage[] {
  if (!leafId) return [];
  const database = getDb();
  const path: ChatMessage[] = [];
  let cursor: string | null = leafId;
  let guard = 0;
  while (cursor && guard < 5000) {
    const row = database.prepare('SELECT * FROM messages WHERE id = ? AND chat_id = ?').get(cursor, chatId);
    if (!row) break;
    const message = rowToMessage(row);
    path.unshift(message);
    cursor = message.parentId;
    guard += 1;
  }
  return path;
}

export function getChatMessages(chatId: string): ChatMessage[] {
  return getDb()
    .prepare('SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at ASC')
    .all(chatId)
    .map(rowToMessage);
}

export function getChatBundle(id: string): ChatBundle {
  const chat = getChat(id);
  if (!chat) throw new Error('会话不存在');
  const character = getCharacter(chat.characterId);
  if (!character) throw new Error('角色不存在');
  const persona = getPersona(chat.personaId);
  const messages = getPathMessages(chat);
  const state = getState(id);
  const memories = listMemories(id);
  const settings = getSettings();
  const model = getModel(chat.modelId) ?? getModel(character.defaultModelId) ?? getModel(settings.activeModelId);
  const preset = resolvePreset(chat, character, model);
  return { chat, character, persona, messages, state, memories, model, preset };
}

export function resolvePreset(
  chat: Chat | null,
  character: Character | null,
  model: ModelConfig | null,
): PromptPreset | null {
  const settings = getSettings();
  const byId =
    getPreset(chat?.presetId) ??
    getPreset(settings.activePresetId) ??
    (model?.provider === 'ollama' ? getPreset('preset-ollama-lite') : getPreset('preset-deepseek-full')) ??
    listPresets()[0];
  return byId ?? null;
}

export interface CreateChatInternal extends CreateChatInput {
  greetingIndex?: number;
}

export function createChat(input: CreateChatInput): ChatBundle {
  const character = getCharacter(input.characterId);
  if (!character) throw new Error('请选择一个角色');
  const settings = getSettings();
  const personaId = input.personaId ?? settings.activePersonaId ?? listPersonas()[0]?.id ?? null;
  const modelId =
    input.modelId ?? character.defaultModelId ?? settings.activeModelId ?? listModels()[0]?.id ?? null;
  const preset = resolvePreset(null, character, getModel(modelId));
  const timestamp = now();
  const chatId = uid('chat');
  const scene = input.scene ?? character.scenario;
  const title = input.title?.trim() || `${character.name} · 新会话`;
  const database = getDb();
  database
    .prepare(
      `INSERT INTO chats (id, title, character_id, persona_id, model_id, preset_id, scene, active_leaf_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    )
    .run(chatId, title, character.id, personaId, modelId, preset?.id ?? null, scene, timestamp, timestamp);
  const initialState = character.defaultState
    ? coerceState(character.defaultState, EMPTY_STATE)
    : structuredClone(EMPTY_STATE);
  database
    .prepare('INSERT INTO chat_states (chat_id, data_json, updated_at) VALUES (?, ?, ?)')
    .run(chatId, json(initialState), timestamp);

  const index = input.greetingIndex ?? -1;
  const greetings = [character.greeting, ...(character.altGreetings ?? [])].filter((text) => text.trim());
  const greeting = index >= 0 ? greetings[index] : greetings[0];
  if (greeting) {
    const message = addMessage(chatId, null, 'assistant', greeting, { greeting: true });
    database.prepare('UPDATE chats SET active_leaf_id = ? WHERE id = ?').run(message.id, chatId);
  }
  updateSettings({ activeCharacterId: character.id, activePersonaId: personaId, activeModelId: modelId });
  return getChatBundle(chatId);
}

export function updateChat(input: {
  id: string;
  title?: string;
  scene?: string;
  personaId?: string | null;
  modelId?: string | null;
  presetId?: string | null;
}): ChatSummary {
  const chat = getChat(input.id);
  if (!chat) throw new Error('会话不存在');
  getDb()
    .prepare(
      `UPDATE chats SET title = ?, scene = ?, persona_id = ?, model_id = ?, preset_id = ?, updated_at = ? WHERE id = ?`,
    )
    .run(
      input.title ?? chat.title,
      input.scene ?? chat.scene,
      input.personaId !== undefined ? input.personaId : chat.personaId,
      input.modelId !== undefined ? input.modelId : chat.modelId,
      input.presetId !== undefined ? input.presetId : chat.presetId,
      now(),
      input.id,
    );
  const summary = listChats().find((item) => item.id === input.id);
  if (!summary) throw new Error('会话不存在');
  return summary;
}

export function deleteChat(id: string): void {
  getDb().prepare('DELETE FROM chats WHERE id = ?').run(id);
}

export function addMessage(
  chatId: string,
  parentId: string | null,
  role: ChatMessage['role'],
  content: string,
  meta: MessageMeta = {},
  createdAt = now(),
): ChatMessage {
  const id = uid('msg');
  getDb()
    .prepare(
      'INSERT INTO messages (id, chat_id, parent_id, role, content, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    .run(id, chatId, parentId, role, content, json(meta), createdAt);
  touchChat(chatId);
  return getMessage(id)!;
}

export function updateMessage(id: string, content: string, meta?: MessageMeta): ChatMessage {
  const existing = getMessage(id);
  if (!existing) throw new Error('消息不存在');
  getDb()
    .prepare('UPDATE messages SET content = ?, meta_json = ? WHERE id = ?')
    .run(content, json(meta ?? existing.meta), id);
  touchChat(existing.chatId);
  return getMessage(id)!;
}

export function updateMessageMeta(id: string, meta: MessageMeta): void {
  const existing = getMessage(id);
  if (!existing) return;
  getDb()
    .prepare('UPDATE messages SET meta_json = ? WHERE id = ?')
    .run(json({ ...existing.meta, ...meta }), id);
}

export function setActiveLeaf(chatId: string, leafId: string | null): void {
  getDb().prepare('UPDATE chats SET active_leaf_id = ?, updated_at = ? WHERE id = ?').run(leafId, now(), chatId);
}

export function touchChat(chatId: string): void {
  getDb().prepare('UPDATE chats SET updated_at = ? WHERE id = ?').run(now(), chatId);
}

export function deleteMessageTree(messageId: string): { deletedIds: string[]; activeLeafId: string | null; chatId: string } {
  const database = getDb();
  const message = getMessage(messageId);
  if (!message) throw new Error('消息不存在');
  const rows = database
    .prepare(
      `WITH RECURSIVE sub(id) AS (
         SELECT id FROM messages WHERE id = ?
         UNION ALL
         SELECT m.id FROM messages m JOIN sub s ON m.parent_id = s.id
       ) SELECT id FROM sub`,
    )
    .all(messageId) as Array<{ id: string }>;
  const deletedIds = rows.map((row) => row.id);
  const deleteStmt = database.prepare('DELETE FROM messages WHERE id = ?');
  database.transaction(() => {
    for (const id of deletedIds) deleteStmt.run(id);
    database
      .prepare('UPDATE chats SET active_leaf_id = ?, updated_at = ? WHERE id = ?')
      .run(message.parentId, now(), message.chatId);
  })();
  return { deletedIds, activeLeafId: message.parentId, chatId: message.chatId };
}

export function deleteMessageDeep(messageId: string): { deletedIds: string[]; activeLeafId: string | null } {
  const result = deleteMessageTree(messageId);
  return { deletedIds: result.deletedIds, activeLeafId: result.activeLeafId };
}

export function setMessageLeaf(chatId: string, leafId: string | null): void {
  if (leafId) {
    const message = getMessage(leafId);
    if (!message || message.chatId !== chatId) throw new Error('分支消息不属于当前会话');
  }
  setActiveLeaf(chatId, leafId);
}

export function branchChat(chatId: string, messageId: string): ChatBundle {
  const source = getChatBundle(chatId);
  const message = getMessage(messageId);
  if (!message || message.chatId !== chatId) throw new Error('消息不存在');
  const path: ChatMessage[] = [];
  let cursor: string | null = messageId;
  while (cursor) {
    const current = getMessage(cursor);
    if (!current) break;
    path.unshift(current);
    cursor = current.parentId;
  }
  const timestamp = now();
  const newChatId = uid('chat');
  const database = getDb();
  database
    .prepare(
      `INSERT INTO chats (id, title, character_id, persona_id, model_id, preset_id, scene, active_leaf_id, branch_of_chat_id, branch_from_message_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
    )
    .run(
      newChatId,
      `${source.chat.title} · 分支`,
      source.chat.characterId,
      source.chat.personaId,
      source.chat.modelId,
      source.chat.presetId,
      source.chat.scene,
      chatId,
      messageId,
      timestamp,
      timestamp,
    );
  let parent: string | null = null;
  let lastId: string | null = null;
  for (const sourceMessage of path) {
    const newId = uid('msg');
    database
      .prepare(
        'INSERT INTO messages (id, chat_id, parent_id, role, content, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(newId, newChatId, parent, sourceMessage.role, sourceMessage.content, json(sourceMessage.meta), sourceMessage.createdAt);
    parent = newId;
    lastId = newId;
  }
  database
    .prepare('INSERT INTO chat_states (chat_id, data_json, updated_at) VALUES (?, ?, ?)')
    .run(newChatId, json(source.state), timestamp);
  database.prepare('UPDATE chats SET active_leaf_id = ? WHERE id = ?').run(lastId, newChatId);
  const insertMemory = database.prepare(
    'INSERT INTO memories (id, chat_id, kind, content, importance, pinned, turn, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  for (const memory of source.memories) {
    insertMemory.run(
      uid('mem'),
      newChatId,
      memory.kind,
      memory.content,
      memory.importance,
      memory.pinned ? 1 : 0,
      memory.turn,
      timestamp,
      timestamp,
    );
  }
  return getChatBundle(newChatId);
}

export function countTurns(chatId: string): number {
  const row = getDb()
    .prepare("SELECT COUNT(*) AS count FROM messages WHERE chat_id = ? AND role = 'assistant'")
    .get(chatId) as { count: number };
  return Number(row?.count ?? 0);
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export function coerceState(input: unknown, fallback: GameState = EMPTY_STATE): GameState {
  const source = (input && typeof input === 'object' ? input : {}) as any;
  const strings = (value: unknown, fb: string[]) =>
    Array.isArray(value) ? value.map((item) => String(item)).filter(Boolean) : fb;
  const state: GameState = {
    time: typeof source.time === 'string' ? source.time : fallback.time,
    location: typeof source.location === 'string' ? source.location : fallback.location,
    present: strings(source.present, fallback.present),
    affection: Number.isFinite(Number(source.affection))
      ? Math.max(0, Math.min(100, Math.round(Number(source.affection))))
      : fallback.affection,
    quests: Array.isArray(source.quests)
      ? source.quests
          .filter((item: any) => item && (item.title || item.id))
          .map((item: any, index: number) => ({
            id: String(item.id ?? `q${index + 1}`),
            title: String(item.title ?? ''),
            status: ['active', 'done', 'failed'].includes(item.status) ? item.status : 'active',
            detail: item.detail ? String(item.detail) : undefined,
          }))
      : fallback.quests,
    flags:
      source.flags && typeof source.flags === 'object' && !Array.isArray(source.flags)
        ? Object.fromEntries(
            Object.entries(source.flags)
              .filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value))
              .map(([key, value]) => [key, value as string | number | boolean]),
          )
        : fallback.flags,
    items: Array.isArray(source.items)
      ? source.items
          .filter((item: any) => item && (item.name || typeof item === 'string'))
          .map((item: any) =>
            typeof item === 'string'
              ? { name: item }
              : {
                  name: String(item.name ?? ''),
                  quantity: Number.isFinite(Number(item.quantity)) ? Number(item.quantity) : undefined,
                  note: item.note ? String(item.note) : undefined,
                },
          )
      : fallback.items,
    threads: Array.isArray(source.threads)
      ? source.threads
          .filter((item: any) => item && (item.title || item.id))
          .map((item: any, index: number) => ({
            id: String(item.id ?? `t${index + 1}`),
            title: String(item.title ?? ''),
            status: item.status === 'resolved' ? 'resolved' : 'open',
            detail: item.detail ? String(item.detail) : undefined,
          }))
      : fallback.threads,
  };
  return state;
}

export function getState(chatId: string): GameState {
  const row = getDb().prepare('SELECT data_json FROM chat_states WHERE chat_id = ?').get(chatId) as
    | { data_json: string }
    | undefined;
  if (!row) {
    const chat = getChat(chatId);
    const character = chat ? getCharacter(chat.characterId) : null;
    return character?.defaultState ? coerceState(character.defaultState) : structuredClone(EMPTY_STATE);
  }
  return coerceState(parseJson(row.data_json, EMPTY_STATE));
}

export function saveState(chatId: string, state: GameState): GameState {
  const coerced = coerceState(state);
  getDb()
    .prepare(
      `INSERT INTO chat_states (chat_id, data_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(chat_id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`,
    )
    .run(chatId, json(coerced), now());
  touchChat(chatId);
  return coerced;
}

// ---------------------------------------------------------------------------
// Memories
// ---------------------------------------------------------------------------

function rowToMemory(row: any): Memory {
  return {
    id: row.id,
    chatId: row.chat_id,
    kind: row.kind,
    content: row.content,
    importance: Number(row.importance ?? 3),
    pinned: row.pinned === 1,
    turn: Number(row.turn ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listMemories(chatId: string): Memory[] {
  return getDb()
    .prepare(
      `SELECT * FROM memories WHERE chat_id = ? ORDER BY pinned DESC, created_at DESC`,
    )
    .all(chatId)
    .map(rowToMemory);
}

export function upsertMemory(chatId: string, draft: MemoryDraft): Memory {
  const database = getDb();
  const timestamp = now();
  if (draft.id) {
    database
      .prepare(
        `UPDATE memories SET kind = ?, content = ?, importance = ?, pinned = ?, updated_at = ?
         WHERE id = ? AND chat_id = ?`,
      )
      .run(draft.kind, draft.content, draft.importance, draft.pinned ? 1 : 0, timestamp, draft.id, chatId);
    const row = database.prepare('SELECT * FROM memories WHERE id = ?').get(draft.id);
    if (!row) throw new Error('记忆不存在');
    return rowToMemory(row);
  }
  const id = uid('mem');
  database
    .prepare(
      `INSERT INTO memories (id, chat_id, kind, content, importance, pinned, turn, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      chatId,
      draft.kind,
      draft.content,
      draft.importance,
      draft.pinned ? 1 : 0,
      countTurns(chatId),
      timestamp,
      timestamp,
    );
  return rowToMemory(database.prepare('SELECT * FROM memories WHERE id = ?').get(id));
}

export function deleteMemory(id: string): void {
  getDb().prepare('DELETE FROM memories WHERE id = ?').run(id);
}

export function toggleMemoryPin(id: string): Memory {
  const row = getDb().prepare('SELECT * FROM memories WHERE id = ?').get(id);
  if (!row) throw new Error('记忆不存在');
  const memory = rowToMemory(row);
  const nextPinned = !memory.pinned;
  getDb()
    .prepare('UPDATE memories SET pinned = ?, kind = ?, updated_at = ? WHERE id = ?')
    .run(
      nextPinned ? 1 : 0,
      nextPinned && memory.kind === 'long' ? 'pinned' : !nextPinned && memory.kind === 'pinned' ? 'long' : memory.kind,
      now(),
      id,
    );
  return rowToMemory(getDb().prepare('SELECT * FROM memories WHERE id = ?').get(id));
}

export function insertGeneratedMemory(
  chatId: string,
  kind: Memory['kind'],
  content: string,
  importance = 3,
): Memory {
  const database = getDb();
  const existing = database
    .prepare('SELECT * FROM memories WHERE chat_id = ? AND content = ?')
    .get(chatId, content) as any;
  if (existing) return rowToMemory(existing);
  return upsertMemory(chatId, {
    kind,
    content,
    importance,
    pinned: kind === 'pinned',
  });
}

export function latestSummary(chatId: string): Memory | null {
  const row = getDb()
    .prepare("SELECT * FROM memories WHERE chat_id = ? AND kind = 'summary' ORDER BY created_at DESC LIMIT 1")
    .get(chatId);
  return row ? rowToMemory(row) : null;
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

export function getBootstrap(): BootstrapPayload {
  const settings = getSettings();
  return {
    characters: listCharacters(),
    personas: listPersonas(),
    chats: listChats(),
    worldbooks: listWorldbooks(),
    models: listModels(),
    presets: listPresets(),
    settings,
    appVersion: APP_VERSION,
    dataDir: getPaths().root,
    platform: process.platform,
    encryptionAvailable: true,
  };
}
