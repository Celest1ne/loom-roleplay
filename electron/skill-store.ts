/**
 * Skill persistence. SQLite is the single source of truth (decision 12/11:
 * no "SKILL.md file + SQLite" double write). Files are only imported/exported.
 */
import crypto from 'node:crypto';
import type {
  Skill,
  SkillBundle,
  SkillDraft,
  SkillDraftInput,
  SkillSource,
  SkillTask,
  SkillTaskChunk,
  SkillVersion,
} from '../shared/types';
import { getDb } from './db';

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

function rowToSkill(row: any): Skill {
  return {
    id: row.id,
    characterId: row.character_id ?? null,
    name: row.name,
    description: row.description ?? '',
    whenToUse: row.when_to_use ?? '',
    body: row.body ?? '',
    tags: parseJson<string[]>(row.tags_json, []),
    enabled: Boolean(row.enabled),
    currentVersion: row.current_version ?? 1,
    source: (row.source ?? 'manual') as SkillSource,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToVersion(row: any): SkillVersion {
  return {
    id: row.id,
    skillId: row.skill_id,
    version: row.version,
    name: row.name,
    description: row.description ?? '',
    body: row.body ?? '',
    note: row.note ?? '',
    createdAt: row.created_at,
  };
}

function rowToDraft(row: any): SkillDraft {
  return {
    id: row.id,
    taskId: row.task_id ?? null,
    characterId: row.character_id ?? null,
    name: row.name,
    description: row.description ?? '',
    whenToUse: row.when_to_use ?? '',
    body: row.body ?? '',
    diffOf: row.diff_of ?? null,
    status: (row.status ?? 'pending') as SkillDraft['status'],
    createdAt: row.created_at,
  };
}

function rowToTask(row: any): SkillTask {
  return {
    id: row.id,
    characterId: row.character_id ?? null,
    sourceName: row.source_name,
    sourceChars: row.source_chars ?? 0,
    modelId: row.model_id ?? null,
    stage: (row.stage ?? 'queued') as SkillTask['stage'],
    status: (row.status ?? 'pending') as SkillTask['status'],
    chunkTotal: row.chunk_total ?? 0,
    chunkDone: row.chunk_done ?? 0,
    chunks: parseJson<SkillTaskChunk[]>(row.chunks_json, []),
    error: row.error ?? null,
    draftId: row.draft_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

export function listSkills(): Skill[] {
  return getDb()
    .prepare('SELECT * FROM skills ORDER BY updated_at DESC')
    .all()
    .map(rowToSkill);
}

export function listSkillsForCharacter(characterId: string | null | undefined): Skill[] {
  const database = getDb();
  if (!characterId) return database.prepare('SELECT * FROM skills WHERE character_id IS NULL ORDER BY updated_at DESC').all().map(rowToSkill);
  const rows = database
    .prepare(
      `SELECT s.* FROM skills s
       WHERE s.character_id = ?
          OR s.id IN (
            SELECT skill_id FROM skill_bindings WHERE character_id = ? AND enabled = 1
          )
       ORDER BY s.updated_at DESC`,
    )
    .all(characterId, characterId);
  return rows.map(rowToSkill);
}

export function getSkill(id: string): Skill | null {
  const row = getDb().prepare('SELECT * FROM skills WHERE id = ?').get(id);
  return row ? rowToSkill(row) : null;
}

function snapshot(skill: Skill, note: string): void {
  getDb()
    .prepare(
      `INSERT OR REPLACE INTO skill_versions (id, skill_id, version, name, description, body, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(uid('sv'), skill.id, skill.currentVersion, skill.name, skill.description, skill.body, note, now());
}

export function createSkill(input: SkillDraftInput): Skill {
  const skill: Skill = {
    id: input.id ?? uid('skill'),
    characterId: input.characterId ?? null,
    name: input.name.trim() || '未命名行为模块',
    description: input.description ?? '',
    whenToUse: input.whenToUse ?? '',
    body: input.body,
    tags: input.tags ?? [],
    enabled: true,
    currentVersion: 1,
    source: input.source ?? 'manual',
    createdAt: now(),
    updatedAt: now(),
  };
  getDb()
    .prepare(
      `INSERT INTO skills (id, character_id, name, description, when_to_use, body, tags_json, enabled, current_version, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)`,
    )
    .run(
      skill.id,
      skill.characterId,
      skill.name,
      skill.description,
      skill.whenToUse,
      skill.body,
      JSON.stringify(skill.tags),
      skill.source,
      skill.createdAt,
      skill.updatedAt,
    );
  snapshot(skill, '初始版本');
  return skill;
}

export function updateSkill(id: string, patch: Partial<SkillDraftInput>, note = ''): Skill {
  const current = getSkill(id);
  if (!current) throw new Error('Skill 不存在');
  const bodyChanged = (patch.body ?? current.body) !== current.body;
  const next: Skill = {
    ...current,
    name: patch.name?.trim() || current.name,
    description: patch.description ?? current.description,
    whenToUse: patch.whenToUse ?? current.whenToUse,
    body: patch.body ?? current.body,
    tags: patch.tags ?? current.tags,
    characterId: patch.characterId !== undefined ? patch.characterId : current.characterId,
    // Only a body change burns a version: renaming a module shouldn't bury the
    // content history under rows that all carry the same text.
    currentVersion: bodyChanged ? current.currentVersion + 1 : current.currentVersion,
    updatedAt: now(),
  };
  if (bodyChanged) snapshot(next, note || `v${next.currentVersion}`);
  getDb()
    .prepare(
      `UPDATE skills SET character_id = ?, name = ?, description = ?, when_to_use = ?, body = ?, tags_json = ?, current_version = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      next.characterId,
      next.name,
      next.description,
      next.whenToUse,
      next.body,
      JSON.stringify(next.tags),
      next.currentVersion,
      next.updatedAt,
      id,
    );
  return next;
}

export function deleteSkill(id: string): void {
  getDb().prepare('DELETE FROM skills WHERE id = ?').run(id);
}

export function setSkillEnabled(id: string, enabled: boolean): Skill {
  const current = getSkill(id);
  if (!current) throw new Error('Skill 不存在');
  getDb().prepare('UPDATE skills SET enabled = ?, updated_at = ? WHERE id = ?').run(enabled ? 1 : 0, now(), id);
  return { ...current, enabled };
}

export function listVersions(skillId: string): SkillVersion[] {
  return getDb()
    .prepare('SELECT * FROM skill_versions WHERE skill_id = ? ORDER BY version DESC')
    .all(skillId)
    .map(rowToVersion);
}

export function rollbackSkill(skillId: string, version: number): Skill {
  const target = getDb()
    .prepare('SELECT * FROM skill_versions WHERE skill_id = ? AND version = ?')
    .get(skillId, version) as
    | { name: string; description: string; body: string }
    | undefined;
  if (!target) throw new Error('该版本不存在');
  const current = getSkill(skillId);
  if (!current) throw new Error('Skill 不存在');
  return updateSkill(
    skillId,
    {
      name: target.name,
      description: target.description,
      body: target.body,
    },
    `回滚到 v${version}`,
  );
}

// ---------------------------------------------------------------------------
// Bindings
// ---------------------------------------------------------------------------

export function bindSkill(characterId: string, skillId: string, enabled = true): void {
  getDb()
    .prepare(
      `INSERT INTO skill_bindings (character_id, skill_id, enabled, sort_order)
       VALUES (?, ?, ?, COALESCE((SELECT MAX(sort_order) + 10 FROM skill_bindings WHERE character_id = ?), 0))
       ON CONFLICT(character_id, skill_id) DO UPDATE SET enabled = excluded.enabled`,
    )
    .run(characterId, skillId, enabled ? 1 : 0, characterId);
}

export function unbindSkill(characterId: string, skillId: string): void {
  getDb().prepare('DELETE FROM skill_bindings WHERE character_id = ? AND skill_id = ?').run(characterId, skillId);
}

export function listBindings(characterId: string | null | undefined): SkillBundle['bindings'] {
  if (!characterId) return [];
  return getDb()
    .prepare('SELECT skill_id, enabled, sort_order FROM skill_bindings WHERE character_id = ? ORDER BY sort_order')
    .all(characterId)
    .map((row: any) => ({
      skillId: row.skill_id,
      enabled: Boolean(row.enabled),
      sortOrder: row.sort_order ?? 0,
    }));
}

export function getBundle(characterId: string | null | undefined): SkillBundle {
  const all = listSkillsForCharacter(characterId);
  return {
    skills: all.filter((skill) => skill.characterId && skill.characterId === characterId),
    globalSkills: all.filter((skill) => !skill.characterId),
    bindings: listBindings(characterId),
  };
}

/**
 * Skills that should actually reach the prompt for one turn.
 *
 * v1 does NOT use Function Calling (decision 11): when a character has more
 * than `lazyThreshold` bound skills we preselect by keyword affinity instead of
 * injecting every body and blowing the local context.
 */
export function selectSkillsForPrompt(
  skills: Skill[],
  searchText: string,
  lazyThreshold: number,
): Skill[] {
  const enabled = skills.filter((skill) => skill.enabled);
  if (enabled.length <= Math.max(1, lazyThreshold)) return enabled;
  const haystack = searchText.toLowerCase();
  const scored = enabled
    .map((skill) => {
      const terms = [skill.name, ...skill.tags, ...skill.whenToUse.split(/[,，、\s]+/)]
        .map((term) => term.trim().toLowerCase())
        .filter((term) => term.length >= 2);
      const score = terms.reduce((sum, term) => (haystack.includes(term) ? sum + 1 : sum), 0);
      return { skill, score };
    })
    .sort((a, b) => b.score - a.score);
  const picked = scored.filter((item) => item.score > 0).slice(0, Math.max(1, lazyThreshold));
  const fallback = scored.slice(0, Math.max(1, lazyThreshold));
  return (picked.length ? picked : fallback).map((item) => item.skill);
}

// ---------------------------------------------------------------------------
// Drafts (every distilled skill lands here first)
// ---------------------------------------------------------------------------

export function createDraft(input: {
  taskId?: string | null;
  characterId?: string | null;
  name: string;
  description?: string;
  whenToUse?: string;
  body: string;
  diffOf?: string | null;
}): SkillDraft {
  const draft: SkillDraft = {
    id: uid('draft'),
    taskId: input.taskId ?? null,
    characterId: input.characterId ?? null,
    name: input.name,
    description: input.description ?? '',
    whenToUse: input.whenToUse ?? '',
    body: input.body,
    diffOf: input.diffOf ?? null,
    status: 'pending',
    createdAt: now(),
  };
  getDb()
    .prepare(
      `INSERT INTO skill_drafts (id, task_id, character_id, name, description, when_to_use, body, diff_of, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    )
    .run(
      draft.id,
      draft.taskId,
      draft.characterId,
      draft.name,
      draft.description,
      draft.whenToUse,
      draft.body,
      draft.diffOf,
      draft.createdAt,
    );
  if (draft.taskId) {
    getDb().prepare('UPDATE skill_tasks SET draft_id = ?, updated_at = ? WHERE id = ?').run(draft.id, now(), draft.taskId);
  }
  return draft;
}

export function getDraft(id: string): SkillDraft | null {
  const row = getDb().prepare('SELECT * FROM skill_drafts WHERE id = ?').get(id);
  return row ? rowToDraft(row) : null;
}

export function listDrafts(characterId?: string | null): SkillDraft[] {
  const database = getDb();
  const rows = characterId
    ? database
        .prepare('SELECT * FROM skill_drafts WHERE character_id = ? OR character_id IS NULL ORDER BY created_at DESC')
        .all(characterId)
    : database.prepare('SELECT * FROM skill_drafts ORDER BY created_at DESC').all();
  return rows.map(rowToDraft);
}

export function approveDraft(id: string): Skill {
  const draft = getDraft(id);
  if (!draft) throw new Error('草稿不存在');
  let skill: Skill;
  if (draft.diffOf) {
    const existing = getSkill(draft.diffOf);
    if (!existing) throw new Error('要修订的 Skill 已被删除');
    skill = updateSkill(
      draft.diffOf,
      { name: draft.name, description: draft.description, whenToUse: draft.whenToUse, body: draft.body },
      `蒸馏修订（草稿 ${draft.id.slice(-6)}）`,
    );
  } else {
    skill = createSkill({
      characterId: draft.characterId,
      name: draft.name,
      description: draft.description,
      whenToUse: draft.whenToUse,
      body: draft.body,
      source: 'distilled',
    });
  }
  getDb().prepare("UPDATE skill_drafts SET status = 'approved' WHERE id = ?").run(id);
  // A distilled module belongs to the character it was written for; approving it
  // without the binding would produce a module nobody can use.
  if (draft.characterId) bindSkill(draft.characterId, skill.id, true);
  return skill;
}

export function rejectDraft(id: string): void {
  getDb().prepare("UPDATE skill_drafts SET status = 'rejected' WHERE id = ?").run(id);
}

// ---------------------------------------------------------------------------
// Distillation tasks
// ---------------------------------------------------------------------------

export function createTask(input: {
  characterId?: string | null;
  sourceName: string;
  sourceChars: number;
  modelId?: string | null;
  chunkTotal: number;
  chunks: SkillTaskChunk[];
}): SkillTask {
  const task: SkillTask = {
    id: uid('task'),
    characterId: input.characterId ?? null,
    sourceName: input.sourceName,
    sourceChars: input.sourceChars,
    modelId: input.modelId ?? null,
    stage: 'queued',
    status: 'pending',
    chunkTotal: input.chunkTotal,
    chunkDone: 0,
    chunks: input.chunks,
    error: null,
    draftId: null,
    createdAt: now(),
    updatedAt: now(),
  };
  getDb()
    .prepare(
      `INSERT INTO skill_tasks (id, character_id, source_name, source_chars, model_id, stage, status, chunk_total, chunk_done, chunks_json, error, draft_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'queued', 'pending', ?, 0, ?, NULL, NULL, ?, ?)`,
    )
    .run(
      task.id,
      task.characterId,
      task.sourceName,
      task.sourceChars,
      task.modelId,
      task.chunkTotal,
      JSON.stringify(task.chunks),
      task.createdAt,
      task.updatedAt,
    );
  return task;
}

export function saveTask(task: SkillTask): SkillTask {
  const next = { ...task, updatedAt: now() };
  getDb()
    .prepare(
      `UPDATE skill_tasks SET stage = ?, status = ?, chunk_total = ?, chunk_done = ?, chunks_json = ?, error = ?, draft_id = ?, updated_at = ? WHERE id = ?`,
    )
    .run(
      next.stage,
      next.status,
      next.chunkTotal,
      next.chunkDone,
      JSON.stringify(next.chunks),
      next.error,
      next.draftId,
      next.updatedAt,
      next.id,
    );
  return next;
}

export function getTask(id: string): SkillTask | null {
  const row = getDb().prepare('SELECT * FROM skill_tasks WHERE id = ?').get(id);
  return row ? rowToTask(row) : null;
}

export function listTasks(limit = 30): SkillTask[] {
  return getDb()
    .prepare('SELECT * FROM skill_tasks ORDER BY created_at DESC LIMIT ?')
    .all(limit)
    .map(rowToTask);
}
