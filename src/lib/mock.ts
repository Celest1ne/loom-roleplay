import type {
  AppEventMap,
  AppSettings,
  BootstrapPayload,
  BranchChatInput,
  Character,
  CharacterDistillInput,
  CharacterDistillTask,
  CharacterDraft,
  Chat,
  ChatBundle,
  ChatMessage,
  ChatSummary,
  ContinueInput,
  CreateChatInput,
  DistillExportResult,
  GameState,
  ImportCharacterResult,
  ImportChatResult,
  Memory,
  MemoryDraft,
  MemoryUpdateInput,
  ModelConfig,
  ModelConfigInput,
  ModelTestResult,
  Persona,
  PersonaDraft,
  PreviewInput,
  PromptPreset,
  RegenerateInput,
  RoleplayApi,
  SendChatInput,
  SendChatResult,
  Skill,
  SkillBundle,
  SkillDraft,
  SkillDraftInput,
  SkillTask,
  SkillVersion,
  StateUpdateInput,
  UpdateChatInput,
  Worldbook,
  WorldbookDraft,
  WorldbookEntry,
  WorldbookEntryDraft,
  WorldbookSummary,
} from '@shared/types';
import {
  DEFAULT_PERSONA,
  DEFAULT_SETTINGS,
  DEFAULT_STATE,
  DEMO_WORLDBOOK,
  createDefaultModels,
  createDemoCharacter,
} from '@shared/constants';
import { createDefaultPresets, createFullPreset, createLitePreset } from '@shared/promptPresets';
import { buildRoleplayPrompt } from '../../electron/prompt';

/**
 * Browser-only preview backend. The packaged app always runs against the
 * Electron preload bridge; this keeps `npm run dev:web` useful for UI work and
 * makes the renderer testable without a native SQLite build.
 */

const now = Date.now();
const uid = (prefix: string) =>
  `${prefix}-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;

let characters: Character[] = [createDemoCharacter(now)];
let personas: Persona[] = [{ ...DEFAULT_PERSONA, createdAt: now, updatedAt: now }];
let models: ModelConfig[] = createDefaultModels(now).map((model) =>
  model.provider === 'openai' ? { ...model, hasApiKey: true } : model,
);
let presets: PromptPreset[] = createDefaultPresets(now);
let settings: AppSettings = {
  ...DEFAULT_SETTINGS,
  activeCharacterId: characters[0].id,
  activePersonaId: personas[0].id,
  activeModelId: models[0].id,
  activePresetId: presets[1]?.id ?? presets[0].id,
  onboardingDone: true,
};

let worldbook: Worldbook = {
  ...DEMO_WORLDBOOK,
  entries: DEMO_WORLDBOOK.entries.map((entry) => ({ ...entry })),
  createdAt: now,
  updatedAt: now,
};
let worldbooks: Worldbook[] = [worldbook];

/** Browser-preview skill store: enough to exercise the UI without a backend. */
let mockSkills: Skill[] = [
  {
    id: 'skill-preview-1',
    characterId: null,
    name: '情绪递进',
    description: '让角色的情绪变化有节奏，而不是一句话翻转。',
    whenToUse: '当角色需要从克制转向失控时',
    body:
      '每次情绪升级都必须搭一个生理细节：呼吸、手指、视线。\n先写身体反应，再写台词，最后才允许角色自己命名情绪。',
    tags: ['表演', '节奏'],
    enabled: true,
    currentVersion: 1,
    source: 'manual',
    createdAt: now,
    updatedAt: now,
  },
];
let mockSkillBindings: Array<{ characterId: string; skillId: string; enabled: boolean; sortOrder: number }> = [];
let mockSkillDrafts: SkillDraft[] = [];
let mockSkillVersions: SkillVersion[] = [];

const chatId = 'chat-demo';
const greetingId = 'msg-greeting';
const userId = 'msg-user';
const replyId = 'msg-reply';

let chat: Chat = {
  id: chatId,
  title: '雨夜的档案室',
  characterId: characters[0].id,
  personaId: personas[0].id,
  modelId: models[0].id,
  presetId: presets[1]?.id ?? presets[0].id,
  scene: characters[0].scenario,
  activeLeafId: replyId,
  branchOfChatId: null,
  branchFromMessageId: null,
  createdAt: now - 60_000,
  updatedAt: now,
};

let messages: ChatMessage[] = [
  {
    id: greetingId,
    chatId,
    parentId: null,
    role: 'assistant',
    content: characters[0].greeting,
    createdAt: now - 60_000,
    meta: { greeting: true, tokens: 142 },
  },
  {
    id: userId,
    chatId,
    parentId: greetingId,
    role: 'user',
    content: '这封信是今早出现在我门缝里的。火漆上的渡鸦……你应该认得。',
    createdAt: now - 50_000,
    meta: { tokens: 29 },
  },
  {
    id: replyId,
    chatId,
    parentId: userId,
    role: 'assistant',
    content:
      '艾拉接过信，没有立刻拆。她的拇指在火漆上停了很久，久到窗外的雨又密了一层。\n\n“这不是他的蜡。”她终于说，声音很轻，“至少，不是他活着的时候用的那一块。”\n\n她把信翻过来，灯光沿着纸背的折痕走。\n\n“坐吧。你今晚要是走了，明天这封信大概就不在你这儿了。”',
    createdAt: now - 40_000,
    meta: { tokens: 128, model: models[0].name, provider: models[0].provider },
  },
];

let state: GameState = JSON.parse(JSON.stringify(DEFAULT_STATE));
let memories: Memory[] = [
  {
    id: 'mem-summary',
    chatId,
    kind: 'summary',
    content:
      '雨夜，旅人带着一封没有署名的信来到旧钟楼档案室。信上的闭眼渡鸦火漆让艾拉确认它与二十年前的火灾有关。她允许旅人留下，但拒绝直接解释自己与失踪导师伊莱亚斯的关系。',
    importance: 4,
    pinned: false,
    turn: 1,
    createdAt: now - 30_000,
    updatedAt: now - 30_000,
  },
  {
    id: 'mem-pinned',
    chatId,
    kind: 'pinned',
    content: '艾拉右手腕有旧烧伤，她厌恶被称作“幸存者”。',
    importance: 5,
    pinned: true,
    turn: 1,
    createdAt: now - 29_000,
    updatedAt: now - 29_000,
  },
  {
    id: 'mem-thread',
    chatId,
    kind: 'thread',
    content: '钟楼在整点后会多敲一下，艾拉似乎知道原因。',
    importance: 4,
    pinned: false,
    turn: 1,
    createdAt: now - 28_000,
    updatedAt: now - 28_000,
  },
];

const listeners = new Map<string, Set<(payload: any) => void>>();
function emit<K extends keyof AppEventMap>(channel: K, payload: AppEventMap[K]) {
  listeners.get(channel)?.forEach((listener) => listener(payload));
}

const timers = new Map<string, ReturnType<typeof setInterval>>();

function summarize(chat: Chat): ChatSummary {
  const chatMessages = messages.filter((message) => message.chatId === chat.id);
  const last = [...chatMessages].sort((a, b) => a.createdAt - b.createdAt).slice(-1)[0];
  return {
    id: chat.id,
    title: chat.title,
    characterId: chat.characterId,
    personaId: chat.personaId,
    modelId: chat.modelId,
    presetId: chat.presetId,
    scene: chat.scene,
    messageCount: chatMessages.length,
    lastMessage: (last?.content ?? '').replace(/\s+/g, ' ').slice(0, 90),
    createdAt: chat.createdAt,
    updatedAt: chat.updatedAt,
    branchOfChatId: chat.branchOfChatId,
    ooc: Boolean(last?.meta.ooc),
  };
}

let chats: Chat[] = [chat];

function getCharacterOrThrow(id: string): Character {
  const character = characters.find((item) => item.id === id);
  if (!character) throw new Error('角色不存在');
  return character;
}

function currentBundle(id: string): ChatBundle {
  const target = chats.find((item) => item.id === id);
  if (!target) throw new Error('会话不存在');
  const character = getCharacterOrThrow(target.characterId);
  const path = pathMessages(id, target.activeLeafId);
  const model = models.find((item) => item.id === target.modelId) ?? models[0] ?? null;
  const preset = presets.find((item) => item.id === target.presetId) ?? presets[0] ?? null;
  return {
    chat: target,
    character,
    persona: personas.find((item) => item.id === target.personaId) ?? null,
    messages: path,
    state: JSON.parse(JSON.stringify(state)),
    memories: memories.filter((item) => item.chatId === id),
    model,
    preset,
  };
}

function pathMessages(id: string, leaf: string | null): ChatMessage[] {
  const map = new Map(messages.filter((message) => message.chatId === id).map((message) => [message.id, message]));
  const path: ChatMessage[] = [];
  let cursor = leaf;
  let guard = 0;
  while (cursor && guard < 500) {
    const message = map.get(cursor);
    if (!message) break;
    path.unshift(message);
    cursor = message.parentId;
    guard += 1;
  }
  return path;
}

function makePreview(input: PreviewInput) {
  const bundle = currentBundle(input.chatId);
  const model = models.find((item) => item.id === (input.modelId ?? bundle.chat.modelId)) ?? bundle.model;
  const preset = presets.find((item) => item.id === bundle.chat.presetId) ?? presets[0];
  const mode = input.mode ?? 'send';
  const lastUser = [...bundle.messages].reverse().find((message) => message.role === 'user');
  const preview = buildRoleplayPrompt({
    chat: bundle.chat,
    character: bundle.character,
    persona: bundle.persona,
    state: bundle.state,
    memories: bundle.memories,
    messages: bundle.messages,
    preset,
    model,
    worldbookEntries: worldbook.entries,
    contentMode: settings.contentMode,
    userDisplayName: settings.userDisplayName,
    draftContent: input.content,
    ooc: input.ooc ?? lastUser?.meta.ooc ?? false,
    tempInstruction: input.tempInstruction,
    mode,
  });
  return preview;
}

function replyText(input: string): string {
  return `艾拉没有立刻回答。她把台灯往你这边推了推，灯罩里的灰尘在光里浮了一层。\n\n“${input.slice(0, 36)}${input.length > 36 ? '……' : ''}”她重复了一遍，像是在确认这几个字的重量，“你总是把最麻烦的部分留到最后才说。”\n\n她起身走到窗边。雨沿着玻璃往下爬，把街灯切成一条一条的。\n\n“钟楼今晚会多敲一下。”她背对着你，声音低下去，“如果你想知道那封信是谁送来的，就别在第十二下之前睡着。”`;
}

function startMockStream(
  target: ChatBundle,
  assistant: ChatMessage,
  requestId: string,
  content: string,
): void {
  const text = replyText(content);
  let index = 0;
  const timer = setInterval(() => {
    const chunk = text.slice(index, index + 4);
    index += 4;
    if (chunk) {
      emit('stream', {
        requestId,
        chatId: target.chat.id,
        messageId: assistant.id,
        type: 'delta',
        delta: chunk,
        modelName: target.model?.name,
      });
    }
    if (index >= text.length) {
      clearInterval(timer);
      timers.delete(target.chat.id);
      const message = messages.find((item) => item.id === assistant.id);
      if (message) {
        message.content = text;
        message.meta = { ...message.meta, tokens: 130 };
      }
      emit('stream', {
        requestId,
        chatId: target.chat.id,
        messageId: assistant.id,
        type: 'done',
        usage: {
          promptTokens: 980,
          completionTokens: 130,
          totalTokens: 1110,
          contextLength: 8192,
          contextPercent: 14,
        },
        modelName: target.model?.name,
      });
      setTimeout(() => {
        state = {
          ...state,
          time: '凌晨 00:05',
          location: state.location,
          affection: Math.min(100, state.affection + 2),
        };
        emit('state:updated', { chatId: target.chat.id, state, reason: 'auto' });
      }, 900);
    }
  }, 32);
  timers.set(target.chat.id, timer);
}

export const mockApi: RoleplayApi = {
  async bootstrap(): Promise<BootstrapPayload> {
    const mainBook = worldbooks[0];
    const summaries: WorldbookSummary[] = worldbooks.map((book) => ({
      id: book.id,
      name: book.name,
      description: book.description,
      source: book.source,
      entryCount: book.entries.length,
      createdAt: book.createdAt,
      updatedAt: book.updatedAt,
    }));
    return {
      characters: characters.map((character) => ({ ...character })),
      personas: personas.map((persona) => ({ ...persona })),
      chats: chats.map(summarize),
      worldbooks: summaries,
      models: models.map((model) => ({ ...model })),
      presets: presets.map((preset) => ({ ...preset })),
      settings: { ...settings },
      appVersion: '1.0.0 · Web Preview',
      dataDir: '%APPDATA%\\Loom (浏览器预览使用内存数据)',
      platform: 'web',
      encryptionAvailable: false,
    };
  },
  window: {
    minimize: async () => undefined,
    toggleMaximize: async () => false,
    close: async () => undefined,
    isMaximized: async () => false,
  },
  characters: {
    async create(draft: CharacterDraft): Promise<Character> {
      const character: Character = {
        ...createDemoCharacter(now),
        ...draft,
        id: uid('char'),
        name: draft.name || '新角色',
        avatarPath: draft.avatarPath ?? null,
        cardJson: draft.cardJson,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      characters = [character, ...characters];
      settings = { ...settings, activeCharacterId: character.id };
      return character;
    },
    async update(id, draft): Promise<Character> {
      const index = characters.findIndex((item) => item.id === id);
      if (index < 0) throw new Error('角色不存在');
      characters[index] = { ...characters[index], ...draft, updatedAt: Date.now() };
      return characters[index];
    },
    async remove(id) {
      characters = characters.filter((item) => item.id !== id);
      chats = chats.filter((item) => item.characterId !== id);
    },
    async duplicate(id) {
      const source = getCharacterOrThrow(id);
      const copy: Character = {
        ...source,
        id: uid('char'),
        name: `${source.name} 副本`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      characters = [copy, ...characters];
      return copy;
    },
    async importSillyTavern(): Promise<ImportCharacterResult | null> {
      const source = characters[0];
      const imported: Character = {
        ...source,
        id: uid('char'),
        name: '薇拉 · 导入示例',
        sourceFormat: 'sillytavern-v2',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        avatarPath: null,
      };
      characters = [imported, ...characters];
      return { character: imported, worldbook };
    },
    async importFromPath(): Promise<ImportCharacterResult | null> {
      return null;
    },
    async exportJson() {
      const data = JSON.stringify(characters[0], null, 2);
      const blob = new Blob([data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${characters[0].name}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      return anchor.download;
    },
    async setAvatar() {
      return null;
    },
    async startDistill(input: CharacterDistillInput): Promise<CharacterDistillTask> {
      // The browser preview has no filesystem, so the pipeline cannot run here.
      throw new Error(`浏览器预览无法执行蒸馏（${input.sourcePath}），请在桌面端使用。`);
    },
    async distillTasks(): Promise<CharacterDistillTask[]> {
      return [];
    },
    async distillTask(): Promise<CharacterDistillTask | null> {
      return null;
    },
    async cancelDistill(): Promise<CharacterDistillTask> {
      throw new Error('浏览器预览没有可取消的蒸馏任务。');
    },
    async exportDistillCards(): Promise<DistillExportResult | null> {
      throw new Error('浏览器预览无法批量导出角色卡，请在桌面端使用。');
    },
  },
  personas: {
    async create(draft: PersonaDraft) {
      const persona: Persona = {
        ...DEFAULT_PERSONA,
        ...draft,
        id: uid('persona'),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      personas = [persona, ...personas];
      return persona;
    },
    async update(id, draft) {
      const index = personas.findIndex((item) => item.id === id);
      if (index < 0) throw new Error('人设不存在');
      personas[index] = { ...personas[index], ...draft, updatedAt: Date.now() };
      return personas[index];
    },
    async remove(id) {
      personas = personas.filter((item) => item.id !== id);
    },
  },
  worldbooks: {
    async get(id) {
      return worldbooks.find((book) => book.id === id) ?? null;
    },
    async create(draft: WorldbookDraft) {
      const book: Worldbook = {
        id: uid('worldbook'),
        name: draft.name,
        description: draft.description,
        source: 'native',
        entries: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      worldbooks = [book, ...worldbooks];
      return book;
    },
    async update(id, draft) {
      const index = worldbooks.findIndex((book) => book.id === id);
      if (index < 0) throw new Error('世界书不存在');
      worldbooks[index] = { ...worldbooks[index], ...draft, updatedAt: Date.now() };
      return worldbooks[index];
    },
    async remove(id) {
      worldbooks = worldbooks.filter((book) => book.id !== id);
    },
    async upsertEntry(worldbookId, draft: WorldbookEntryDraft) {
      const book = worldbooks.find((item) => item.id === worldbookId);
      if (!book) throw new Error('世界书不存在');
      const existingIndex = book.entries.findIndex((entry) => entry.id === draft.id);
      const entry: WorldbookEntry = {
        ...draft,
        id: draft.id ?? uid('wb-entry'),
        worldbookId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      if (existingIndex >= 0) book.entries[existingIndex] = entry;
      else book.entries.push(entry);
      book.updatedAt = Date.now();
      worldbook = book;
      return entry;
    },
    async removeEntry(worldbookId, entryId) {
      const book = worldbooks.find((item) => item.id === worldbookId);
      if (book) book.entries = book.entries.filter((entry) => entry.id !== entryId);
    },
    async importSillyTavern() {
      worldbooks = [worldbook, ...worldbooks];
      return worldbook;
    },
    async exportJson() {
      return null;
    },
  },
  chats: {
    async create(input: CreateChatInput) {
      const character = getCharacterOrThrow(input.characterId);
      const id = uid('chat');
      const created: Chat = {
        id,
        title: input.title || `${character.name} · 新会话`,
        characterId: character.id,
        personaId: input.personaId ?? settings.activePersonaId,
        modelId: input.modelId ?? settings.activeModelId,
        presetId: settings.activePresetId,
        scene: input.scene ?? character.scenario,
        activeLeafId: null,
        branchOfChatId: null,
        branchFromMessageId: null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      chats = [created, ...chats];
      const greeting: ChatMessage = {
        id: uid('msg'),
        chatId: id,
        parentId: null,
        role: 'assistant',
        content: character.greeting || '……',
        createdAt: Date.now(),
        meta: { greeting: true },
      };
      messages = [...messages, greeting];
      created.activeLeafId = greeting.id;
      state = JSON.parse(JSON.stringify(character.defaultState ?? DEFAULT_STATE));
      return currentBundle(id);
    },
    async get(id) {
      return currentBundle(id);
    },
    async tree(id) {
      const chat = chats.find((item) => item.id === id);
      if (!chat) throw new Error('会话不存在');
      return {
        chatId: id,
        activeLeafId: chat.activeLeafId,
        messages: messages.filter((message) => message.chatId === id),
      };
    },
    async update(input: UpdateChatInput) {
      const target = chats.find((item) => item.id === input.id);
      if (!target) throw new Error('会话不存在');
      Object.assign(target, {
        title: input.title ?? target.title,
        scene: input.scene ?? target.scene,
        personaId: input.personaId !== undefined ? input.personaId : target.personaId,
        modelId: input.modelId !== undefined ? input.modelId : target.modelId,
        presetId: input.presetId !== undefined ? input.presetId : target.presetId,
        updatedAt: Date.now(),
      });
      return summarize(target);
    },
    async remove(id) {
      chats = chats.filter((item) => item.id !== id);
      messages = messages.filter((message) => message.chatId !== id);
    },
    async send(input: SendChatInput): Promise<SendChatResult> {
      const bundle = currentBundle(input.chatId);
      const preview = makePreview(input);
      const user: ChatMessage = {
        id: uid('msg'),
        chatId: input.chatId,
        parentId: bundle.chat.activeLeafId,
        role: 'user',
        content: input.content,
        createdAt: Date.now(),
        meta: { ooc: input.ooc },
      };
      const assistant: ChatMessage = {
        id: uid('msg'),
        chatId: input.chatId,
        parentId: user.id,
        role: 'assistant',
        content: '',
        createdAt: Date.now() + 1,
        meta: { model: bundle.model?.name, provider: bundle.model?.provider },
      };
      messages = [...messages, user, assistant];
      bundle.chat.activeLeafId = assistant.id;
      bundle.chat.updatedAt = Date.now();
      const requestId = uid('req');
      startMockStream(bundle, assistant, requestId, input.content);
      return { requestId, userMessage: user, assistantMessage: assistant, preview };
    },
    async preview(input) {
      return makePreview(input);
    },
    async abort(id) {
      const timer = timers.get(id);
      if (timer) {
        clearInterval(timer);
        timers.delete(id);
      }
    },
    async regenerate(input: RegenerateInput): Promise<SendChatResult> {
      const target = messages.find((item) => item.id === input.messageId);
      if (!target) throw new Error('消息不存在');
      const preview = makePreview({ chatId: target.chatId, mode: 'regenerate', messageId: target.id });
      const assistant: ChatMessage = {
        id: uid('msg'),
        chatId: target.chatId,
        parentId: target.parentId,
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
        meta: { regenerated: true },
      };
      messages = [...messages, assistant];
      const bundle = currentBundle(target.chatId);
      bundle.chat.activeLeafId = assistant.id;
      const requestId = uid('req');
      startMockStream(bundle, assistant, requestId, target.content);
      return { requestId, userMessage: null, assistantMessage: assistant, preview };
    },
    async continue(input: ContinueInput): Promise<SendChatResult> {
      const bundle = currentBundle(input.chatId);
      const preview = makePreview({ chatId: input.chatId, mode: 'continue' });
      const assistant: ChatMessage = {
        id: uid('msg'),
        chatId: input.chatId,
        parentId: bundle.chat.activeLeafId,
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
        meta: {},
      };
      messages = [...messages, assistant];
      bundle.chat.activeLeafId = assistant.id;
      const requestId = uid('req');
      startMockStream(bundle, assistant, requestId, '继续');
      return { requestId, userMessage: null, assistantMessage: assistant, preview };
    },
    async editMessage(id, content) {
      const message = messages.find((item) => item.id === id);
      if (!message) throw new Error('消息不存在');
      message.content = content;
      return message;
    },
    async deleteMessage(id) {
      const message = messages.find((item) => item.id === id);
      if (!message) return { deletedIds: [], activeLeafId: null };
      messages = messages.filter((item) => item.id !== id);
      const chatItem = chats.find((item) => item.id === message.chatId);
      if (chatItem?.activeLeafId === id) chatItem.activeLeafId = message.parentId;
      return { deletedIds: [id], activeLeafId: chatItem?.activeLeafId ?? null };
    },
    async deleteToMessage(id) {
      const message = messages.find((item) => item.id === id);
      if (!message) return { deletedIds: [], activeLeafId: null };
      const remove = new Set<string>([id]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const item of messages) {
          if (item.parentId && remove.has(item.parentId) && !remove.has(item.id)) {
            remove.add(item.id);
            changed = true;
          }
        }
      }
      messages = messages.filter((item) => !remove.has(item.id));
      const chatItem = chats.find((item) => item.id === message.chatId);
      if (chatItem) chatItem.activeLeafId = message.parentId;
      return { deletedIds: [...remove], activeLeafId: message.parentId };
    },
    async switchBranch() {
      return undefined;
    },
    async branch(input: BranchChatInput) {
      const source = currentBundle(input.chatId);
      const target = messages.find((item) => item.id === input.messageId);
      if (!target) throw new Error('消息不存在');
      const path = pathMessages(input.chatId, input.messageId);
      const id = uid('chat');
      const created: Chat = {
        ...source.chat,
        id,
        title: `${source.chat.title} · 分支`,
        branchOfChatId: input.chatId,
        branchFromMessageId: input.messageId,
        activeLeafId: null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      chats = [created, ...chats];
      let parent: string | null = null;
      let lastId: string | null = null;
      for (const message of path) {
        const clone: ChatMessage = { ...message, id: uid('msg'), chatId: id, parentId: parent };
        messages.push(clone);
        parent = clone.id;
        lastId = clone.id;
      }
      created.activeLeafId = lastId;
      return currentBundle(id);
    },
    async exportJson() {
      return null;
    },
    async importSillyTavern(): Promise<ImportChatResult | null> {
      return null;
    },
    async importJson(): Promise<ImportChatResult | null> {
      return null;
    },
    async setLeaf(chatIdValue, leafId) {
      const target = chats.find((item) => item.id === chatIdValue);
      if (target) target.activeLeafId = leafId;
    },
  },
  state: {
    async get() {
      return state;
    },
    async save(_chatId, next) {
      state = next;
      return state;
    },
    async updateWithAI(input: StateUpdateInput) {
      await new Promise((resolve) => setTimeout(resolve, 650));
      state = {
        ...state,
        time: '凌晨 00:12',
        location: '灰港 · 旧钟楼第七层',
        affection: Math.min(100, state.affection + 3),
        flags: { ...state.flags, clock_struck_thirteen: true },
        threads: [
          ...state.threads,
          {
            id: `t${state.threads.length + 1}`,
            title: '艾拉在第十二下钟声前离开了档案室',
            status: 'open',
          },
        ],
      };
      emit('state:updated', { chatId: input.chatId, state, reason: input.reason ?? 'manual' });
      return state;
    },
  },
  memories: {
    async list() {
      return memories;
    },
    async upsert(chatIdValue: string, draft: MemoryDraft) {
      const existing = draft.id ? memories.find((item) => item.id === draft.id) : null;
      if (existing) {
        Object.assign(existing, draft, { updatedAt: Date.now() });
        return existing;
      }
      const memory: Memory = {
        ...draft,
        id: uid('mem'),
        chatId: chatIdValue,
        turn: 1,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      memories = [memory, ...memories];
      return memory;
    },
    async remove(id) {
      memories = memories.filter((item) => item.id !== id);
    },
    async togglePin(id) {
      const memory = memories.find((item) => item.id === id);
      if (!memory) throw new Error('记忆不存在');
      memory.pinned = !memory.pinned;
      memory.kind = memory.pinned ? 'pinned' : 'long';
      return memory;
    },
    async updateWithAI(input: MemoryUpdateInput) {
      await new Promise((resolve) => setTimeout(resolve, 700));
      const summary = memories.find((item) => item.kind === 'summary');
      if (summary) {
        summary.content =
          '旅人确认了渡鸦火漆与二十年前火灾的关联。艾拉透露钟楼会在午夜多敲一下，并警告旅人不要在此之前睡着。两人之间的信任略有增加，但艾拉仍在回避导师失踪的真相。';
        summary.updatedAt = Date.now();
      }
      emit('memory:updated', {
        chatId: input.chatId,
        memories: memories.filter((item) => item.chatId === input.chatId),
        reason: input.reason ?? 'manual',
      });
      return memories;
    },
  },
  models: {
    async create(input: ModelConfigInput) {
      const model: ModelConfig = {
        ...input,
        id: uid('model'),
        hasApiKey: Boolean(input.apiKey),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        lastTest: null,
      };
      models = [...models, model];
      return model;
    },
    async update(id, input) {
      const index = models.findIndex((item) => item.id === id);
      if (index < 0) throw new Error('模型不存在');
      models[index] = {
        ...models[index],
        ...input,
        hasApiKey: input.apiKey ? true : models[index].hasApiKey,
        updatedAt: Date.now(),
      };
      return models[index];
    },
    async remove(id) {
      models = models.filter((item) => item.id !== id);
    },
    async test(id): Promise<ModelTestResult> {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return {
        ok: true,
        message: '浏览器预览模式：已模拟连接成功。Electron 版本会真实请求 /api/tags 或 /v1/models。',
        at: Date.now(),
        latencyMs: 42,
      };
    },
    async testDraft(): Promise<ModelTestResult> {
      await new Promise((resolve) => setTimeout(resolve, 400));
      return { ok: true, message: '浏览器预览模式：连接测试已模拟。', at: Date.now(), latencyMs: 38 };
    },
    async setActive(id) {
      settings = { ...settings, activeModelId: id };
    },
  },
  presets: {
    async save(preset) {
      const index = presets.findIndex((item) => item.id === preset.id);
      if (index >= 0) presets[index] = { ...preset, updatedAt: Date.now() };
      else presets = [...presets, preset];
      return presets.find((item) => item.id === preset.id)!;
    },
    async reset(id) {
      const fresh = id === 'preset-ollama-lite' ? createLitePreset() : createFullPreset();
      presets = presets.map((item) => (item.id === id ? fresh : item));
      return fresh;
    },
    async createFrom(id, name) {
      const source = presets.find((item) => item.id === id) ?? presets[0];
      const preset: PromptPreset = {
        ...JSON.parse(JSON.stringify(source)),
        id: uid('preset'),
        name,
        isBuiltin: false,
        updatedAt: Date.now(),
      };
      presets = [...presets, preset];
      return preset;
    },
    async setActive(id) {
      settings = { ...settings, activePresetId: id };
    },
  },
  settings: {
    async update(patch) {
      settings = { ...settings, ...patch };
      return settings;
    },
    async reorderBlocks(presetId, blockIds) {
      const preset = presets.find((item) => item.id === presetId)!;
      const map = new Map(preset.blocks.map((block) => [block.id, block]));
      const blocks = blockIds
        .map((id, index) => {
          const block = map.get(id);
          map.delete(id);
          return block ? { ...block, order: (index + 1) * 10 } : null;
        })
        .filter(Boolean) as PromptPreset['blocks'];
      let order = (blocks.length + 1) * 10;
      for (const remaining of map.values()) {
        blocks.push({ ...remaining, order });
        order += 10;
      }
      preset.blocks = blocks;
      return preset;
    },
  },
  app: {
    async openDataDir() {
      return undefined;
    },
    async getDataDir() {
      return '%APPDATA%\\Loom';
    },
    assetUrl(pathValue) {
      return pathValue ?? '';
    },
    async copyText(text) {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const area = document.createElement('textarea');
        area.value = text;
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
    },
    async pickImage() {
      return null;
    },
    async pickTextFile() {
      return null;
    },
    async skillSourceInfo(_filePath: string, _mode?: 'skill' | 'galgame') {
      return { length: 0, cap: 400_000, segments: 1 };
    },
    async exportText(defaultName, content) {
      const blob = new Blob([content], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = defaultName;
      anchor.click();
      URL.revokeObjectURL(url);
      return defaultName;
    },
    async openExternal() {
      return undefined;
    },
  },
  skills: {
    async list(characterId) {
      const bindings = mockSkillBindings.filter((item) => item.characterId === (characterId ?? ''));
      const ids = new Set(bindings.map((item) => item.skillId));
      return {
        skills: mockSkills.filter((skill) => skill.characterId && skill.characterId === characterId),
        globalSkills: mockSkills.filter((skill) => !skill.characterId),
        bindings: mockSkillBindings
          .filter((item) => item.characterId === (characterId ?? ''))
          .map((item) => ({ skillId: item.skillId, enabled: item.enabled, sortOrder: item.sortOrder })),
      } satisfies SkillBundle;
    },
    async create(input) {
      const skill: Skill = {
        id: uid('skill'),
        characterId: input.characterId ?? null,
        name: input.name,
        description: input.description ?? '',
        whenToUse: input.whenToUse ?? '',
        body: input.body,
        tags: input.tags ?? [],
        enabled: true,
        currentVersion: 1,
        source: input.source ?? 'manual',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      mockSkills = [...mockSkills, skill];
      return skill;
    },
    async update(id, input) {
      const skill = mockSkills.find((item) => item.id === id);
      if (!skill) throw new Error('Skill 不存在');
      Object.assign(skill, input, { updatedAt: Date.now(), currentVersion: skill.currentVersion + 1 });
      return { ...skill };
    },
    async remove(id) {
      mockSkills = mockSkills.filter((item) => item.id !== id);
    },
    async setEnabled(id, enabled) {
      const skill = mockSkills.find((item) => item.id === id);
      if (!skill) throw new Error('Skill 不存在');
      skill.enabled = enabled;
      return { ...skill };
    },
    async bind(characterId, skillId, enabled = true) {
      if (!mockSkillBindings.some((item) => item.characterId === characterId && item.skillId === skillId)) {
        mockSkillBindings.push({ characterId, skillId, enabled, sortOrder: mockSkillBindings.length * 10 });
      }
    },
    async unbind(characterId, skillId) {
      mockSkillBindings = mockSkillBindings.filter(
        (item) => !(item.characterId === characterId && item.skillId === skillId),
      );
    },
    async versions(skillId) {
      return mockSkillVersions.filter((item) => item.skillId === skillId);
    },
    async rollback(skillId, version) {
      const skill = mockSkills.find((item) => item.id === skillId);
      const snapshot = mockSkillVersions.find((item) => item.skillId === skillId && item.version === version);
      if (!skill || !snapshot) throw new Error('版本不存在');
      skill.body = snapshot.body;
      return { ...skill };
    },
    async drafts() {
      return mockSkillDrafts;
    },
    async approveDraft(id) {
      const draft = mockSkillDrafts.find((item) => item.id === id);
      if (!draft) throw new Error('草稿不存在');
      draft.status = 'approved';
      const skill: Skill = {
        id: uid('skill'),
        characterId: draft.characterId,
        name: draft.name,
        description: draft.description,
        whenToUse: draft.whenToUse,
        body: draft.body,
        tags: [],
        enabled: true,
        currentVersion: 1,
        source: 'distilled',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      mockSkills = [...mockSkills, skill];
      return skill;
    },
    async rejectDraft(id) {
      const draft = mockSkillDrafts.find((item) => item.id === id);
      if (draft) draft.status = 'rejected';
    },
    async startDistill() {
      throw new Error('蒸馏需要在桌面版运行：浏览器预览没有模型与文件访问权限。');
    },
    async task() {
      return null;
    },
    async tasks(): Promise<SkillTask[]> {
      return [];
    },
    async pauseTask() {
      throw new Error('预览模式没有可暂停的任务');
    },
    async resumeTask() {
      throw new Error('预览模式没有可恢复的任务');
    },
    async cancelTask() {
      throw new Error('预览模式没有可取消的任务');
    },
    async importSkillMd() {
      return null;
    },
    async exportSkillMd() {
      return null;
    },
  },
  events: {
    on(channel, listener) {
      if (!listeners.has(channel)) listeners.set(channel, new Set());
      listeners.get(channel)!.add(listener);
      return () => listeners.get(channel)?.delete(listener);
    },
  },
};

