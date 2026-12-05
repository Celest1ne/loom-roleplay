/**
 * 蒸馏工坊 · 后台任务队列
 *
 * 管线（对应界面上的 Stepper）：
 *
 *   preprocess  读文件、切块、抽出预览首段（纯本地，不花模型额度）
 *   translate   可选的逐块翻译（术语表随块下发，失败回退原文）
 *   extract     逐块抽取角色 → 合并成一份权威名录（多人、带别名合并）
 *   cards       每个角色单独物化一张 SillyTavern 角色卡草稿
 *
 * 设计约定：
 *
 * - **绝不另写一套 HTTP 客户端**。每一次模型调用都实例化 `model-adapter` 的
 *   适配器（`streamCompletion`），所以本地 Ollama 的原生 /api/chat、OpenAI 兼容
 *   的 SSE、Anthropic、Gemini 都由既有的解析逻辑负责，翻译与提炼共用同一套实现。
 * - 翻译模型和提炼模型可以不同：前者适合 Sakura 这类专用翻译模型，后者适合
 *   通用长上下文模型；两者都可能是「当前全局模型」。
 * - 任务只在内存里存活。进程重启后进度条不会假装还在跑，这与既有的
 *   skills 任务保持同一种诚实。
 * - 逐块正文只留在主进程的 work 缓冲里，IPC 只传计数、预览和日志，避免把
 *   几十万字推给渲染进程。
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  CharacterDistillChunk,
  CharacterDistillInput,
  CharacterDistillTask,
  CharacterDraft,
  DistilledRole,
  DistillLogEntry,
  DistillLogKind,
  ModelConfig,
} from '../shared/types';
import { getModel, getModelSecret, getSettings, listModels } from './db';
import { streamCompletion } from './model-adapter';

type Emit = (task: CharacterDistillTask) => void;

let emitTask: Emit = () => undefined;

export function setCharacterDistillEmitter(next: Emit): void {
  emitTask = next;
}

// ---------------------------------------------------------------------------
// Tunables
// ---------------------------------------------------------------------------

/** Safety ceiling for one task; 1M chars ≈ a full web novel, beyond that split files. */
const MAX_SOURCE_CHARS = 1_000_000;
/** Chunk size is derived from the model context, clamped to this range. */
const MIN_CHUNK_CHARS = 1_600;
const MAX_CHUNK_CHARS = 12_000;
const CHUNK_OVERLAP = 200;
const PREVIEW_CHARS = 600;
const MAX_ROLES = 12;
/** Roles need at least this many mentions across chunks to survive the merge. */
const MIN_MENTIONS = 1;
const LOG_LIMIT = 200;
/** Notes per role handed to the merge call; keeps the merge prompt bounded. */
const NOTES_PER_ROLE = 5;
const MAX_MERGE_GROUPS = 16;
/** How many known names are injected into the next extraction prompt. */
const ROSTER_HINT_LIMIT = 40;
const CARD_TIMEOUT_MS = 240_000;
const CHUNK_TIMEOUT_MS = 180_000;

/**
 * 中文大约 1 字 ≈ 0.9 token，留一半上下文给提示词与输出。
 * 8K 模型 → 约 4.5k 字；32K 模型 → 12k 字（上限）。
 */
function charsPerChunk(numCtx: number): number {
  const budget = Math.floor(((numCtx || 8192) * 0.5) / 0.9);
  return Math.min(MAX_CHUNK_CHARS, Math.max(MIN_CHUNK_CHARS, budget));
}

// ---------------------------------------------------------------------------
// Prompt library
// ---------------------------------------------------------------------------

const TRANSLATE_SYSTEM = `你是小说 / Galgame 剧本的文学翻译。把给出的片段译成自然、可读的简体中文。

要求：
- 只译这一段，不续写、不删减情节、不加译者注、不解释。
- 人名、地名、专有名词严格按术语表处理；术语表里没有的保留原文写法，并在全篇保持一致。
- 保留原文的对话格式（「」、引号）和段落切分，不要把对话压成一大段。
- 原文本身已经是中文时，只做错别字与用词统一，不要改写成外语。
- 只输出译文本身，不要标题、不要代码块。`;

const EXTRACT_SYSTEM = `你是角色蒸馏编辑。下面是一段小说 / Galgame 剧本片段，请找出这一块里真正登场的角色，只记录原文能直接支撑的内容。

严格输出一个 JSON 数组，不要 Markdown 代码块，不要任何解释：
[
  {
    "name": "角色名，用原文最常用的称呼",
    "aliases": ["原文里对同一角色的其他称呼；没有就空数组"],
    "summary": "80-160 字：身份与处境、性格的具体表现、说话方式、与他人的关系、反复出现的动作或物品",
    "quote": "一句最能代表这个角色语气的原文台词；没有就空字符串",
    "mentions": 3
  }
]

要求：
- 只列在这一块里有台词、有动作或被明确描写的角色；一笔带过的背景人名不要列。
- 不要发明角色，不要用你对原作的印象补全原文没写的内容。
- 不确定是不是同一个人时，宁可分开列，也不要强行合并。
- summary 写具体行为，不要形容词堆砌，不要写建议或总结。
- mentions 写这个角色在这一块里出现的次数（按台词与动作估）。
- 最多 8 个角色。`;

const MERGE_SYSTEM = `你是角色档案编辑。下面是从同一部作品不同片段里整理出的角色草稿，同一角色可能出现多种称呼。

请把它们合并成一份「角色名录」，供下一步逐个写角色卡。

严格输出一个 JSON 数组，不要 Markdown 代码块，不要任何解释：
[
  { "name": "标准名", "aliases": ["别名"], "summary": "120-260 字", "quote": "一句话", "mentions": 12 }
]

要求：
- 按 mentions 从多到少排序，最多 12 个角色；只保留有实际戏份的角色。
- 同一角色的不同称呼合并成一条，aliases 保留其他写法，name 取原文最常用的。
- summary 合并去重后写清三件事：这个人是谁、具体怎么行动和说话、跟同批其他角色最不一样的地方。
- 矛盾的设定以出现次数更多的为准；原文没写的一律不补。
- quote 选最有辨识度的一句台词；没有就留空字符串。`;

const CARD_SYSTEM = `你是 SillyTavern v2 角色卡作者。基于一个角色的档案，输出一张简体中文角色卡。

严格输出一个 JSON 对象，不要 Markdown 代码块，不要任何解释。字段如下（除数组外都是字符串）：
{
  "name": "角色名",
  "age": "年龄或年龄感，可空",
  "identity": "身份 / 职业 / 立场位置",
  "appearance": "外貌与标志性器物，2-4 句",
  "personality": "性格，3-5 句，写具体行为而不是形容词堆砌",
  "speechStyle": "说话方式：句长、口癖、称呼、沉默时的表现",
  "background": "背景，4-6 句",
  "scenario": "一个适合作为开场的具体场景，2-3 句",
  "currentGoal": "角色此刻想做的事",
  "secret": "角色隐瞒的事；没有就写空字符串",
  "taboos": "不会主动触碰的话题或边界",
  "relation": "与 {{user}} 的关系",
  "examples": "两轮示例对话，用 {{user}} 和 {{char}} 开头，换行分隔",
  "greeting": "开场白：一句动作描写 + 一句台词，不要替用户说话",
  "altGreetings": ["另一段开场白"],
  "systemPrompt": "给模型的一句写作约束，例如保持何种氛围",
  "creatorNotes": "蒸馏来源与审核提示，一句话",
  "tags": ["3-5 个中文标签"]
}

硬性要求：
- 只用档案里的信息，不要调用你对原作的记忆补全设定。
- 这个角色必须和同批角色区分开：写清他独有的行为方式、在乎的东西、说话节奏。
- greeting 与 examples 必须符合档案里的说话方式。
- 不要出现 NSFW 内容。`;

// ---------------------------------------------------------------------------
// Task bookkeeping
// ---------------------------------------------------------------------------

interface RoleNote {
  name: string;
  aliases: string[];
  summary: string;
  quote: string;
  mentions: number;
}

interface Runner {
  cancelled: boolean;
  controller: AbortController;
}

interface RosterEntry {
  name: string;
  /** Normalised names / aliases that all point at this character. */
  aliases: Set<string>;
  mentions: number;
}

/** Working buffers for one task; never crosses the IPC boundary. */
interface WorkState {
  chunks: string[];
  translated: string[];
  roleNotes: RoleNote[][];
  /**
   * 跨块角色名册：物理上分了块，身份解析只发生一次。
   * 每块抽完就并入这里，下一块的提示词里会带上已知名字。
   */
  roster: Map<string, RosterEntry>;
}

const tasks = new Map<string, CharacterDistillTask>();
const runners = new Map<string, Runner>();
const work = new Map<string, WorkState>();

let logSeq = 0;

class CancelledError extends Error {
  constructor() {
    super('已取消');
    this.name = 'CancelledError';
  }
}

function now(): number {
  return Date.now();
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function cloneTask(task: CharacterDistillTask): CharacterDistillTask {
  return {
    ...task,
    chunks: task.chunks.map((chunk) => ({ ...chunk })),
    roles: task.roles.map((role) => ({
      ...role,
      aliases: [...role.aliases],
      card: role.card ? { ...role.card } : null,
    })),
    logs: task.logs.map((entry) => ({ ...entry })),
  };
}

function publish(taskId: string): void {
  const task = tasks.get(taskId);
  if (task) emitTask(cloneTask(task));
}

function patch(taskId: string, next: Partial<CharacterDistillTask>): CharacterDistillTask | null {
  const task = tasks.get(taskId);
  if (!task) return null;
  Object.assign(task, next, { updatedAt: now() });
  publish(taskId);
  return task;
}

function pushLog(taskId: string, kind: DistillLogKind, text: string): void {
  const task = tasks.get(taskId);
  if (!task) return;
  const entry: DistillLogEntry = { seq: (logSeq += 1), at: now(), kind, text };
  task.logs = [...task.logs.slice(-(LOG_LIMIT - 1)), entry];
  task.updatedAt = entry.at;
  publish(taskId);
}

// ---------------------------------------------------------------------------
// Source handling
// ---------------------------------------------------------------------------

/** 章节 / 场景分隔：优先在这里断开，角色的一段戏就不会被腰斩。 */
const CHAPTER_BREAK = /\n(?:#{1,3}\s|第[0-9０-９一二三四五六七八九十百千]+[章节回幕部]|\*{3,}\s*$|-{3,}\s*$|={3,}\s*$)/m;

function splitSource(text: string, size: number): string[] {
  const chunks: string[] = [];
  let cursor = 0;
  // Never cut in the first 55% of a chunk: prefer a shorter chunk over a
  // one-paragraph chunk that costs a full model call.
  const minCut = Math.floor(size * 0.55);
  while (cursor < text.length) {
    if (text.length - cursor <= size) {
      chunks.push(text.slice(cursor));
      break;
    }
    const hardEnd = cursor + size;
    const window = text.slice(cursor + minCut, hardEnd);
    let cut = -1;
    const chapter = window.search(CHAPTER_BREAK);
    if (chapter > 0) {
      cut = cursor + minCut + chapter;
    } else {
      const blank = window.lastIndexOf('\n\n');
      if (blank > 0) cut = cursor + minCut + blank;
      else {
        const line = window.lastIndexOf('\n');
        if (line > 0) cut = cursor + minCut + line;
      }
    }
    if (cut <= cursor) cut = hardEnd;
    chunks.push(text.slice(cursor, cut));
    if (cut >= text.length) break;
    cursor = Math.max(cut - CHUNK_OVERLAP, cursor + 1);
  }
  return chunks;
}

function concurrencyLimit(): number {
  const raw = Number(getSettings().skillConcurrency);
  return Math.min(6, Math.max(1, Number.isFinite(raw) && raw > 0 ? raw : 3));
}

// ---------------------------------------------------------------------------
// model-adapter bridge
//
// 这里是「强制复用 model-adapter」的唯一入口：解析出 ModelConfig 后交给
// streamCompletion，由适配器决定走 Ollama /api/chat、OpenAI SSE、Anthropic 还是
// Gemini，并复用它们各自的重试、错误归类与增量解析。
// ---------------------------------------------------------------------------

function resolveModel(modelId: string | null | undefined): ModelConfig {
  const config =
    getModel(modelId ?? null) ??
    getModel(getSettings().activeModelId) ??
    listModels()[0] ??
    null;
  if (!config) throw new Error('没有可用的模型：请先在 设置 → 模型 中配置一个。');
  return config;
}

interface CallOptions {
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

async function callModel(
  config: ModelConfig,
  system: string,
  user: string,
  signal: AbortSignal,
  options: CallOptions = {},
): Promise<string> {
  const controller = new AbortController();
  const forward = () => controller.abort();
  signal.addEventListener('abort', forward, { once: true });
  const timer = setTimeout(
    () => controller.abort(),
    Math.max(30_000, options.timeoutMs ?? CHUNK_TIMEOUT_MS),
  );
  try {
    const result = await streamCompletion(
      config,
      getModelSecret(config.id),
      {
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        options: {
          temperature: options.temperature ?? 0.45,
          topP: 0.92,
          repeatPenalty: 1.05,
          maxTokens: Math.min(options.maxTokens ?? 2200, config.maxTokens || 2200),
          numCtx: config.numCtx,
        },
      },
      () => undefined,
      controller.signal,
    );
    return result.content.trim();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', forward);
  }
}

// ---------------------------------------------------------------------------
// JSON extraction (models wrap arrays in fences and prose)
// ---------------------------------------------------------------------------

function jsonBody(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced ? fenced[1] : raw;
}

function extractJsonArray(raw: string): unknown[] {
  const body = jsonBody(raw);
  const start = body.indexOf('[');
  const end = body.lastIndexOf(']');
  if (start < 0 || end <= start) return [];
  try {
    const parsed = JSON.parse(body.slice(start, end + 1));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const body = jsonBody(raw);
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(body.slice(start, end + 1));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function str(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return String(value);
  return fallback;
}

function strArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => str(item)).filter(Boolean);
}

function toRoleNote(value: unknown): RoleNote | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const name = str(raw.name)
    .replace(/^[「『"'《（(]+/, '')
    .replace(/[」』"'》）)]+$/, '')
    .trim();
  if (!name || name.length > 40) return null;
  const summary = str(raw.summary) || str(raw.description);
  if (summary.length < 10) return null;
  return {
    name,
    aliases: strArray(raw.aliases)
      .map((alias) => alias.trim())
      .filter((alias) => alias && alias !== name)
      .slice(0, 6),
    summary: summary.slice(0, 700),
    quote: str(raw.quote).slice(0, 240),
    mentions: Math.max(1, Math.round(Number(raw.mentions) || 1)),
  };
}

function parseRoleNotes(raw: string): RoleNote[] {
  return extractJsonArray(raw)
    .map(toRoleNote)
    .filter((note): note is RoleNote => Boolean(note))
    .slice(0, 8);
}

// ---------------------------------------------------------------------------
// Alias-aware grouping
// ---------------------------------------------------------------------------

interface RoleGroup {
  name: string;
  keys: Set<string>;
  aliases: Set<string>;
  notes: RoleNote[];
  mentions: number;
}

function normalizeName(value: string): string {
  return value
    .replace(/[\s·・「」『』"'《》〈〉()（）]/g, '')
    .toLowerCase();
}

/** Merge one chunk's notes into the cross-chunk roster. */
function absorbNotes(state: WorkState, notes: RoleNote[]): void {
  for (const note of notes) {
    const keys = [note.name, ...note.aliases].map(normalizeName).filter(Boolean);
    if (!keys.length) continue;
    let entry: RosterEntry | undefined;
    for (const candidate of state.roster.values()) {
      if (keys.some((key) => candidate.aliases.has(key))) {
        entry = candidate;
        break;
      }
    }
    if (!entry) {
      entry = { name: note.name, aliases: new Set(keys), mentions: 0 };
      state.roster.set(keys[0], entry);
    }
    keys.forEach((key) => entry?.aliases.add(key));
    if (note.name.length < entry.name.length) entry.name = note.name;
    entry.mentions += Math.max(1, note.mentions);
  }
}

/**
 * 已知角色提示：只给名字与别名，不给档案——既避免同一人被拆成两张卡，
 * 又不让前文的结论污染当前块（模型仍须只用本块原文作证）。
 */
function rosterHint(state: WorkState): string {
  if (!state.roster.size) return '';
  const list = [...state.roster.values()]
    .sort((a, b) => b.mentions - a.mentions)
    .slice(0, ROSTER_HINT_LIMIT)
    .map((entry) => {
      const aliases = [...entry.aliases]
        .filter((key) => key && key !== normalizeName(entry.name))
        .slice(0, 3);
      return `- ${entry.name}${aliases.length ? `（也叫：${aliases.join('、')}）` : ''}`;
    });
  return `\n\n【前文已出现的角色】
指同一个人时请沿用下面的名字，不要另起称呼；本块第一次登场的新角色照常输出。
${list.join('\n')}`;
}

function groupRoleNotes(notes: RoleNote[]): RoleGroup[] {
  const groups: RoleGroup[] = [];
  for (const note of notes) {
    const keys = [note.name, ...note.aliases].map(normalizeName).filter(Boolean);
    const hit = groups.find((group) => keys.some((key) => group.keys.has(key)));
    if (hit) {
      keys.forEach((key) => hit.keys.add(key));
      keys.forEach((key) => hit.aliases.add(key));
      hit.notes.push(note);
      hit.mentions += note.mentions;
      if (note.name.length < hit.name.length) hit.name = note.name;
    } else {
      groups.push({
        name: note.name,
        keys: new Set(keys),
        aliases: new Set(keys),
        notes: [note],
        mentions: note.mentions,
      });
    }
  }
  return groups.sort((a, b) => b.mentions - a.mentions);
}

function buildMergeInput(sourceName: string, groups: RoleGroup[]): string {
  const blocks = groups.slice(0, MAX_MERGE_GROUPS).map((group) => {
    const aliasList = [...group.aliases]
      .filter((key) => key && key !== normalizeName(group.name))
      .slice(0, 4);
    const aliasText = aliasList.length ? `｜其他称呼：${aliasList.join('、')}` : '';
    const notes = group.notes
      .slice(0, NOTES_PER_ROLE)
      .map((note, index) => `  ${index + 1}. ${note.summary}${note.quote ? `（台词：「${note.quote}」）` : ''}`)
      .join('\n');
    return `### ${group.name}${aliasText}｜出现 ${group.mentions} 次\n${notes}`;
  });
  return `作品：${sourceName}\n\n${blocks.join('\n\n')}`;
}

function matchGroup(name: string, aliases: string[], groups: RoleGroup[]): RoleGroup | undefined {
  const keys = [name, ...aliases].map(normalizeName).filter(Boolean);
  return groups.find((group) => keys.some((key) => group.keys.has(key)));
}

// ---------------------------------------------------------------------------
// Card mapping
// ---------------------------------------------------------------------------

function toDraft(raw: Record<string, unknown>, fallbackName: string, sourceName: string): CharacterDraft {
  const name = str(raw.name, fallbackName) || fallbackName || '未命名角色';
  const greeting = str(raw.greeting);
  return {
    name,
    age: str(raw.age),
    identity: str(raw.identity),
    appearance: str(raw.appearance),
    personality: str(raw.personality),
    speechStyle: str(raw.speechStyle),
    background: str(raw.background),
    scenario: str(raw.scenario),
    currentGoal: str(raw.currentGoal),
    secret: str(raw.secret),
    taboos: str(raw.taboos),
    relation: str(raw.relation, '初识'),
    examples: str(raw.examples),
    greeting:
      greeting || `（${name}停下手里的动作，抬眼看过来。）\n\n「……你是来找我的？」`,
    altGreetings: strArray(raw.altGreetings).slice(0, 4),
    systemPrompt: str(raw.systemPrompt),
    creatorNotes: str(raw.creatorNotes) || `由《${sourceName}》蒸馏生成，请逐项核对后再保存。`,
    tags: strArray(raw.tags).slice(0, 8),
    defaultState: null,
    worldbookId: null,
    defaultModelId: null,
    sourceFormat: 'native',
  };
}

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------

function translateUser(index: number, total: number, glossary: string, text: string): string {
  const terms = glossary.trim();
  return `【术语表】
${terms || '（无，专有名词保留原文写法）'}

【原文 · 第 ${index + 1}/${total} 块】
${text}`;
}

function cardUser(role: DistilledRole, others: string[], sourceName: string): string {
  const roster = others.filter((name) => name && name !== role.name);
  return `来源：${sourceName}
同批其他角色（只用来区分，不要把他们的性格写进来）：${roster.join('、') || '无'}

角色：${role.name}
${role.aliases.length ? `别名：${role.aliases.join('、')}\n` : ''}证据块数：${role.mentions}

档案：
${role.summary}
${role.quote ? `\n代表性台词：「${role.quote}」` : ''}

请只输出这个角色的 JSON 对象。`;
}

async function mergeRoles(
  taskId: string,
  config: ModelConfig,
  sourceName: string,
  notes: RoleNote[],
  signal: AbortSignal,
): Promise<DistilledRole[]> {
  const groups = groupRoleNotes(notes);
  if (!groups.length) return [];

  pushLog(
    taskId,
    'info',
    `使用 [${config.name}] 合并 ${groups.length} 个候选角色（共 ${notes.length} 条草稿）…`,
  );

  let parsed: unknown[] = [];
  try {
    const raw = await callModel(
      config,
      MERGE_SYSTEM,
      buildMergeInput(sourceName, groups),
      signal,
      { temperature: 0.35, maxTokens: 3200, timeoutMs: 240_000 },
    );
    parsed = extractJsonArray(raw);
  } catch (error) {
    if (signal.aborted) throw error;
    pushLog(taskId, 'warn', `合并调用失败，改用本地去重结果：${messageOf(error)}`);
  }

  const merged: Array<{ name: string; aliases: string[]; summary: string; quote: string; mentions: number }> = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const name = str(raw.name);
    const summary = str(raw.summary) || str(raw.description);
    if (!name || summary.length < 20) continue;
    merged.push({
      name,
      aliases: strArray(raw.aliases).slice(0, 6),
      summary: summary.slice(0, 1200),
      quote: str(raw.quote).slice(0, 240),
      mentions: Math.max(1, Math.round(Number(raw.mentions) || 1)),
    });
  }

  // The merge call is a quality upgrade, not a dependency: fall back to the
  // locally grouped dossiers when the model returned nothing usable.
  if (!merged.length) {
    pushLog(taskId, 'warn', '合并结果不可用，改用本地分组');
    return groups.slice(0, MAX_ROLES).map((group) => ({
      id: `role-${crypto.randomUUID()}`,
      name: group.name,
      aliases: [...group.aliases]
        .filter((key) => key && key !== normalizeName(group.name))
        .slice(0, 4),
      summary: group.notes.map((note) => note.summary).join(' ').slice(0, 900),
      quote: group.notes.find((note) => note.quote)?.quote ?? '',
      mentions: group.mentions,
      status: 'pending' as const,
      card: null,
      error: null,
    }));
  }

  return merged
    .map((item) => {
      const group = matchGroup(item.name, item.aliases, groups);
      return {
        id: `role-${crypto.randomUUID()}`,
        name: item.name,
        aliases: item.aliases.filter((alias) => alias !== item.name),
        summary: item.summary,
        quote: item.quote,
        // Trust our own counting over the model's arithmetic.
        mentions: Math.max(item.mentions, group?.mentions ?? 1),
        status: 'pending' as const,
        card: null,
        error: null,
      };
    })
    .filter((role) => role.mentions >= MIN_MENTIONS)
    .slice(0, MAX_ROLES);
}

async function runTask(taskId: string): Promise<void> {
  const runner = runners.get(taskId);
  const state = work.get(taskId);
  const task = tasks.get(taskId);
  if (!runner || !state || !task) return;

  const { signal } = runner.controller;

  try {
    const distillConfig = resolveModel(task.distillModelId);
    const translateConfig = task.translate ? resolveModel(task.translateModelId) : null;

    // --- 1. 预处理 --------------------------------------------------------
    patch(taskId, { status: 'running', stage: 'preprocess' });
    pushLog(taskId, 'info', `预处理：读取并切分为 ${state.chunks.length} 块，抽取预览…`);
    await new Promise((resolve) => setTimeout(resolve, 160));
    pushLog(taskId, 'success', `预处理完成：${state.chunks.length} 块 / ${task.sourceChars.toLocaleString()} 字`);

    // --- 2. 翻译（可选） --------------------------------------------------
    if (task.translate) {
      if (!translateConfig) throw new Error('翻译模型不可用，请重新选择后再试。');
      patch(taskId, { stage: 'translate' });
      pushLog(
        taskId,
        'info',
        `使用 [${translateConfig.name}] 开始翻译：${state.chunks.length} 块${
          task.glossary.trim() ? '（已附带术语表）' : ''
        }`,
      );
      const limit = concurrencyLimit();
      for (let start = 0; start < state.chunks.length; start += limit) {
        if (runner.cancelled) throw new CancelledError();
        const batch = state.chunks
          .slice(start, start + limit)
          .map((text, offset) => ({ text, index: start + offset }));

        await Promise.all(
          batch.map(async ({ text, index }) => {
            pushLog(
              taskId,
              'info',
              `使用 [${translateConfig.name}] 正在翻译第 ${index + 1}/${state.chunks.length} 块…`,
            );
            try {
              const translated = await callModel(
                translateConfig,
                TRANSLATE_SYSTEM,
                translateUser(index, state.chunks.length, task.glossary, text),
                signal,
                { temperature: 0.2, maxTokens: 3200 },
              );
              const usable = translated.length > 20 ? translated : text;
              state.translated[index] = usable;
              if (index === 0) task.preview = usable.slice(0, PREVIEW_CHARS);
            } catch (error) {
              if (signal.aborted || runner.cancelled) throw error;
              state.translated[index] = text;
              pushLog(
                taskId,
                'warn',
                `第 ${index + 1} 块翻译失败，已回退原文：${messageOf(error)}`,
              );
            }
            const chunk = task.chunks[index];
            if (chunk && chunk.status === 'pending') chunk.status = 'translated';
            task.translatedChunks += 1;
            publish(taskId);
          }),
        );
      }
      pushLog(
        taskId,
        'success',
        `翻译完成：${task.translatedChunks}/${state.chunks.length} 块`,
      );
    }

    if (runner.cancelled) throw new CancelledError();

    // --- 3. 角色提炼 ------------------------------------------------------
    patch(taskId, { stage: 'extract' });
    pushLog(taskId, 'info', `使用 [${distillConfig.name}] 开始逐块提炼角色`);
    const limit = concurrencyLimit();

    for (let start = 0; start < state.chunks.length; start += limit) {
      if (runner.cancelled) throw new CancelledError();
      const batch = state.chunks
        .slice(start, start + limit)
        .map((_, offset) => start + offset);

      await Promise.all(
        batch.map(async (index) => {
          const source = task.translate ? state.translated[index] ?? state.chunks[index] : state.chunks[index];
          pushLog(
            taskId,
            'info',
            `使用 [${distillConfig.name}] 正在提炼第 ${index + 1}/${state.chunks.length} 块…`,
          );
          try {
            const raw = await callModel(
              distillConfig,
              EXTRACT_SYSTEM,
              `第 ${index + 1}/${state.chunks.length} 块：${rosterHint(state)}\n\n${source}`,
              signal,
              { temperature: 0.3, maxTokens: 1800 },
            );
            const notes = parseRoleNotes(raw);
            state.roleNotes[index] = notes;
            absorbNotes(state, notes);
            const chunk = task.chunks[index];
            if (chunk) chunk.status = 'done';
          } catch (error) {
            if (signal.aborted || runner.cancelled) throw error;
            state.roleNotes[index] = [];
            const chunkIndex = task.chunks[index];
            if (chunkIndex) chunkIndex.status = 'failed';
            pushLog(
              taskId,
              'warn',
              `第 ${index + 1} 块提炼失败，已跳过：${messageOf(error)}`,
            );
          }
          task.chunkDone = task.chunks.filter((chunk) => chunk.status === 'done').length;
          publish(taskId);
        }),
      );
    }

    const notes = state.roleNotes.flat();
    if (!notes.length) {
      throw new Error('所有分块都没有提炼出角色：换一段有对话的文本，或换一个模型重试。');
    }

    const roles = await mergeRoles(taskId, distillConfig, task.sourceName, notes, signal);
    if (!roles.length) {
      throw new Error('角色名录为空：模型没有给出可用的角色，请换一个模型重试。');
    }
    patch(taskId, { roles });
    pushLog(taskId, 'success', `角色提炼完成：识别出 ${roles.length} 个角色`);

    if (runner.cancelled) throw new CancelledError();

    // --- 4. 生成卡片 ------------------------------------------------------
    patch(taskId, { stage: 'cards' });
    pushLog(
      taskId,
      'info',
      `使用 [${distillConfig.name}] 开始生成角色卡：共 ${roles.length} 张`,
    );
    const roster = roles.map((role) => role.name);

    for (let index = 0; index < roles.length; index += 1) {
      if (runner.cancelled) throw new CancelledError();
      const role = roles[index];
      if (!role) continue;
      role.status = 'building';
      publish(taskId);
      pushLog(
        taskId,
        'info',
        `使用 [${distillConfig.name}] 正在生成「${role.name}」的角色卡（${index + 1}/${roles.length}）…`,
      );
      try {
        const raw = await callModel(
          distillConfig,
          CARD_SYSTEM,
          cardUser(role, roster, task.sourceName),
          signal,
          { temperature: 0.62, maxTokens: 2400, timeoutMs: CARD_TIMEOUT_MS },
        );
        const parsed = extractJsonObject(raw);
        if (!parsed) throw new Error('模型没有返回合法的 JSON 角色卡');
        role.card = toDraft(parsed, role.name, task.sourceName);
        role.status = 'ready';
        role.error = null;
        pushLog(taskId, 'success', `「${role.name}」的角色卡已生成`);
      } catch (error) {
        if (signal.aborted || runner.cancelled) throw error;
        role.status = 'failed';
        role.error = messageOf(error);
        pushLog(taskId, 'warn', `「${role.name}」生成失败：${role.error}`);
      }
      publish(taskId);
    }

    const ready = roles.filter((role) => role.status === 'ready').length;
    if (!ready) throw new Error('所有角色的卡片都生成失败了，请换一个模型重试。');

    patch(taskId, { stage: 'done', status: 'finished' });
    pushLog(taskId, 'success', `蒸馏完成：${ready} 张角色卡等待审核`);
  } catch (error) {
    if (runner.cancelled || signal.aborted) {
      patch(taskId, { status: 'finished', stage: 'cancelled' });
      pushLog(taskId, 'warn', '任务已取消');
    } else {
      const message = messageOf(error);
      patch(taskId, { status: 'finished', stage: 'failed', error: message });
      pushLog(taskId, 'error', `蒸馏失败：${message}`);
    }
  } finally {
    const finished = tasks.get(taskId);
    if (finished) {
      for (const role of finished.roles) {
        if (role.status === 'building') role.status = 'pending';
      }
    }
    work.delete(taskId);
    runners.delete(taskId);
    publish(taskId);
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function listCharacterDistillTasks(limit = 30): CharacterDistillTask[] {
  return [...tasks.values()]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, limit)
    .map(cloneTask);
}

export function getCharacterDistillTask(id: string): CharacterDistillTask | null {
  const task = tasks.get(id);
  return task ? cloneTask(task) : null;
}

export async function startCharacterDistill(input: CharacterDistillInput): Promise<CharacterDistillTask> {
  if (!listModels().length) {
    throw new Error('还没有可用的模型：请先在 设置 → 模型 中配置一个，再开始蒸馏。');
  }
  const distillConfig = resolveModel(input.distillModelId);
  const translate = Boolean(input.translate);
  const translateConfig = translate ? resolveModel(input.translateModelId) : null;

  const sourcePath = path.resolve(input.sourcePath);
  const stat = await fs.stat(sourcePath);
  if (!stat.isFile()) throw new Error('请选择一个文本文件（.txt / .md）。');
  const raw = await fs.readFile(sourcePath, 'utf8');
  const whole = raw.replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim();
  if (whole.length < 400) throw new Error('文本太短，至少需要 400 字才能提炼角色。');
  const text = input.range
    ? whole.slice(Math.max(0, input.range.start), Math.min(whole.length, input.range.end)).trim()
    : whole;
  if (text.length < 400) throw new Error('这段文本太短（不足 400 字），换一段再试。');
  if (text.length > MAX_SOURCE_CHARS) {
    throw new Error(
      `文本有 ${text.length.toLocaleString()} 字，超过单任务上限 ${MAX_SOURCE_CHARS.toLocaleString()} 字。请先按卷拆成几个文件，每个文件单独蒸馏。`,
    );
  }

  // 块大小跟着模型上下文走：8K 模型约 4.5k 字，32K 模型到 12k 字上限。
  // 翻译模型上下文更小时，按更小的那个切，避免译文请求被截断。
  const chunkSize = Math.min(
    charsPerChunk(distillConfig.numCtx),
    translate && translateConfig ? charsPerChunk(translateConfig.numCtx) : MAX_CHUNK_CHARS,
  );
  const chunks = splitSource(text, chunkSize);
  const taskChunks: CharacterDistillChunk[] = chunks.map((_, index) => ({
    index,
    status: 'pending',
  }));

  const sourceName = input.nameHint?.trim() || path.basename(sourcePath);
  const task: CharacterDistillTask = {
    id: `cdistill-${crypto.randomUUID()}`,
    sourceName,
    sourceChars: text.length,
    translateModelId: translateConfig ? input.translateModelId ?? null : null,
    translateModelName: translateConfig?.name ?? '未启用',
    distillModelId: input.distillModelId ?? null,
    distillModelName: distillConfig.name,
    translate,
    glossary: input.glossary?.trim() ?? '',
    stage: 'queued',
    status: 'pending',
    chunkTotal: chunks.length,
    chunkDone: 0,
    translatedChunks: 0,
    chunks: taskChunks,
    roles: [],
    preview: text.slice(0, PREVIEW_CHARS),
    logs: [],
    error: null,
    createdAt: now(),
    updatedAt: now(),
  };

  tasks.set(task.id, task);
  work.set(task.id, {
    chunks,
    translated: new Array<string>(chunks.length).fill(''),
    roleNotes: Array.from({ length: chunks.length }, () => [] as RoleNote[]),
    roster: new Map<string, RosterEntry>(),
  });
  runners.set(task.id, { cancelled: false, controller: new AbortController() });

  pushLog(
    task.id,
    'info',
    `载入《${sourceName}》：${text.length.toLocaleString()} 字，按上下文切成 ${chunks.length} 块（每块约 ${Math.round(
      text.length / chunks.length,
    ).toLocaleString()} 字）`,
  );
  pushLog(task.id, 'info', `提炼模型：${distillConfig.name}`);
  if (translate) {
    pushLog(
      task.id,
      'info',
      `翻译模型：${translateConfig?.name ?? '未启用'}${input.glossary?.trim() ? '（术语表已启用）' : ''}`,
    );
  } else {
    pushLog(task.id, 'info', '跳过翻译，直接用原文提炼');
  }

  void runTask(task.id);
  return cloneTask(task);
}

export function cancelCharacterDistill(id: string): CharacterDistillTask {
  const task = tasks.get(id);
  if (!task) throw new Error('任务不存在');
  const runner = runners.get(id);
  if (runner) {
    runner.cancelled = true;
    runner.controller.abort();
    const next = patch(id, { status: 'finished', stage: 'cancelled' }) ?? task;
    return cloneTask(next);
  }
  if (task.status !== 'finished') {
    const next = patch(id, { status: 'finished', stage: 'cancelled' }) ?? task;
    return cloneTask(next);
  }
  return cloneTask(task);
}
