import { create } from 'zustand';
import type {
  AppEventMap,
  AppSettings,
  BootstrapPayload,
  Character,
  CharacterDistillInput,
  CharacterDistillTask,
  CharacterDraft,
  ChatBundle,
  ChatMessage,
  ChatSummary,
  ContentMode,
  DistillExportResult,
  GameState,
  ImportCharacterResult,
  Memory,
  MemoryDraft,
  ModelConfig,
  ModelConfigInput,
  Persona,
  PersonaDraft,
  PromptPreset,
  Skill,
  SkillBundle,
  SkillDistillInput,
  SkillDraft,
  SkillDraftInput,
  SkillTask,
  UiMode,
  Worldbook,
  WorldbookEntry,
  WorldbookEntryDraft,
  WorldbookSummary,
} from '@shared/types';
import { api } from '@/lib/bridge';
import { describeError } from '@/lib/errors';
import { uid } from '@/lib/utils';

export type RightTab = 'character' | 'world' | 'state' | 'memory' | 'prompt' | 'skills';
export type LeftTab = 'chats' | 'characters' | 'worlds';
export type WorkshopTab = 'routes' | 'characters' | 'generate' | 'distill' | 'import';

export type ModalState =
  | { type: 'character'; characterId?: string; draft?: CharacterDraft }
  | { type: 'worldbook'; worldbookId?: string }
  | { type: 'settings'; tab?: SettingsTab }
  | { type: 'persona' }
  | { type: 'branches'; chatId: string; messageId?: string }
  | { type: 'workshop'; tab?: WorkshopTab }
  | null;

export type SettingsTab = 'models' | 'prompts' | 'general' | 'motion' | 'data' | 'about';

export interface Toast {
  id: string;
  kind: 'info' | 'success' | 'error';
  message: string;
  /** Short problem name from the error copy table. */
  title?: string;
  /** Collapsible raw payload plus remediation hints. */
  detail?: string;
  code?: string;
}

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  action: () => void | Promise<void>;
}

interface ContextUsage {
  used: number;
  total: number;
  percent: number;
}

interface ComposerState {
  content: string;
  ooc: boolean;
  tempInstruction: string;
  showTemp: boolean;
}

interface ModelStatus {
  state: 'idle' | 'testing' | 'ok' | 'error';
  message?: string;
  at?: number;
}

interface StoreState {
  booted: boolean;
  loading: boolean;
  bootError: string | null;
  characters: Character[];
  personas: Persona[];
  chats: ChatSummary[];
  worldbooks: WorldbookSummary[];
  worldbooksFull: Record<string, Worldbook>;
  models: ModelConfig[];
  presets: PromptPreset[];
  settings: AppSettings;
  skills: SkillBundle | null;
  skillTasks: SkillTask[];
  skillDrafts: SkillDraft[];
  characterDistillTasks: CharacterDistillTask[];
  appVersion: string;
  dataDir: string;
  platform: string;
  encryptionAvailable: boolean;

  bundle: ChatBundle | null;
  activeChatId: string | null;
  loadingChat: boolean;
  isSending: boolean;
  isStreaming: boolean;
  streamingMessageId: string | null;
  streamError: string | null;
  newMessageIds: string[];
  contextUsage: ContextUsage | null;
  modelStatus: Record<string, ModelStatus>;

  composer: ComposerState;
  leftOpen: boolean;
  rightOpen: boolean;
  leftTab: LeftTab;
  rightTab: RightTab;
  modal: ModalState;
  confirm: ConfirmState | null;
  toasts: Toast[];
  isMaximized: boolean;

  init: () => Promise<void>;
  refreshBootstrap: () => Promise<void>;
  refreshSummaries: () => Promise<void>;
  loadChat: (id: string) => Promise<void>;
  createChat: (characterId: string, greetingIndex?: number) => Promise<void>;
  deleteChat: (id: string) => Promise<void>;
  importChat: (format: 'sillytavern' | 'json') => Promise<void>;
  updateChat: (patch: { title?: string; scene?: string; personaId?: string | null; modelId?: string; presetId?: string }) => Promise<void>;
  send: () => Promise<void>;
  stop: () => Promise<void>;
  regenerate: (messageId: string) => Promise<void>;
  continueChat: () => Promise<void>;
  editMessage: (id: string, content: string) => Promise<void>;
  deleteMessage: (id: string, toHere: boolean) => Promise<void>;
  switchBranch: (leafId: string) => Promise<void>;
  branchFromMessage: (messageId: string) => Promise<void>;
  setComposer: (patch: Partial<ComposerState>) => void;
  setContentMode: (mode: ContentMode) => Promise<void>;
  setActiveModel: (id: string) => Promise<void>;
  testModel: (id: string, quiet?: boolean) => Promise<void>;

  saveCharacter: (draft: CharacterDraft) => Promise<Character | null>;
  deleteCharacter: (id: string) => Promise<void>;
  duplicateCharacter: (id: string) => Promise<void>;
  importCharacter: () => Promise<ImportCharacterResult | null>;
  exportCharacter: (id: string) => Promise<void>;
  setCharacterAvatar: (id: string) => Promise<void>;
  savePersona: (draft: PersonaDraft) => Promise<Persona | null>;
  deletePersona: (id: string) => Promise<void>;
  setPersonaForChat: (id: string | null) => Promise<void>;

  loadWorldbook: (id: string) => Promise<Worldbook | null>;
  saveWorldbook: (draft: { id?: string; name: string; description: string }) => Promise<Worldbook | null>;
  deleteWorldbook: (id: string) => Promise<void>;
  saveWorldbookEntry: (bookId: string, draft: WorldbookEntryDraft) => Promise<WorldbookEntry | null>;
  deleteWorldbookEntry: (bookId: string, entryId: string) => Promise<void>;
  importWorldbook: () => Promise<Worldbook | null>;
  exportWorldbook: (id: string) => Promise<void>;
  bindWorldbook: (characterId: string, bookId: string | null) => Promise<void>;

  saveModel: (input: ModelConfigInput) => Promise<ModelConfig | null>;
  deleteModel: (id: string) => Promise<void>;
  savePreset: (preset: PromptPreset) => Promise<PromptPreset | null>;
  resetPreset: (id: string) => Promise<PromptPreset | null>;
  duplicatePreset: (id: string, name: string) => Promise<PromptPreset | null>;
  setActivePreset: (id: string) => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;

  saveState: (state: GameState) => Promise<void>;
  updateStateWithAI: () => Promise<void>;
  saveMemory: (draft: MemoryDraft) => Promise<void>;
  deleteMemory: (id: string) => Promise<void>;
  toggleMemoryPin: (id: string) => Promise<void>;
  updateMemoriesWithAI: (mode?: 'summary' | 'extract' | 'both') => Promise<void>;

  setLeftOpen: (open: boolean) => void;
  setRightOpen: (open: boolean) => void;
  setLeftTab: (tab: LeftTab) => void;
  setRightTab: (tab: RightTab) => void;
  openModal: (modal: ModalState) => void;
  closeModal: () => void;
  requestConfirm: (confirm: ConfirmState) => void;
  closeConfirm: () => void;
  toast: (message: string, kind?: Toast['kind'], extra?: Partial<Omit<Toast, 'id' | 'message' | 'kind'>>) => string;
  /** Turns a thrown error into a code-mapped, non-dismissing error toast. */
  reportError: (error: unknown, fallbackTitle?: string) => void;
  setUiMode: (mode: UiMode) => Promise<void>;
  loadSkills: (characterId?: string | null) => Promise<void>;
  saveSkill: (input: SkillDraftInput) => Promise<Skill | null>;
  removeSkill: (id: string) => Promise<void>;
  toggleSkill: (id: string, enabled: boolean) => Promise<void>;
  bindSkill: (skillId: string, enabled?: boolean) => Promise<void>;
  unbindSkill: (skillId: string) => Promise<void>;
  rollbackSkillVersion: (skillId: string, version: number) => Promise<void>;
  loadSkillDrafts: (characterId?: string | null) => Promise<void>;
  approveSkillDraft: (id: string) => Promise<void>;
  rejectSkillDraft: (id: string) => Promise<void>;
  startDistill: (input: SkillDistillInput) => Promise<void>;
  refreshSkillTasks: () => Promise<void>;
  pauseDistill: (id: string) => Promise<void>;
  resumeDistill: (id: string) => Promise<void>;
  cancelDistill: (id: string) => Promise<void>;
  /** 蒸馏工坊：长文本 -> 多角色名录 -> 角色卡草稿。 */
  startCharacterDistill: (input: CharacterDistillInput) => Promise<void>;
  refreshCharacterDistillTasks: () => Promise<void>;
  cancelCharacterDistill: (id: string) => Promise<void>;
  /** 把选中的蒸馏结果批量写进角色库，返回成功数量。 */
  saveDistillCards: (drafts: CharacterDraft[]) => Promise<number>;
  /** 把选中的蒸馏结果批量导出成 SillyTavern JSON。 */
  exportDistillCards: (drafts: CharacterDraft[]) => Promise<DistillExportResult | null>;
  dismissToast: (id: string) => void;
  clearStreamError: () => void;
  setMaximized: (value: boolean) => void;

  handleStream: (event: AppEventMap['stream']) => void;
}

let eventsBound = false;
let pendingDelta = new Map<string, string>();
let orphanDelta = new Map<string, string>();
const completedStreams = new Map<string, { error?: string }>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let newMessageTimer: ReturnType<typeof setTimeout> | null = null;

const initialComposer: ComposerState = {
  content: '',
  ooc: false,
  tempInstruction: '',
  showTemp: false,
};

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export const useStore = create<StoreState>((set, get) => {
  const applyDeltas = (deltas: Map<string, string>) => {
    if (!deltas.size) return;
    const state = get();
    if (!state.bundle) {
      deltas.forEach((text, id) => orphanDelta.set(id, (orphanDelta.get(id) ?? '') + text));
      return;
    }
    let messages = state.bundle.messages;
    let changed = false;
    for (const [id, text] of deltas) {
      const index = messages.findIndex((message) => message.id === id);
      if (index < 0) {
        orphanDelta.set(id, (orphanDelta.get(id) ?? '') + text);
        continue;
      }
      const next = [...messages];
      next[index] = { ...next[index], content: next[index].content + text };
      messages = next;
      changed = true;
    }
    if (changed) set({ bundle: { ...state.bundle, messages } });
  };

  const flushDeltas = () => {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (!pendingDelta.size) return;
    const pending = pendingDelta;
    pendingDelta = new Map();
    applyDeltas(pending);
  };

  const scheduleFlush = () => {
    if (flushTimer) return;
    const interval = Math.max(60, get().settings.streamingIntervalMs || 90);
    flushTimer = setTimeout(() => {
      flushTimer = null;
      if (!pendingDelta.size) return;
      const pending = pendingDelta;
      pendingDelta = new Map();
      applyDeltas(pending);
    }, interval);
  };

  const markNewMessages = (ids: string[]) => {
    set((state) => ({ newMessageIds: [...new Set([...state.newMessageIds, ...ids])] }));
    if (newMessageTimer) clearTimeout(newMessageTimer);
    newMessageTimer = setTimeout(() => set({ newMessageIds: [] }), 420);
  };

  /** Reconcile a done/error event that raced ahead of the invoke() response. */
  const reconcileCompletedStream = (assistantId: string) => {
    const completed = completedStreams.get(assistantId);
    if (!completed) return;
    completedStreams.delete(assistantId);
    set((state) => {
      if (!state.bundle) return { isStreaming: false, isSending: false, streamingMessageId: null };
      const messages = state.bundle.messages.map((message) =>
        message.id === assistantId && completed.error
          ? { ...message, meta: { ...message.meta, error: completed.error } }
          : message,
      );
      return {
        bundle: { ...state.bundle, messages },
        isStreaming: false,
        isSending: false,
        streamingMessageId: null,
        streamError: completed.error ?? null,
      };
    });
    if (completed.error) get().toast(completed.error, 'error');
  };

  const bindEvents = () => {
    if (eventsBound) return;
    eventsBound = true;
    api.events.on('stream', (event) => get().handleStream(event));
    api.events.on('state:updated', (event) => {
      if (event.chatId !== get().activeChatId) return;
      if (event.error) {
        get().toast(event.error, 'error');
      } else if (event.state) {
        const bundle = get().bundle;
        if (bundle) set({ bundle: { ...bundle, state: event.state } });
        if (event.reason === 'manual') get().toast('场景状态已更新', 'success');
      }
    });
    api.events.on('memory:updated', (event) => {
      if (event.chatId !== get().activeChatId) return;
      if (event.error) {
        get().toast(event.error, 'error');
      } else if (event.memories) {
        const bundle = get().bundle;
        if (bundle) set({ bundle: { ...bundle, memories: event.memories } });
        if (event.reason === 'manual') get().toast('长期记忆已更新', 'success');
      }
    });
    api.events.on('window:maximized', (value) => set({ isMaximized: value }));
    api.events.on('app:toast', (payload) => get().toast(payload.message, payload.kind));
    api.events.on('skill:task', (task) => {
      set((state) => {
        const others = state.skillTasks.filter((item) => item.id !== task.id);
        return { skillTasks: [task, ...others] };
      });
      if (task.stage === 'review') {
        get().toast('蒸馏完成，等待审核', 'success', {
          title: '新的行为模块草稿',
          detail: '在 角色面板 → 行为模块 里可以查看、修改后启用。',
        });
        void get().loadSkillDrafts(get().bundle?.character.id ?? null);
      } else if (task.stage === 'done') {
        get().toast('行为模块已自动批准并生效', 'success');
        void get().loadSkills(get().bundle?.character.id ?? null);
      } else if (task.stage === 'failed') {
        get().toast(task.error ?? '蒸馏失败', 'error', { title: '蒸馏中断' });
      }
    });
    api.events.on('character:distill', (task) => {
      set((state) => {
        const others = state.characterDistillTasks.filter((item) => item.id !== task.id);
        return { characterDistillTasks: [task, ...others] };
      });
      // 多角色结果不自动弹编辑器：先让用户在结果页确认，再批量入库。
      if (task.stage === 'done') {
        const ready = task.roles.filter((role) => role.status === 'ready').length;
        get().toast(`识别出 ${task.roles.length} 个角色，${ready} 张卡已就绪`, 'success', {
          title: '蒸馏完成',
          detail: '回到 工坊 → 蒸馏，勾选后可以批量入库或导出。',
        });
      } else if (task.stage === 'failed') {
        get().toast(task.error ?? '蒸馏失败', 'error', { title: '蒸馏中断' });
      }
    });
  };

  const refreshChatContext = (chatId: string) => {
    void api.chats
      .preview({ chatId })
      .then((preview) => {
        if (get().activeChatId !== chatId) return;
        set({
          contextUsage: {
            used: preview.totalTokens,
            total: preview.contextLength,
            percent: preview.contextPercent,
          },
        });
      })
      .catch(() => undefined);
  };

  return {
    booted: false,
    loading: true,
    bootError: null,
    characters: [],
    personas: [],
    chats: [],
    worldbooks: [],
    worldbooksFull: {},
    models: [],
    presets: [],
    skills: null,
    skillTasks: [],
    skillDrafts: [],
    characterDistillTasks: [],
    settings: {
      contentMode: 'general',
      theme: 'deepSpace',
      animationMode: 'smooth',
      activeCharacterId: null,
      activePersonaId: null,
      activeModelId: null,
      activePresetId: null,
      autoSummary: true,
      autoSummaryEvery: 12,
      autoState: true,
      streamingIntervalMs: 90,
      sendOnEnter: true,
      showTokenCounts: true,
      userDisplayName: '旅人',
      onboardingDone: false,
      uiMode: null,
      skillTourDone: false,
      skillConcurrency: 4,
      skillAutoReview: false,
      skillLazyThreshold: 3,
      skillsInPrompt: true,
      customAccent: null,
    },
    appVersion: '',
    dataDir: '',
    platform: 'win32',
    encryptionAvailable: false,

    bundle: null,
    activeChatId: null,
    loadingChat: false,
    isSending: false,
    isStreaming: false,
    streamingMessageId: null,
    streamError: null,
    newMessageIds: [],
    contextUsage: null,
    modelStatus: {},

    composer: { ...initialComposer },
    leftOpen: false,
    rightOpen: true,
    leftTab: 'chats',
    rightTab: 'character',
    modal: null,
    confirm: null,
    toasts: [],
    isMaximized: false,

    init: async () => {
      if (get().booted) return;
      bindEvents();
      set({ loading: true, bootError: null });
      try {
        const data: BootstrapPayload = await api.bootstrap();
        set({
          booted: true,
          loading: false,
          characters: data.characters,
          personas: data.personas,
          chats: data.chats,
          worldbooks: data.worldbooks,
          models: data.models,
          presets: data.presets,
          settings: data.settings,
          appVersion: data.appVersion,
          dataDir: data.dataDir,
          platform: String(data.platform),
          encryptionAvailable: data.encryptionAvailable,
          isMaximized: await api.window.isMaximized().catch(() => false),
        });
        const target = data.settings.activeCharacterId
          ? data.chats.find((chat) => chat.characterId === data.settings.activeCharacterId)
          : data.chats[0];
        if (target) {
          await get().loadChat(target.id);
        } else if (data.chats[0]) {
          await get().loadChat(data.chats[0].id);
        }
        if (data.settings.activeModelId) {
          void get().testModel(data.settings.activeModelId, true);
        }
      } catch (error) {
        set({ loading: false, bootError: errorMessage(error) });
        get().toast(`启动失败：${errorMessage(error)}`, 'error');
      }
    },

    refreshBootstrap: async () => {
      try {
        const data = await api.bootstrap();
        set({
          characters: data.characters,
          personas: data.personas,
          chats: data.chats,
          worldbooks: data.worldbooks,
          models: data.models,
          presets: data.presets,
          settings: data.settings,
          appVersion: data.appVersion,
          dataDir: data.dataDir,
          encryptionAvailable: data.encryptionAvailable,
        });
      } catch {
        // Ignore background refresh failures; the current view stays usable.
      }
    },

    refreshSummaries: async () => {
      try {
        const data = await api.bootstrap();
        set({ chats: data.chats, worldbooks: data.worldbooks, characters: data.characters });
      } catch {
        // no-op
      }
    },

    loadChat: async (id) => {
      const previous = get().activeChatId;
      if (previous && previous !== id && get().isStreaming) {
        void api.chats.abort(previous).catch(() => undefined);
      }
      flushDeltas();
      pendingDelta.clear();
      orphanDelta.clear();
      set({ loadingChat: true, streamError: null, isStreaming: false, streamingMessageId: null });
      try {
        const bundle = await api.chats.get(id);
        set({
          bundle,
          activeChatId: id,
          loadingChat: false,
          newMessageIds: [],
          contextUsage: null,
          isSending: false,
          composer: { ...initialComposer },
        });
        refreshChatContext(id);
        void get().loadSkills(bundle.character.id);
      } catch (error) {
        set({ loadingChat: false });
        get().toast(`无法打开会话：${errorMessage(error)}`, 'error');
      }
    },

    createChat: async (characterId, greetingIndex) => {
      try {
        const bundle = await api.chats.create({ characterId, greetingIndex });
        await get().refreshBootstrap();
        set({
          bundle,
          activeChatId: bundle.chat.id,
          leftOpen: false,
          rightTab: 'character',
          newMessageIds: [],
          contextUsage: null,
        });
        get().toast(`已开始与 ${bundle.character.name} 的会话`, 'success');
        refreshChatContext(bundle.chat.id);
      } catch (error) {
        get().toast(`创建会话失败：${errorMessage(error)}`, 'error');
      }
    },

    deleteChat: async (id) => {
      try {
        await api.chats.remove(id);
        await get().refreshBootstrap();
        if (get().activeChatId === id) {
          const next = get().chats[0];
          if (next) await get().loadChat(next.id);
          else set({ bundle: null, activeChatId: null, contextUsage: null });
        }
        get().toast('会话已删除', 'success');
      } catch (error) {
        get().toast(`删除失败：${errorMessage(error)}`, 'error');
      }
    },

    importChat: async (format) => {
      try {
        const characterId = get().bundle?.character.id;
        const result =
          format === 'sillytavern'
            ? await api.chats.importSillyTavern(characterId)
            : await api.chats.importJson(characterId);
        if (!result) return;
        await get().refreshBootstrap();
        await get().loadChat(result.chat.id);
        set({ leftOpen: false });
        get().toast(`已导入 ${result.messages} 条聊天记录`, 'success');
      } catch (error) {
        get().toast(`导入聊天失败：${errorMessage(error)}`, 'error');
      }
    },

    updateChat: async (patch) => {
      const bundle = get().bundle;
      if (!bundle) return;
      try {
        const summary = await api.chats.update({ id: bundle.chat.id, ...patch });
        const nextBundle: ChatBundle = {
          ...bundle,
          chat: { ...bundle.chat, ...patch },
        };
        if (patch.modelId) {
          const model = get().models.find((item) => item.id === patch.modelId) ?? null;
          nextBundle.model = model;
        }
        if (patch.personaId !== undefined) {
          nextBundle.persona = get().personas.find((item) => item.id === patch.personaId) ?? null;
        }
        if (patch.presetId !== undefined) {
          nextBundle.preset = get().presets.find((item) => item.id === patch.presetId) ?? nextBundle.preset;
        }
        set({
          bundle: nextBundle,
          chats: get().chats.map((chat) => (chat.id === summary.id ? summary : chat)),
        });
        refreshChatContext(bundle.chat.id);
      } catch (error) {
        get().toast(`更新会话失败：${errorMessage(error)}`, 'error');
      }
    },

    send: async () => {
      const { bundle, composer, isStreaming, isSending } = get();
      if (!bundle || isStreaming || isSending) return;
      const content = composer.content.trim();
      if (!content) return;
      set({ isSending: true, streamError: null });
      const tempInstruction = composer.tempInstruction.trim() || undefined;
      try {
        const result = await api.chats.send({
          chatId: bundle.chat.id,
          content,
          ooc: composer.ooc,
          tempInstruction,
        });
        if (get().activeChatId !== bundle.chat.id) return;
        const assistant: ChatMessage = {
          ...result.assistantMessage,
          content: orphanDelta.get(result.assistantMessage.id) ?? '',
        };
        orphanDelta.delete(result.assistantMessage.id);
        const nextMessages = [
          ...get().bundle!.messages,
          result.userMessage!,
          assistant,
        ];
        set((state) => ({
          bundle: state.bundle
            ? {
                ...state.bundle,
                messages: nextMessages,
                chat: { ...state.bundle.chat, activeLeafId: assistant.id },
              }
            : state.bundle,
          isSending: false,
          isStreaming: true,
          streamingMessageId: assistant.id,
          composer: { ...state.composer, content: '', tempInstruction: '', showTemp: false, ooc: false },
          contextUsage: {
            used: result.preview.totalTokens,
            total: result.preview.contextLength,
            percent: result.preview.contextPercent,
          },
        }));
        markNewMessages([result.userMessage!.id, assistant.id]);
        reconcileCompletedStream(assistant.id);
        void get().refreshSummaries();
      } catch (error) {
        set({ isSending: false, isStreaming: false, streamingMessageId: null });
        get().reportError(error, '发送失败');
      }
    },

    stop: async () => {
      const chatId = get().activeChatId;
      if (!chatId) return;
      try {
        await api.chats.abort(chatId);
      } catch {
        // no-op
      }
    },

    regenerate: async (messageId) => {
      const bundle = get().bundle;
      if (!bundle || get().isStreaming || get().isSending) return;
      set({ isSending: true, streamError: null });
      try {
        const result = await api.chats.regenerate({ chatId: bundle.chat.id, messageId });
        const index = bundle.messages.findIndex((message) => message.id === messageId);
        if (index < 0) throw new Error('消息已不在当前分支');
        const base = bundle.messages.slice(0, index);
        const assistant: ChatMessage = {
          ...result.assistantMessage,
          content: orphanDelta.get(result.assistantMessage.id) ?? '',
        };
        orphanDelta.delete(result.assistantMessage.id);
        set((state) => ({
          bundle: state.bundle
            ? {
                ...state.bundle,
                messages: [...base, assistant],
                chat: { ...state.bundle.chat, activeLeafId: assistant.id },
              }
            : state.bundle,
          isSending: false,
          isStreaming: true,
          streamingMessageId: assistant.id,
          contextUsage: {
            used: result.preview.totalTokens,
            total: result.preview.contextLength,
            percent: result.preview.contextPercent,
          },
        }));
        markNewMessages([assistant.id]);
        reconcileCompletedStream(assistant.id);
      } catch (error) {
        set({ isSending: false });
        get().reportError(error, '重写失败');
      }
    },

    continueChat: async () => {
      const bundle = get().bundle;
      if (!bundle || get().isStreaming || get().isSending) return;
      set({ isSending: true, streamError: null });
      try {
        const result = await api.chats.continue({ chatId: bundle.chat.id });
        const assistant: ChatMessage = {
          ...result.assistantMessage,
          content: orphanDelta.get(result.assistantMessage.id) ?? '',
        };
        orphanDelta.delete(result.assistantMessage.id);
        set((state) => ({
          bundle: state.bundle
            ? {
                ...state.bundle,
                messages: [...state.bundle.messages, assistant],
                chat: { ...state.bundle.chat, activeLeafId: assistant.id },
              }
            : state.bundle,
          isSending: false,
          isStreaming: true,
          streamingMessageId: assistant.id,
          contextUsage: {
            used: result.preview.totalTokens,
            total: result.preview.contextLength,
            percent: result.preview.contextPercent,
          },
        }));
        markNewMessages([assistant.id]);
        reconcileCompletedStream(assistant.id);
      } catch (error) {
        set({ isSending: false });
        get().reportError(error, '继续生成失败');
      }
    },

    editMessage: async (id, content) => {
      try {
        const updated = await api.chats.editMessage(id, content);
        const bundle = get().bundle;
        if (bundle) {
          set({
            bundle: {
              ...bundle,
              messages: bundle.messages.map((message) => (message.id === id ? updated : message)),
            },
          });
        }
        get().toast('消息已保存', 'success');
      } catch (error) {
        get().toast(`保存失败：${errorMessage(error)}`, 'error');
      }
    },

    deleteMessage: async (id, toHere) => {
      try {
        if (toHere) await api.chats.deleteToMessage(id);
        else await api.chats.deleteMessage(id);
        const chatId = get().activeChatId;
        if (chatId) await get().loadChat(chatId);
        await get().refreshSummaries();
        get().toast(toHere ? '已删除到此消息' : '消息已删除', 'success');
      } catch (error) {
        get().toast(`删除失败：${errorMessage(error)}`, 'error');
      }
    },

    switchBranch: async (leafId) => {
      const chatId = get().activeChatId;
      if (!chatId) return;
      try {
        await api.chats.switchBranch(chatId, leafId);
        await get().loadChat(chatId);
      } catch (error) {
        get().toast(`切换分支失败：${errorMessage(error)}`, 'error');
      }
    },

    branchFromMessage: async (messageId) => {
      const chatId = get().activeChatId;
      if (!chatId) return;
      try {
        const bundle = await api.chats.branch({ chatId, messageId });
        set({
          bundle,
          activeChatId: bundle.chat.id,
          modal: null,
          newMessageIds: [],
          contextUsage: null,
        });
        await get().refreshBootstrap();
        refreshChatContext(bundle.chat.id);
        get().toast('已创建独立分支会话', 'success');
      } catch (error) {
        get().toast(`创建分支失败：${errorMessage(error)}`, 'error');
      }
    },

    setComposer: (patch) => set((state) => ({ composer: { ...state.composer, ...patch } })),

    setContentMode: async (mode) => {
      await get().updateSettings({ contentMode: mode });
    },

    setActiveModel: async (id) => {
      const model = get().models.find((item) => item.id === id) ?? null;
      const bundle = get().bundle;
      set((state) => ({
        settings: { ...state.settings, activeModelId: id },
        bundle: state.bundle ? { ...state.bundle, model } : state.bundle,
      }));
      try {
        await api.settings.update({ activeModelId: id });
        if (bundle) await api.chats.update({ id: bundle.chat.id, modelId: id });
        const chatId = get().activeChatId;
        if (chatId) refreshChatContext(chatId);
      } catch (error) {
        get().toast(`切换模型失败：${errorMessage(error)}`, 'error');
      }
    },

    testModel: async (id, quiet = false) => {
      set((state) => ({
        modelStatus: { ...state.modelStatus, [id]: { state: 'testing' } },
      }));
      try {
        const result = await api.models.test(id);
        set((state) => ({
          modelStatus: {
            ...state.modelStatus,
            [id]: { state: result.ok ? 'ok' : 'error', message: result.message, at: result.at },
          },
        }));
        await get().refreshBootstrap();
        if (!quiet) get().toast(result.message, result.ok ? 'success' : 'error');
      } catch (error) {
        const message = errorMessage(error);
        set((state) => ({
          modelStatus: { ...state.modelStatus, [id]: { state: 'error', message } },
        }));
        if (!quiet) get().reportError(error, '连接测试失败');
      }
    },

    saveCharacter: async (draft) => {
      try {
        const character = draft.id
          ? await api.characters.update(draft.id, draft)
          : await api.characters.create(draft);
        await get().refreshBootstrap();
        if (get().bundle?.character.id === character.id) {
          set((state) => ({
            bundle: state.bundle ? { ...state.bundle, character } : state.bundle,
          }));
        }
        set({ modal: null });
        get().toast('角色卡已保存', 'success');
        return character;
      } catch (error) {
        get().toast(`保存角色失败：${errorMessage(error)}`, 'error');
        return null;
      }
    },

    deleteCharacter: async (id) => {
      try {
        await api.characters.remove(id);
        await get().refreshBootstrap();
        const activeChat = get().activeChatId;
        if (!get().chats.some((chat) => chat.id === activeChat)) {
          const next = get().chats[0];
          if (next) await get().loadChat(next.id);
          else set({ bundle: null, activeChatId: null, contextUsage: null });
        }
        set({ modal: null });
        get().toast('角色已删除', 'success');
      } catch (error) {
        get().toast(`删除角色失败：${errorMessage(error)}`, 'error');
      }
    },

    duplicateCharacter: async (id) => {
      try {
        const copy = await api.characters.duplicate(id);
        await get().refreshBootstrap();
        set({ modal: { type: 'character', characterId: copy.id } });
        get().toast('角色已复制', 'success');
      } catch (error) {
        get().toast(`复制失败：${errorMessage(error)}`, 'error');
      }
    },

    importCharacter: async () => {
      try {
        const result = await api.characters.importSillyTavern();
        if (!result) return null;
        await get().refreshBootstrap();
        get().toast(`已导入 ${result.character.name}${result.worldbook ? ' 及其世界书' : ''}`, 'success');
        return result;
      } catch (error) {
        get().toast(`导入失败：${errorMessage(error)}`, 'error');
        return null;
      }
    },

    exportCharacter: async (id) => {
      try {
        const file = await api.characters.exportJson(id);
        if (file) get().toast('角色卡已导出', 'success');
      } catch (error) {
        get().toast(`导出失败：${errorMessage(error)}`, 'error');
      }
    },

    setCharacterAvatar: async (id) => {
      try {
        const character = await api.characters.setAvatar(id);
        if (!character) return;
        await get().refreshBootstrap();
        if (get().bundle?.character.id === id) {
          set((state) => ({ bundle: state.bundle ? { ...state.bundle, character } : state.bundle }));
        }
        get().toast('头像已更新', 'success');
      } catch (error) {
        get().toast(`更新头像失败：${errorMessage(error)}`, 'error');
      }
    },

    savePersona: async (draft) => {
      try {
        const persona = draft.id ? await api.personas.update(draft.id, draft) : await api.personas.create(draft);
        await get().refreshBootstrap();
        get().toast('用户人设已保存', 'success');
        return persona;
      } catch (error) {
        get().toast(`保存人设失败：${errorMessage(error)}`, 'error');
        return null;
      }
    },

    deletePersona: async (id) => {
      try {
        await api.personas.remove(id);
        await get().refreshBootstrap();
        get().toast('用户人设已删除', 'success');
      } catch (error) {
        get().toast(`删除人设失败：${errorMessage(error)}`, 'error');
      }
    },

    setPersonaForChat: async (id) => {
      await get().updateChat({ personaId: id });
      get().toast('已切换用户人设', 'success');
    },

    loadWorldbook: async (id) => {
      const cached = get().worldbooksFull[id];
      if (cached) return cached;
      try {
        const book = await api.worldbooks.get(id);
        if (book) {
          set((state) => ({ worldbooksFull: { ...state.worldbooksFull, [id]: book } }));
        }
        return book;
      } catch (error) {
        get().toast(`加载世界书失败：${errorMessage(error)}`, 'error');
        return null;
      }
    },

    saveWorldbook: async (draft) => {
      try {
        const book = draft.id
          ? await api.worldbooks.update(draft.id, draft)
          : await api.worldbooks.create(draft);
        set((state) => ({ worldbooksFull: { ...state.worldbooksFull, [book.id]: book } }));
        await get().refreshBootstrap();
        get().toast('世界书已保存', 'success');
        return book;
      } catch (error) {
        get().toast(`保存世界书失败：${errorMessage(error)}`, 'error');
        return null;
      }
    },

    deleteWorldbook: async (id) => {
      try {
        await api.worldbooks.remove(id);
        const nextFull = { ...get().worldbooksFull };
        delete nextFull[id];
        set({ worldbooksFull: nextFull });
        await get().refreshBootstrap();
        set({ modal: null });
        get().toast('世界书已删除', 'success');
      } catch (error) {
        get().toast(`删除世界书失败：${errorMessage(error)}`, 'error');
      }
    },

    saveWorldbookEntry: async (bookId, draft) => {
      try {
        const entry = await api.worldbooks.upsertEntry(bookId, draft);
        const book = await api.worldbooks.get(bookId);
        if (book) set((state) => ({ worldbooksFull: { ...state.worldbooksFull, [bookId]: book } }));
        await get().refreshBootstrap();
        return entry;
      } catch (error) {
        get().toast(`保存条目失败：${errorMessage(error)}`, 'error');
        return null;
      }
    },

    deleteWorldbookEntry: async (bookId, entryId) => {
      try {
        await api.worldbooks.removeEntry(bookId, entryId);
        const book = await api.worldbooks.get(bookId);
        if (book) set((state) => ({ worldbooksFull: { ...state.worldbooksFull, [bookId]: book } }));
        await get().refreshBootstrap();
        get().toast('条目已删除', 'success');
      } catch (error) {
        get().toast(`删除条目失败：${errorMessage(error)}`, 'error');
      }
    },

    importWorldbook: async () => {
      try {
        const book = await api.worldbooks.importSillyTavern();
        if (!book) return null;
        set((state) => ({ worldbooksFull: { ...state.worldbooksFull, [book.id]: book } }));
        await get().refreshBootstrap();
        get().toast(`已导入世界书「${book.name}」`, 'success');
        return book;
      } catch (error) {
        get().toast(`导入世界书失败：${errorMessage(error)}`, 'error');
        return null;
      }
    },

    exportWorldbook: async (id) => {
      try {
        const file = await api.worldbooks.exportJson(id);
        if (file) get().toast('世界书已导出', 'success');
      } catch (error) {
        get().toast(`导出失败：${errorMessage(error)}`, 'error');
      }
    },

    bindWorldbook: async (characterId, bookId) => {
      try {
        const character = await api.characters.update(characterId, { worldbookId: bookId });
        await get().refreshBootstrap();
        if (get().bundle?.character.id === characterId) {
          set((state) => ({ bundle: state.bundle ? { ...state.bundle, character } : state.bundle }));
        }
        get().toast(bookId ? '世界书已绑定' : '已解除世界书绑定', 'success');
      } catch (error) {
        get().toast(`绑定失败：${errorMessage(error)}`, 'error');
      }
    },

    saveModel: async (input) => {
      try {
        const model = input.id
          ? await api.models.update(input.id, input)
          : await api.models.create(input);
        await get().refreshBootstrap();
        get().toast('模型配置已保存', 'success');
        return model;
      } catch (error) {
        get().toast(`保存模型失败：${errorMessage(error)}`, 'error');
        return null;
      }
    },

    deleteModel: async (id) => {
      try {
        await api.models.remove(id);
        await get().refreshBootstrap();
        get().toast('模型配置已删除', 'success');
      } catch (error) {
        get().toast(`删除模型失败：${errorMessage(error)}`, 'error');
      }
    },

    savePreset: async (preset) => {
      try {
        const saved = await api.presets.save(preset);
        await get().refreshBootstrap();
        get().toast('提示词预设已保存', 'success');
        return saved;
      } catch (error) {
        get().toast(`保存预设失败：${errorMessage(error)}`, 'error');
        return null;
      }
    },

    resetPreset: async (id) => {
      try {
        const preset = await api.presets.reset(id);
        await get().refreshBootstrap();
        get().toast('已恢复默认预设', 'success');
        return preset;
      } catch (error) {
        get().toast(`重置失败：${errorMessage(error)}`, 'error');
        return null;
      }
    },

    duplicatePreset: async (id, name) => {
      try {
        const preset = await api.presets.createFrom(id, name);
        await get().refreshBootstrap();
        get().toast('已创建预设副本', 'success');
        return preset;
      } catch (error) {
        get().toast(`复制预设失败：${errorMessage(error)}`, 'error');
        return null;
      }
    },

    setActivePreset: async (id) => {
      set((state) => ({ settings: { ...state.settings, activePresetId: id } }));
      try {
        await api.presets.setActive(id);
        const bundle = get().bundle;
        const preset = get().presets.find((item) => item.id === id);
        if (bundle && preset) set({ bundle: { ...bundle, preset } });
      } catch (error) {
        get().toast(`切换预设失败：${errorMessage(error)}`, 'error');
      }
    },

    updateSettings: async (patch) => {
      set((state) => ({ settings: { ...state.settings, ...patch } }));
      try {
        const settings = await api.settings.update(patch);
        set({ settings });
      } catch (error) {
        get().toast(`保存设置失败：${errorMessage(error)}`, 'error');
        await get().refreshBootstrap();
      }
    },

    setUiMode: async (mode) => {
      await get().updateSettings({ uiMode: mode, onboardingDone: true });
      get().toast(mode === 'simple' ? '已切换到简洁模式' : '已切换到详细模式', 'success', {
        title: mode === 'simple' ? '只保留常用设置' : '全部参数可见',
        detail:
          mode === 'simple'
            ? '参数仍会写入同一个字段，随时可以在顶栏切回来。'
            : '温度、top_p、重复惩罚等原始参数已解锁。',
      });
    },

    loadSkills: async (characterId) => {
      try {
        const bundleSkills = await api.skills.list(characterId ?? get().bundle?.character.id ?? null);
        set({ skills: bundleSkills });
      } catch (error) {
        get().reportError(error, '加载行为模块失败');
      }
    },

    saveSkill: async (input) => {
      try {
        const skill = input.id
          ? await api.skills.update(input.id, input, input.id ? '手动编辑' : '')
          : await api.skills.create(input);
        await get().loadSkills();
        get().toast('行为模块已保存', 'success');
        return skill;
      } catch (error) {
        get().reportError(error, '保存行为模块失败');
        return null;
      }
    },

    removeSkill: async (id) => {
      try {
        await api.skills.remove(id);
        await get().loadSkills();
        get().toast('行为模块已删除', 'success');
      } catch (error) {
        get().reportError(error, '删除行为模块失败');
      }
    },

    toggleSkill: async (id, enabled) => {
      try {
        await api.skills.setEnabled(id, enabled);
        await get().loadSkills();
      } catch (error) {
        get().reportError(error, '切换行为模块失败');
      }
    },

    bindSkill: async (skillId, enabled = true) => {
      const characterId = get().bundle?.character.id;
      if (!characterId) {
        get().toast('请先打开一个会话再绑定行为模块', 'info');
        return;
      }
      try {
        await api.skills.bind(characterId, skillId, enabled);
        await get().loadSkills(characterId);
      } catch (error) {
        get().reportError(error, '绑定行为模块失败');
      }
    },

    unbindSkill: async (skillId) => {
      const characterId = get().bundle?.character.id;
      if (!characterId) return;
      try {
        await api.skills.unbind(characterId, skillId);
        await get().loadSkills(characterId);
      } catch (error) {
        get().reportError(error, '解绑行为模块失败');
      }
    },

    rollbackSkillVersion: async (skillId, version) => {
      try {
        await api.skills.rollback(skillId, version);
        await get().loadSkills();
        get().toast(`已回滚到 v${version}`, 'success');
      } catch (error) {
        get().reportError(error, '回滚失败');
      }
    },

    loadSkillDrafts: async (characterId) => {
      try {
        const drafts = await api.skills.drafts(characterId ?? get().bundle?.character.id ?? null);
        set({ skillDrafts: drafts });
      } catch (error) {
        get().reportError(error, '加载待审草稿失败');
      }
    },

    approveSkillDraft: async (id) => {
      try {
        await api.skills.approveDraft(id);
        await Promise.all([get().loadSkills(), get().loadSkillDrafts()]);
        get().toast('草稿已批准并生效', 'success');
      } catch (error) {
        get().reportError(error, '批准草稿失败');
      }
    },

    rejectSkillDraft: async (id) => {
      try {
        await api.skills.rejectDraft(id);
        await get().loadSkillDrafts();
      } catch (error) {
        get().reportError(error, '驳回草稿失败');
      }
    },

    startDistill: async (input) => {
      try {
        const task = await api.skills.startDistill(input);
        set((state) => ({ skillTasks: [task, ...state.skillTasks] }));
        get().toast('已开始蒸馏，可以最小化继续写', 'info', {
          title: `共 ${task.chunkTotal} 个分块`,
          detail: '每块提取行为规则后再合并；随时可以暂停或取消。',
        });
      } catch (error) {
        get().reportError(error, '无法开始蒸馏');
      }
    },

    refreshSkillTasks: async () => {
      try {
        const tasks = await api.skills.tasks();
        set({ skillTasks: tasks });
      } catch (error) {
        get().reportError(error, '加载蒸馏任务失败');
      }
    },

    pauseDistill: async (id) => {
      try {
        const task = await api.skills.pauseTask(id);
        set((state) => ({ skillTasks: state.skillTasks.map((item) => (item.id === id ? task : item)) }));
      } catch (error) {
        get().reportError(error, '暂停失败');
      }
    },

    resumeDistill: async (id) => {
      try {
        const task = await api.skills.resumeTask(id);
        set((state) => ({ skillTasks: state.skillTasks.map((item) => (item.id === id ? task : item)) }));
      } catch (error) {
        get().reportError(error, '继续失败');
      }
    },

    cancelDistill: async (id) => {
      try {
        const task = await api.skills.cancelTask(id);
        set((state) => ({ skillTasks: state.skillTasks.map((item) => (item.id === id ? task : item)) }));
      } catch (error) {
        get().reportError(error, '取消失败');
      }
    },

    startCharacterDistill: async (input) => {
      try {
        const task = await api.characters.startDistill(input);
        set((state) => ({
          characterDistillTasks: [task, ...state.characterDistillTasks.filter((item) => item.id !== task.id)],
        }));
        get().toast('已开始蒸馏，可以最小化工坊继续写', 'info', {
          title: `共 ${task.chunkTotal} 个分块`,
          detail: `预处理 → ${task.translate ? '翻译 → ' : ''}角色提炼 → 生成卡片；完成后逐个审核角色卡。`,
        });
      } catch (error) {
        get().reportError(error, '无法开始蒸馏');
      }
    },

    refreshCharacterDistillTasks: async () => {
      try {
        const tasks = await api.characters.distillTasks();
        if (tasks.length) set({ characterDistillTasks: tasks });
      } catch (error) {
        get().reportError(error, '加载蒸馏任务失败');
      }
    },

    cancelCharacterDistill: async (id) => {
      try {
        const task = await api.characters.cancelDistill(id);
        set((state) => ({
          characterDistillTasks: state.characterDistillTasks.map((item) => (item.id === id ? task : item)),
        }));
        get().toast('已取消蒸馏任务', 'info');
      } catch (error) {
        get().reportError(error, '取消失败');
      }
    },

    saveDistillCards: async (drafts) => {
      const list = drafts.filter((draft) => draft.name.trim());
      if (!list.length) return 0;
      let saved = 0;
      const failures: string[] = [];
      // Sequential on purpose: a local SQLite write per card is cheap, and one
      // bad draft must not abort the rest of the batch.
      for (const draft of list) {
        try {
          await api.characters.create(draft);
          saved += 1;
        } catch (error) {
          failures.push(`${draft.name}：${errorMessage(error)}`);
        }
      }
      if (saved) await get().refreshBootstrap();
      if (failures.length) {
        get().toast(`存入 ${saved} 张，${failures.length} 张失败`, 'error', {
          title: '部分角色卡没有保存',
          detail: failures.join('\n'),
        });
      } else {
        get().toast(`已存入角色库：${saved} 张角色卡`, 'success');
      }
      return saved;
    },

    exportDistillCards: async (drafts) => {
      try {
        const result = await api.characters.exportDistillCards(drafts);
        if (result) {
          get().toast(`已导出 ${result.files.length} 张角色卡`, 'success', {
            title: '导出完成',
            detail: result.dir,
          });
        }
        return result;
      } catch (error) {
        get().reportError(error, '导出角色卡失败');
        return null;
      }
    },

    saveState: async (next) => {
      const chatId = get().activeChatId;
      if (!chatId) return;
      try {
        const saved = await api.state.save(chatId, next);
        const bundle = get().bundle;
        if (bundle) set({ bundle: { ...bundle, state: saved } });
        get().toast('状态已保存', 'success');
      } catch (error) {
        get().toast(`保存状态失败：${errorMessage(error)}`, 'error');
      }
    },

    updateStateWithAI: async () => {
      const chatId = get().activeChatId;
      if (!chatId) return;
      try {
        const next = await api.state.updateWithAI({ chatId, reason: 'manual' });
        if (next) {
          const bundle = get().bundle;
          if (bundle) set({ bundle: { ...bundle, state: next } });
          get().toast('AI 已更新场景状态', 'success');
        }
      } catch (error) {
        get().toast(errorMessage(error), 'error');
      }
    },

    saveMemory: async (draft) => {
      const chatId = get().activeChatId;
      if (!chatId) return;
      try {
        await api.memories.upsert(chatId, draft);
        const memories = await api.memories.list(chatId);
        const bundle = get().bundle;
        if (bundle) set({ bundle: { ...bundle, memories } });
        get().toast('记忆已保存', 'success');
      } catch (error) {
        get().toast(`保存记忆失败：${errorMessage(error)}`, 'error');
      }
    },

    deleteMemory: async (id) => {
      const chatId = get().activeChatId;
      if (!chatId) return;
      try {
        await api.memories.remove(id);
        const memories = await api.memories.list(chatId);
        const bundle = get().bundle;
        if (bundle) set({ bundle: { ...bundle, memories } });
        get().toast('记忆已删除', 'success');
      } catch (error) {
        get().toast(`删除记忆失败：${errorMessage(error)}`, 'error');
      }
    },

    toggleMemoryPin: async (id) => {
      try {
        await api.memories.togglePin(id);
        const chatId = get().activeChatId;
        if (!chatId) return;
        const memories = await api.memories.list(chatId);
        const bundle = get().bundle;
        if (bundle) set({ bundle: { ...bundle, memories } });
      } catch (error) {
        get().toast(`更新固定状态失败：${errorMessage(error)}`, 'error');
      }
    },

    updateMemoriesWithAI: async (mode = 'both') => {
      const chatId = get().activeChatId;
      if (!chatId) return;
      try {
        const memories = await api.memories.updateWithAI({ chatId, reason: 'manual', mode });
        if (memories) {
          const bundle = get().bundle;
          if (bundle) set({ bundle: { ...bundle, memories } });
          get().toast('记忆已更新', 'success');
        }
      } catch (error) {
        get().toast(errorMessage(error), 'error');
      }
    },

    setLeftOpen: (open) => set({ leftOpen: open }),
    setRightOpen: (open) => set({ rightOpen: open }),
    setLeftTab: (tab) => set({ leftTab: tab }),
    setRightTab: (tab) => set({ rightTab: tab }),
    openModal: (modal) => set({ modal }),
    closeModal: () => set({ modal: null }),
    requestConfirm: (confirm) => set({ confirm }),
    closeConfirm: () => set({ confirm: null }),
    toast: (message, kind = 'info', extra) => {
      const id = uid('toast');
      const next: Toast = { id, kind, message, ...extra };
      set((state) => ({ toasts: [...state.toasts.slice(-3), next] }));
      // Errors stay until the user closes them: long JSON and remediation
      // hints are unreadable in 3.8 seconds.
      if (kind !== 'error') {
        setTimeout(() => get().dismissToast(id), 3800);
      }
      return id;
    },
    reportError: (error, fallbackTitle) => {
      const described = describeError(error, fallbackTitle);
      get().toast(described.message, 'error', {
        title: described.title,
        detail: described.detail,
        code: described.code,
      });
    },
    dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
    clearStreamError: () => set({ streamError: null }),
    setMaximized: (value) => set({ isMaximized: value }),

    handleStream: (event) => {
      if (event.chatId !== get().activeChatId) return;
      if (event.type === 'start') {
        set({ isStreaming: true, streamingMessageId: event.messageId });
        return;
      }
      if (event.type === 'delta' && event.delta) {
        pendingDelta.set(event.messageId, (pendingDelta.get(event.messageId) ?? '') + event.delta);
        scheduleFlush();
        return;
      }
      if (event.type === 'done' || event.type === 'error') {
        flushDeltas();
        const state = get();
        const exists = state.bundle?.messages.some((message) => message.id === event.messageId);
        if (!exists) {
          completedStreams.set(event.messageId, { error: event.type === 'error' ? event.error : undefined });
          return;
        }
        let messages = state.bundle?.messages ?? [];
        if (event.type === 'error') {
          messages = messages.map((message) =>
            message.id === event.messageId
              ? { ...message, meta: { ...message.meta, error: event.error } }
              : message,
          );
        }
        set({
          bundle: state.bundle ? { ...state.bundle, messages } : state.bundle,
          isStreaming: false,
          isSending: false,
          streamingMessageId: null,
          streamError: event.type === 'error' ? event.error ?? '生成失败' : null,
          contextUsage: event.usage
            ? {
                used: event.usage.totalTokens,
                total: event.usage.contextLength,
                percent: event.usage.contextPercent,
              }
            : state.contextUsage,
        });
        if (event.type === 'error') {
          get().toast(event.error ?? '生成失败', 'error');
        } else if (event.error) {
          get().toast(event.error, 'info');
        }
        void get().refreshSummaries();
      }
    },
  };
});
