/**
 * Shared contracts between the Electron main process, the preload bridge and
 * the React renderer. This file must stay free of Node/DOM imports so both
 * sides can compile it.
 */

export type ProviderKind = 'ollama' | 'openai' | 'anthropic' | 'gemini';

export type ContentMode = 'general' | 'mature' | 'unrestricted';
export type AnimationMode = 'smooth' | 'standard' | 'off';

/**
 * Colour palettes. `data-theme` carries the palette name while `data-tone`
 * carries the dark/light semantics the platform needs (color-scheme, autofill,
 * shadows). Keeping them separate is what stops a light palette from inheriting
 * dark-mode scrollbars and inset highlights.
 */
export type ThemePalette = 'deepSpace' | 'midnight' | 'warmGray' | 'paper' | 'celadon';
export type ThemeTone = 'dark' | 'light';
/** `system` resolves to a concrete palette before it reaches the DOM. */
export type ThemeMode = ThemePalette | 'system';

export type MessageRole = 'system' | 'user' | 'assistant';

/** Interface density. `null` means the user has not chosen yet. */
export type UiMode = 'simple' | 'detailed';

// ---------------------------------------------------------------------------
// Error contract (P0)
// ---------------------------------------------------------------------------

export type AppErrorCode =
  | 'auth'
  | 'model-not-found'
  | 'bad-url'
  | 'rate-limit'
  | 'network'
  | 'cancelled'
  | 'bad-request'
  | 'server'
  | 'unknown';

/**
 * Structured error shared across IPC. The renderer must never have to parse a
 * flat string to decide how to present a failure.
 */
export interface AppErrorPayload {
  code: AppErrorCode;
  /** Short, user-facing sentence. */
  message: string;
  /** Raw response / JSON for the "查看详情" drawer, already sanitised. */
  detail?: string;
  status?: number;
  retryable?: boolean;
  provider?: string;
  /** The URL that was actually requested, for troubleshooting. */
  endpoint?: string;
}

export type AppResult<T> = { ok: true; data: T } | { ok: false; error: AppErrorPayload };

export interface ModelTestResult {
  ok: boolean;
  message: string;
  at: number;
  latencyMs?: number;
}

export interface ModelConfig {
  id: string;
  name: string;
  provider: ProviderKind;
  baseUrl: string;
  model: string;
  /** Only present in drafts. Persisted API keys never leave the main process. */
  apiKey?: string;
  hasApiKey: boolean;
  contextLength: number;
  temperature: number;
  topP: number;
  repeatPenalty: number;
  maxTokens: number;
  numCtx: number;
  createdAt: number;
  updatedAt: number;
  lastTest?: ModelTestResult | null;
}

export interface ModelConfigInput {
  id?: string;
  name: string;
  provider: ProviderKind;
  baseUrl: string;
  model: string;
  apiKey?: string;
  clearApiKey?: boolean;
  contextLength: number;
  temperature: number;
  topP: number;
  repeatPenalty: number;
  maxTokens: number;
  numCtx: number;
}

export interface Character {
  id: string;
  name: string;
  age: string;
  identity: string;
  appearance: string;
  personality: string;
  speechStyle: string;
  background: string;
  scenario: string;
  currentGoal: string;
  secret: string;
  taboos: string;
  relation: string;
  examples: string;
  greeting: string;
  altGreetings: string[];
  systemPrompt: string;
  creatorNotes: string;
  tags: string[];
  defaultState: GameState | null;
  worldbookId: string | null;
  defaultModelId: string | null;
  avatarPath: string | null;
  sourceFormat: 'native' | 'sillytavern-v2' | 'sillytavern-v3';
  cardJson?: unknown;
  createdAt: number;
  updatedAt: number;
}

export type CharacterDraft = Omit<
  Character,
  'id' | 'createdAt' | 'updatedAt' | 'avatarPath' | 'cardJson' | 'hasAvatar'
> & {
  id?: string;
  avatarPath?: string | null;
  cardJson?: unknown;
};

export interface Persona {
  id: string;
  name: string;
  identity: string;
  appearance: string;
  relation: string;
  knownInfo: string;
  taboos: string;
  isDefault: boolean;
  createdAt: number;
  updatedAt: number;
}

export type PersonaDraft = Omit<Persona, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };

export interface WorldbookEntry {
  id: string;
  worldbookId: string;
  keywords: string[];
  secondaryKeywords: string[];
  priority: number;
  /** SillyTavern-compatible injection position. */
  position: 'before_char' | 'after_char' | 'before_history' | 'at_depth';
  constant: boolean;
  content: string;
  enabled: boolean;
  order: number;
  caseSensitive: boolean;
  createdAt: number;
  updatedAt: number;
}

export type WorldbookEntryDraft = Omit<WorldbookEntry, 'id' | 'worldbookId' | 'createdAt' | 'updatedAt'> & {
  id?: string;
};

export interface Worldbook {
  id: string;
  name: string;
  description: string;
  source: 'native' | 'sillytavern';
  entries: WorldbookEntry[];
  createdAt: number;
  updatedAt: number;
}

export interface WorldbookSummary {
  id: string;
  name: string;
  description: string;
  source: 'native' | 'sillytavern';
  entryCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface WorldbookDraft {
  id?: string;
  name: string;
  description: string;
}

export interface Quest {
  id: string;
  title: string;
  status: 'active' | 'done' | 'failed';
  detail?: string;
}

export interface Thread {
  id: string;
  title: string;
  status: 'open' | 'resolved';
  detail?: string;
}

export interface StateItem {
  name: string;
  quantity?: number;
  note?: string;
}

export interface GameState {
  time: string;
  location: string;
  present: string[];
  affection: number;
  quests: Quest[];
  flags: Record<string, string | number | boolean>;
  items: StateItem[];
  threads: Thread[];
}

export interface ChatSummary {
  id: string;
  title: string;
  characterId: string;
  personaId: string | null;
  modelId: string | null;
  presetId: string | null;
  scene: string;
  messageCount: number;
  lastMessage: string;
  createdAt: number;
  updatedAt: number;
  branchOfChatId: string | null;
  ooc: boolean;
}

export interface Chat {
  id: string;
  title: string;
  characterId: string;
  personaId: string | null;
  modelId: string | null;
  presetId: string | null;
  scene: string;
  activeLeafId: string | null;
  branchOfChatId: string | null;
  branchFromMessageId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface MessageMeta {
  ooc?: boolean;
  model?: string;
  provider?: string;
  tokens?: number;
  error?: string;
  greeting?: boolean;
  regenerated?: boolean;
  imported?: boolean;
  sendDate?: number;
  original?: Record<string, unknown>;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  parentId: string | null;
  role: MessageRole;
  content: string;
  createdAt: number;
  meta: MessageMeta;
}

export type MemoryKind = 'summary' | 'long' | 'pinned' | 'thread';

export interface Memory {
  id: string;
  chatId: string;
  kind: MemoryKind;
  content: string;
  importance: number;
  pinned: boolean;
  turn: number;
  createdAt: number;
  updatedAt: number;
}

export interface MemoryDraft {
  id?: string;
  kind: MemoryKind;
  content: string;
  importance: number;
  pinned: boolean;
}

export type PromptBlockKind =
  | 'text'
  | 'worldbook'
  | 'state'
  | 'memory'
  | 'history'
  | 'input'
  | 'skills';

export interface PromptBlock {
  id: string;
  label: string;
  description?: string;
  role: 'system';
  enabled: boolean;
  order: number;
  kind: PromptBlockKind;
  template: string;
}

export interface PromptTemplates {
  ooc: string;
  stateUpdate: string;
  memorySummary: string;
  memoryExtract: string;
  greeting: string;
  continue: string;
  regenerate: string;
  title: string;
}

export interface PromptPreset {
  id: string;
  name: string;
  description: string;
  target: 'deepseek' | 'ollama' | 'custom';
  isBuiltin: boolean;
  maxWorldEntries: number;
  blocks: PromptBlock[];
  templates: PromptTemplates;
  updatedAt: number;
}

export interface AppSettings {
  contentMode: ContentMode;
  theme: ThemeMode;
  animationMode: AnimationMode;
  activeCharacterId: string | null;
  activePersonaId: string | null;
  activeModelId: string | null;
  activePresetId: string | null;
  autoSummary: boolean;
  autoSummaryEvery: number;
  autoState: boolean;
  streamingIntervalMs: number;
  sendOnEnter: boolean;
  showTokenCounts: boolean;
  userDisplayName: string;
  onboardingDone: boolean;
  /** null = never chosen; the onboarding flow fills it in. */
  uiMode: UiMode | null;
  /** Guards the one-time skill coach-mark tour. */
  skillTourDone: boolean;
  skillConcurrency: number;
  /** Distilled drafts are committed only after review unless this is on. */
  skillAutoReview: boolean;
  /** Number of bound skills above which on-demand preselection kicks in. */
  skillLazyThreshold: number;
  /** Master switch: when off, no behaviour module reaches the model. */
  skillsInPrompt: boolean;
  /** Custom accent colour (hex) layered on top of the palette; null = palette default. */
  customAccent: string | null;
}

export interface PromptResolvedBlock {
  id: string;
  label: string;
  kind: PromptBlockKind;
  enabled: boolean;
  content: string;
  tokens: number;
  role: 'system' | 'user' | 'assistant';
}

export interface PromptPreview {
  presetId: string;
  presetName: string;
  modelId: string | null;
  modelName: string;
  provider: ProviderKind | 'none';
  blocks: PromptResolvedBlock[];
  messages: Array<{ role: MessageRole; content: string }>;
  systemPrompt: string;
  totalTokens: number;
  contextLength: number;
  contextPercent: number;
  worldbookHits: WorldbookEntry[];
  estimatedOutputTokens: number;
  ooc: boolean;
  assembledAt: number;
}

export interface ChatBundle {
  chat: Chat;
  character: Character;
  persona: Persona | null;
  messages: ChatMessage[];
  state: GameState;
  memories: Memory[];
  model: ModelConfig | null;
  preset: PromptPreset | null;
}

export interface ChatTree {
  chatId: string;
  activeLeafId: string | null;
  messages: ChatMessage[];
}

export interface BootstrapPayload {
  characters: Character[];
  personas: Persona[];
  chats: ChatSummary[];
  worldbooks: WorldbookSummary[];
  models: ModelConfig[];
  presets: PromptPreset[];
  settings: AppSettings;
  appVersion: string;
  dataDir: string;
  platform: NodeJS.Platform | string;
  encryptionAvailable: boolean;
}

export interface StreamUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  contextLength: number;
  contextPercent: number;
}

export interface StreamEvent {
  requestId: string;
  chatId: string;
  messageId: string;
  type: 'delta' | 'done' | 'error' | 'start';
  delta?: string;
  usage?: StreamUsage;
  error?: string;
  modelName?: string;
}

export interface ChatStateEvent {
  chatId: string;
  state?: GameState;
  error?: string;
  reason?: 'auto' | 'manual';
}

export interface ChatMemoryEvent {
  chatId: string;
  memories?: Memory[];
  error?: string;
  reason?: 'auto' | 'manual';
}

export interface SendChatInput {
  chatId: string;
  content: string;
  ooc: boolean;
  tempInstruction?: string;
  modelId?: string | null;
  personaId?: string | null;
}

export interface SendChatResult {
  requestId: string;
  userMessage: ChatMessage | null;
  assistantMessage: ChatMessage;
  preview: PromptPreview;
}

export interface RegenerateInput {
  chatId: string;
  messageId: string;
  tempInstruction?: string;
  modelId?: string | null;
}

export interface ContinueInput {
  chatId: string;
  tempInstruction?: string;
  modelId?: string | null;
}

export interface PreviewInput {
  chatId: string;
  content?: string;
  ooc?: boolean;
  tempInstruction?: string;
  modelId?: string | null;
  personaId?: string | null;
  messageId?: string;
  mode?: 'send' | 'regenerate' | 'continue';
  /** Optional state/memory request preview, useful for debugging templates. */
  kind?: 'roleplay' | 'state' | 'memory';
}

export interface StateUpdateInput {
  chatId: string;
  reason?: 'auto' | 'manual';
}

export interface MemoryUpdateInput {
  chatId: string;
  reason?: 'auto' | 'manual';
  mode?: 'summary' | 'extract' | 'both';
}

export interface DeleteMessageResult {
  deletedIds: string[];
  activeLeafId: string | null;
}

export interface ImportCharacterResult {
  character: Character;
  worldbook: Worldbook | null;
}

// ---------------------------------------------------------------------------
// Skills — behavioural modules (how a character acts), not a second card
// ---------------------------------------------------------------------------

export type SkillSource = 'manual' | 'distilled' | 'imported';
export type SkillDraftStatus = 'pending' | 'approved' | 'rejected';
export type SkillTaskStage =
  | 'queued'
  | 'stage1'
  | 'stage2'
  | 'review'
  | 'done'
  | 'failed'
  | 'cancelled';
export type SkillTaskStatus = 'pending' | 'running' | 'paused' | 'finished';

export interface Skill {
  id: string;
  /** null = global, reusable across characters. */
  characterId: string | null;
  name: string;
  description: string;
  whenToUse: string;
  body: string;
  tags: string[];
  enabled: boolean;
  currentVersion: number;
  source: SkillSource;
  createdAt: number;
  updatedAt: number;
}

export interface SkillDraftInput {
  id?: string;
  characterId?: string | null;
  name: string;
  description?: string;
  whenToUse?: string;
  body: string;
  tags?: string[];
  source?: SkillSource;
}

export interface SkillVersion {
  id: string;
  skillId: string;
  version: number;
  name: string;
  description: string;
  body: string;
  note: string;
  createdAt: number;
}

export interface SkillDraft {
  id: string;
  taskId: string | null;
  characterId: string | null;
  name: string;
  description: string;
  whenToUse: string;
  body: string;
  /** Non-null means this is a revision of an existing skill. */
  diffOf: string | null;
  status: SkillDraftStatus;
  createdAt: number;
}

export interface SkillTaskChunk {
  index: number;
  status: 'pending' | 'done' | 'failed';
  summary: string;
}

export interface SkillTask {
  id: string;
  characterId: string | null;
  sourceName: string;
  sourceChars: number;
  modelId: string | null;
  stage: SkillTaskStage;
  status: SkillTaskStatus;
  chunkTotal: number;
  chunkDone: number;
  chunks: SkillTaskChunk[];
  error: string | null;
  draftId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface SkillBundle {
  skills: Skill[];
  /** Skills bound to the character with their binding state. */
  bindings: Array<{ skillId: string; enabled: boolean; sortOrder: number }>;
  globalSkills: Skill[];
}

export interface SkillDistillInput {
  /** Absolute path of a .txt / .md source file inside the workspace. */
  sourcePath: string;
  characterId?: string | null;
  modelId?: string | null;
  /** Name hint for the produced skill. */
  nameHint?: string;
  /** Non-null = revise this existing skill instead of creating one. */
  reviseSkillId?: string | null;
  mode?: 'skill' | 'galgame';
  /** Distil only this character range of the source (see app.skillSourceInfo). */
  range?: { start: number; end: number } | null;
}

// ---------------------------------------------------------------------------
// 蒸馏工坊 — 长文本 -> 预处理 -> 翻译（可选） -> 多角色提炼 -> 角色卡片
//
// 参考「造梦」的 host-driven 管线：先分块，再逐块抽取、合并成权威名录，最后
// 逐个角色物化。区别在于本应用的产物是 SillyTavern 角色卡草稿，而不是人物包，
// 所以每个角色都带一张可直接进编辑器的 CharacterDraft。
// ---------------------------------------------------------------------------

/** Pipeline order; the wizard renders exactly these nodes as a stepper. */
export type CharacterDistillStage =
  | 'queued'
  | 'preprocess'
  | 'translate'
  | 'extract'
  | 'cards'
  | 'done'
  | 'failed'
  | 'cancelled';

export type DistillLogKind = 'info' | 'success' | 'warn' | 'error';

/** One line of the live log under the stepper. */
export interface DistillLogEntry {
  seq: number;
  at: number;
  kind: DistillLogKind;
  text: string;
}

export type DistillRoleStatus = 'pending' | 'building' | 'ready' | 'failed';

/** A role found in the source, plus the card built from it. */
export interface DistilledRole {
  id: string;
  name: string;
  /** Other names the source used for the same role. */
  aliases: string[];
  /** Merged dossier: who they are and how they behave, evidence-only. */
  summary: string;
  /** The line that sounds most like them; shown on the thumbnail. */
  quote: string;
  /** How many chunks mentioned this role — the confidence proxy. */
  mentions: number;
  status: DistillRoleStatus;
  /** Null until the card stage finishes for this role. */
  card: CharacterDraft | null;
  error: string | null;
}

export interface CharacterDistillChunk {
  index: number;
  /** `translated` = translation pass done, still awaiting extraction. */
  status: 'pending' | 'translated' | 'done' | 'failed';
}

export interface CharacterDistillTask {
  id: string;
  sourceName: string;
  sourceChars: number;
  /** null = 当前全局模型. */
  translateModelId: string | null;
  /** Resolved display name, so the log can say 使用 [DeepSeek] … */
  translateModelName: string;
  distillModelId: string | null;
  distillModelName: string;
  translate: boolean;
  /** Raw 术语表 lines, forwarded to the translation prompt. */
  glossary: string;
  stage: CharacterDistillStage;
  status: 'pending' | 'running' | 'finished';
  chunkTotal: number;
  /** Chunks that finished the extraction pass. */
  chunkDone: number;
  /** Chunks that finished the translation pass. */
  translatedChunks: number;
  chunks: CharacterDistillChunk[];
  roles: DistilledRole[];
  /** Opening of the source, for the scanning-line preview. */
  preview: string;
  logs: DistillLogEntry[];
  error: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface CharacterDistillInput {
  /** Absolute path of a .txt / .md source file. */
  sourcePath: string;
  /** null / undefined = 当前全局模型. */
  translateModelId?: string | null;
  distillModelId?: string | null;
  /** false = skip the translation pass entirely. */
  translate?: boolean;
  glossary?: string;
  nameHint?: string;
  /** Distil only this character range of the source (see app.skillSourceInfo). */
  range?: { start: number; end: number } | null;
}

export interface DistillExportResult {
  dir: string;
  files: string[];
}

export interface ImportChatResult {
  chat: ChatSummary;
  messages: number;
}

export interface BranchChatInput {
  chatId: string;
  messageId: string;
}

export interface CreateChatInput {
  characterId: string;
  personaId?: string | null;
  modelId?: string | null;
  title?: string;
  scene?: string;
  greetingIndex?: number;
}

export interface UpdateChatInput {
  id: string;
  title?: string;
  scene?: string;
  personaId?: string | null;
  modelId?: string | null;
  presetId?: string | null;
}

export type AppEventMap = {
  stream: StreamEvent;
  'state:updated': ChatStateEvent;
  'memory:updated': ChatMemoryEvent;
  'skill:task': SkillTask;
  'character:distill': CharacterDistillTask;
  'window:maximized': boolean;
  'app:toast': { kind: 'info' | 'success' | 'error'; message: string };
};

export interface RoleplayApi {
  bootstrap(): Promise<BootstrapPayload>;
  window: {
    minimize(): Promise<void>;
    toggleMaximize(): Promise<boolean>;
    close(): Promise<void>;
    isMaximized(): Promise<boolean>;
  };
  characters: {
    create(draft: CharacterDraft): Promise<Character>;
    update(id: string, draft: Partial<CharacterDraft>): Promise<Character>;
    remove(id: string): Promise<void>;
    duplicate(id: string): Promise<Character>;
    importSillyTavern(): Promise<ImportCharacterResult | null>;
    importFromPath(path: string): Promise<ImportCharacterResult | null>;
    exportJson(id: string): Promise<string | null>;
    setAvatar(id: string): Promise<Character | null>;
    /** 蒸馏管线：长文本 -> 分块（可翻译） -> 多角色名录 -> 角色卡草稿。 */
    startDistill(input: CharacterDistillInput): Promise<CharacterDistillTask>;
    distillTasks(): Promise<CharacterDistillTask[]>;
    distillTask(id: string): Promise<CharacterDistillTask | null>;
    cancelDistill(id: string): Promise<CharacterDistillTask>;
    /** 把蒸馏出的角色卡批量写成 SillyTavern v2 JSON（用户选目录）。 */
    exportDistillCards(cards: CharacterDraft[]): Promise<DistillExportResult | null>;
  };
  personas: {
    create(draft: PersonaDraft): Promise<Persona>;
    update(id: string, draft: Partial<PersonaDraft>): Promise<Persona>;
    remove(id: string): Promise<void>;
  };
  worldbooks: {
    get(id: string): Promise<Worldbook | null>;
    create(draft: WorldbookDraft): Promise<Worldbook>;
    update(id: string, draft: Partial<WorldbookDraft>): Promise<Worldbook>;
    remove(id: string): Promise<void>;
    upsertEntry(worldbookId: string, draft: WorldbookEntryDraft): Promise<WorldbookEntry>;
    removeEntry(worldbookId: string, entryId: string): Promise<void>;
    importSillyTavern(): Promise<Worldbook | null>;
    exportJson(id: string): Promise<string | null>;
  };
  chats: {
    create(input: CreateChatInput): Promise<ChatBundle>;
    get(id: string): Promise<ChatBundle>;
    tree(id: string): Promise<ChatTree>;
    update(input: UpdateChatInput): Promise<ChatSummary>;
    remove(id: string): Promise<void>;
    send(input: SendChatInput): Promise<SendChatResult>;
    preview(input: PreviewInput): Promise<PromptPreview>;
    abort(chatId: string): Promise<void>;
    regenerate(input: RegenerateInput): Promise<SendChatResult>;
    continue(input: ContinueInput): Promise<SendChatResult>;
    editMessage(messageId: string, content: string): Promise<ChatMessage>;
    deleteMessage(messageId: string): Promise<DeleteMessageResult>;
    deleteToMessage(messageId: string): Promise<DeleteMessageResult>;
    switchBranch(chatId: string, leafId: string): Promise<void>;
    branch(input: BranchChatInput): Promise<ChatBundle>;
    exportJson(id: string): Promise<string | null>;
    importSillyTavern(characterId?: string): Promise<ImportChatResult | null>;
    importJson(characterId?: string): Promise<ImportChatResult | null>;
    setLeaf(chatId: string, leafId: string | null): Promise<void>;
  };
  state: {
    get(chatId: string): Promise<GameState>;
    save(chatId: string, state: GameState): Promise<GameState>;
    updateWithAI(input: StateUpdateInput): Promise<GameState | null>;
  };
  memories: {
    list(chatId: string): Promise<Memory[]>;
    upsert(chatId: string, draft: MemoryDraft): Promise<Memory>;
    remove(id: string): Promise<void>;
    togglePin(id: string): Promise<Memory>;
    updateWithAI(input: MemoryUpdateInput): Promise<Memory[] | null>;
  };
  models: {
    create(input: ModelConfigInput): Promise<ModelConfig>;
    update(id: string, input: Partial<ModelConfigInput>): Promise<ModelConfig>;
    remove(id: string): Promise<void>;
    test(id: string): Promise<ModelTestResult>;
    testDraft(input: ModelConfigInput): Promise<ModelTestResult>;
    setActive(id: string): Promise<void>;
  };
  presets: {
    save(preset: PromptPreset): Promise<PromptPreset>;
    reset(id: string): Promise<PromptPreset>;
    createFrom(id: string, name: string): Promise<PromptPreset>;
    setActive(id: string): Promise<void>;
  };
  settings: {
    update(patch: Partial<AppSettings>): Promise<AppSettings>;
    reorderBlocks(presetId: string, blockIds: string[]): Promise<PromptPreset>;
  };
  app: {
    openDataDir(): Promise<void>;
    getDataDir(): Promise<string>;
    assetUrl(path: string | null): string;
    copyText(text: string): Promise<void>;
    pickImage(): Promise<string | null>;
    pickTextFile(): Promise<string | null>;
    /** Length + safe segment size of a distillation source, so the UI can offer ranges. */
    skillSourceInfo(
      filePath: string,
      mode?: 'skill' | 'galgame',
    ): Promise<{ length: number; cap: number; segments: number }>;
    exportText(defaultName: string, content: string): Promise<string | null>;
    openExternal(url: string): Promise<void>;
  };
  skills: {
    list(characterId?: string | null): Promise<SkillBundle>;
    create(input: SkillDraftInput): Promise<Skill>;
    update(id: string, input: Partial<SkillDraftInput>, note?: string): Promise<Skill>;
    remove(id: string): Promise<void>;
    setEnabled(id: string, enabled: boolean): Promise<Skill>;
    bind(characterId: string, skillId: string, enabled?: boolean): Promise<void>;
    unbind(characterId: string, skillId: string): Promise<void>;
    versions(skillId: string): Promise<SkillVersion[]>;
    rollback(skillId: string, version: number): Promise<Skill>;
    drafts(characterId?: string | null): Promise<SkillDraft[]>;
    approveDraft(id: string): Promise<Skill>;
    rejectDraft(id: string): Promise<void>;
    startDistill(input: SkillDistillInput): Promise<SkillTask>;
    task(id: string): Promise<SkillTask | null>;
    tasks(): Promise<SkillTask[]>;
    pauseTask(id: string): Promise<SkillTask>;
    resumeTask(id: string): Promise<SkillTask>;
    cancelTask(id: string): Promise<SkillTask>;
    importSkillMd(characterId?: string | null): Promise<Skill | null>;
    exportSkillMd(id: string): Promise<string | null>;
  };
  events: {
    on<K extends keyof AppEventMap>(channel: K, listener: (payload: AppEventMap[K]) => void): () => void;
  };
}
