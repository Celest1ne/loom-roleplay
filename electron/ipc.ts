import { BrowserWindow, clipboard, dialog, ipcMain, safeStorage, shell } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AppEventMap,
  AppSettings,
  ChatBundle,
  ChatMessage,
  Character,
  CharacterDistillInput,
  CharacterDraft,
  ContinueInput,
  CreateChatInput,
  GameState,
  Memory,
  MemoryDraft,
  MemoryUpdateInput,
  ModelConfig,
  ModelConfigInput,
  ModelTestResult,
  PersonaDraft,
  PreviewInput,
  PromptPreset,
  RegenerateInput,
  SendChatInput,
  SendChatResult,
  SkillDistillInput,
  SkillDraftInput,
  StateUpdateInput,
  UpdateChatInput,
  Worldbook,
  WorldbookDraft,
  WorldbookEntryDraft,
} from '../shared/types';
import { CONTENT_MODE_META, EMPTY_STATE } from '../shared/constants';
import {
  addMessage,
  branchChat,
  coerceState,
  countTurns,
  createCharacter,
  createChat,
  createImportedWorldbook,
  createModel,
  createPersona,
  createPresetFrom,
  createWorldbook,
  deleteCharacter,
  deleteChat,
  deleteMemory,
  deleteMessageDeep,
  deleteModel,
  deletePersona,
  deleteWorldbook,
  deleteWorldbookEntry,
  duplicateCharacter,
  getBootstrap,
  getChat,
  getChatBundle,
  getChatMessages,
  getCharacter,
  getDb,
  getMessage,
  getModel,
  getModelSecret,
  getPathMessages,
  getPathToMessage,
  getPersona,
  getPreset,
  getSettings,
  getState,
  getWorldbook,
  getWorldbookEntries,
  insertGeneratedMemory,
  latestSummary,
  listChats,
  listCharacters,
  listMemories,
  listModels,
  listPersonas,
  listPresets,
  listWorldbooks,
  resetPreset,
  savePreset,
  saveState,
  setActiveLeaf,
  setCharacterAvatar,
  setMessageLeaf,
  toggleMemoryPin,
  updateCharacter,
  updateChat,
  updateMessage,
  updateMessageMeta,
  updateModel,
  updateModelTestResult,
  updatePersona,
  updateSettings,
  updateWorldbook,
  upsertWorldbookEntry,
  upsertMemory,
  touchChat,
} from './db';
import {
  completeCompletion,
  ModelError,
  streamCompletion,
  testModelConnection,
  usageFromResult,
  type AdapterMessage,
} from './model-adapter';
import {
  buildMemoryPrompt,
  buildRoleplayPrompt,
  buildStatePrompt,
  detectIc,
  detectOoc,
  type PromptBuildContext,
} from './prompt';
import { estimateMessages } from './tokens';
import { getPaths, safeFileName } from './paths';
import { toErrorPayload } from './errors';
import {
  approveDraft,
  bindSkill,
  createSkill,
  deleteSkill,
  getBundle as getSkillBundle,
  getDraft,
  getSkill,
  getTask as getSkillTask,
  listDrafts,
  listSkills,
  listSkillsForCharacter,
  listTasks as listSkillTasks,
  listVersions as listSkillVersions,
  rejectDraft,
  rollbackSkill,
  setSkillEnabled,
  unbindSkill,
  updateSkill,
} from './skill-store';
import {
  cancelTask as cancelSkillTask,
  pauseTask as pauseSkillTask,
  resumeTask as resumeSkillTask,
  setSkillEmitter,
  startDistill,
  inspectSource,
} from './skills';
import {
  cancelCharacterDistill,
  getCharacterDistillTask,
  listCharacterDistillTasks,
  setCharacterDistillEmitter,
  startCharacterDistill,
} from './character-distill';
import { parseSkillMarkdown, serializeSkillMarkdown } from '../shared/skill-format';
import {
  buildSillyTavernCharacterJson,
  buildSillyTavernDraftJson,
  buildSillyTavernWorldbookJson,
  parseCharacterCardBuffer,
  parseCharacterCardJson,
  parseChatFile,
  parseWorldbookJson,
} from './sillytavern';

type GetWindow = () => BrowserWindow | null;

let getWindow: GetWindow = () => null;

function emit<K extends keyof AppEventMap>(channel: K, payload: AppEventMap[K]): void {
  const win = getWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send(`event:${channel}`, payload);
  }
}

function windowOrUndefined(): BrowserWindow | undefined {
  const win = getWindow();
  return win && !win.isDestroyed() ? win : undefined;
}

async function pickFile(filters: Electron.FileFilter[], title: string): Promise<string | null> {
  const win = windowOrUndefined();
  const options: Electron.OpenDialogOptions = {
    title,
    properties: ['openFile'],
    filters,
  };
  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
  return result.canceled ? null : result.filePaths[0] ?? null;
}

async function saveFile(defaultName: string, filters: Electron.FileFilter[], content: string): Promise<string | null> {
  const win = windowOrUndefined();
  const documents = process.env.USERPROFILE ? path.join(process.env.USERPROFILE, 'Documents') : getPaths().exports;
  const options: Electron.SaveDialogOptions = {
    title: '导出',
    defaultPath: path.join(documents, defaultName),
    filters,
  };
  const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) return null;
  await fs.writeFile(result.filePath, content, 'utf8');
  return result.filePath;
}

async function fileExists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

function cleanError(error: unknown): string {
  if (error instanceof ModelError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}

/**
 * Envelope wrapper for new IPC channels.
 *
 * Legacy channels keep throwing flat strings until they are migrated, and the
 * renderer's `invoke()` unwraps whatever shape it receives, so both styles can
 * coexist while migration happens channel by channel.
 */
function safeHandle<A extends unknown[], R>(
  channel: string,
  fn: (...args: A) => R | Promise<R>,
): void {
  ipcMain.handle(channel, async (_event, ...args: unknown[]) => {
    try {
      return { ok: true as const, data: await fn(...(args as A)) };
    } catch (error) {
      return { ok: false as const, error: toErrorPayload(error) };
    }
  });
}

function resolveModel(bundle: ChatBundle, explicitId?: string | null): ModelConfig | null {
  if (explicitId !== undefined) {
    const explicit = getModel(explicitId);
    if (explicit) return explicit;
  }
  return (
    bundle.model ??
    getModel(bundle.character.defaultModelId) ??
    getModel(getSettings().activeModelId) ??
    listModels()[0] ??
    null
  );
}

function contextFor(
  bundle: ChatBundle,
  model: ModelConfig | null,
  overrides: Partial<PromptBuildContext> = {},
): PromptBuildContext {
  const settings = getSettings();
  const skills = listSkillsForCharacter(bundle.character.id);
  return {
    chat: bundle.chat,
    character: bundle.character,
    persona: bundle.persona,
    state: bundle.state,
    memories: bundle.memories,
    messages: bundle.messages,
    preset: bundle.preset ?? getPreset('preset-deepseek-full')!,
    model,
    worldbookEntries: getWorldbookEntries(bundle.character.worldbookId),
    skills,
    skillLazyThreshold: settings.skillLazyThreshold,
    skillsEnabled: settings.skillsInPrompt !== false,
    contentMode: settings.contentMode,
    userDisplayName: settings.userDisplayName,
    ...overrides,
  };
};

function contextLength(model: ModelConfig | null): number {
  if (!model) return 8192;
  return model.provider === 'ollama'
    ? Math.max(2048, model.numCtx || model.contextLength || 8192)
    : Math.max(2048, model.contextLength || 8192);
}

function normalizeModelInput(input: ModelConfigInput): ModelConfigInput {
  const clamp = (value: unknown, min: number, max: number, fallback: number) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
  };
  return {
    ...input,
    name: input.name.trim() || input.model.trim() || '未命名模型',
    baseUrl: input.baseUrl.trim().replace(/\/+$/, ''),
    model: input.model.trim(),
    contextLength: Math.round(clamp(input.contextLength, 1024, 1_048_576, 8192)),
    temperature: clamp(input.temperature, 0, 2, 0.85),
    topP: clamp(input.topP, 0.01, 1, 0.9),
    repeatPenalty: clamp(input.repeatPenalty, 0.5, 2, 1.08),
    maxTokens: Math.round(clamp(input.maxTokens, 64, 32768, 1024)),
    numCtx: Math.round(clamp(input.numCtx, 512, 131072, 8192)),
  };
}

function parseJsonObject(text: string): any {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('模型未返回合法 JSON');
  }
}

function parseJsonArray(text: string): any[] {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    const start = cleaned.indexOf('[');
    const end = cleaned.lastIndexOf(']');
    if (start >= 0 && end > start) {
      const parsed = JSON.parse(cleaned.slice(start, end + 1));
      return Array.isArray(parsed) ? parsed : [];
    }
    return [];
  }
}

function withTimeout(ms: number): { controller: AbortController; clear: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return {
    controller,
    clear: () => clearTimeout(timer),
  };
}

// ---------------------------------------------------------------------------
// Streaming orchestration
// ---------------------------------------------------------------------------

interface ActiveStream {
  requestId: string;
  controller: AbortController;
  chatId: string;
  messageId: string;
}

const activeStreams = new Map<string, ActiveStream>();
const stateBusy = new Set<string>();
const memoryBusy = new Set<string>();

interface StartStreamOptions {
  bundle: ChatBundle;
  model: ModelConfig;
  messages: AdapterMessage[];
  assistant: ChatMessage;
  preview: SendChatResult['preview'];
}

function startRoleplayStream(options: StartStreamOptions): string {
  const { bundle, model, messages, assistant } = options;
  const requestId = crypto.randomUUID();
  const controller = new AbortController();
  activeStreams.set(bundle.chat.id, {
    requestId,
    controller,
    chatId: bundle.chat.id,
    messageId: assistant.id,
  });
  const apiKey = getModelSecret(model.id);
  const modelContext = contextLength(model);

  void (async () => {
    let accumulated = '';
    let pending = '';
    let flushTimer: NodeJS.Timeout | null = null;
    const flush = () => {
      if (!pending) return;
      emit('stream', {
        requestId,
        chatId: bundle.chat.id,
        messageId: assistant.id,
        type: 'delta',
        delta: pending,
        modelName: model.name,
      });
      pending = '';
    };
    const scheduleFlush = () => {
      if (flushTimer) return;
      flushTimer = setTimeout(() => {
        flushTimer = null;
        flush();
      }, 55);
    };

    emit('stream', {
      requestId,
      chatId: bundle.chat.id,
      messageId: assistant.id,
      type: 'start',
      modelName: model.name,
    });

    try {
      const result = await streamCompletion(
        model,
        apiKey,
        {
          messages,
          options: {
            temperature: model.temperature,
            topP: model.topP,
            repeatPenalty: model.repeatPenalty,
            maxTokens: model.maxTokens,
            numCtx: model.numCtx,
          },
        },
        (delta) => {
          accumulated += delta;
          pending += delta;
          scheduleFlush();
        },
        controller.signal,
      );
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      flush();
      if (!accumulated.trim()) {
        throw new Error('模型没有返回内容，请检查模型名称或稍后重试。');
      }
      const usage = usageFromResult(result, messages, modelContext);
      const meta = {
        ...assistant.meta,
        model: model.name,
        provider: model.provider,
        tokens: usage.totalTokens,
      };
      updateMessage(assistant.id, accumulated, meta);
      touchChat(bundle.chat.id);
      emit('stream', {
        requestId,
        chatId: bundle.chat.id,
        messageId: assistant.id,
        type: 'done',
        usage,
        modelName: model.name,
      });
      triggerBackgroundUpdates(bundle.chat.id, usage.contextPercent);
    } catch (error) {
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      flush();
      const aborted = controller.signal.aborted;
      const message = aborted ? '已停止生成' : cleanError(error);
      const usage = usageFromResult(
        {
          content: accumulated,
          promptTokens: estimateMessages(messages),
          completionTokens: undefined,
        },
        messages,
        modelContext,
      );
      updateMessage(assistant.id, accumulated, {
        ...assistant.meta,
        model: model.name,
        provider: model.provider,
        tokens: usage.totalTokens,
        error: message,
      });
      touchChat(bundle.chat.id);
      emit('stream', {
        requestId,
        chatId: bundle.chat.id,
        messageId: assistant.id,
        type: aborted ? 'done' : 'error',
        error: message,
        usage,
        modelName: model.name,
      });
    } finally {
      const active = activeStreams.get(bundle.chat.id);
      if (active?.requestId === requestId) activeStreams.delete(bundle.chat.id);
    }
  })();

  return requestId;
}

function triggerBackgroundUpdates(chatId: string, contextPercent: number): void {
  const settings = getSettings();
  if (settings.autoState) {
    void updateStateInternal(chatId, 'auto').catch(() => undefined);
  }
  if (settings.autoSummary) {
    const turns = countTurns(chatId);
    const every = Math.max(2, settings.autoSummaryEvery || 12);
    if (turns % every === 0 || contextPercent >= 78) {
      void updateMemoriesInternal(chatId, 'auto', 'both').catch(() => undefined);
    }
  }
}

async function updateStateInternal(chatId: string, reason: 'auto' | 'manual'): Promise<GameState | null> {
  if (stateBusy.has(chatId)) return null;
  stateBusy.add(chatId);
  const { controller, clear } = withTimeout(120_000);
  try {
    const bundle = getChatBundle(chatId);
    const model = resolveModel(bundle);
    if (!model) throw new Error('尚未配置模型，无法更新状态');
    const ctx = contextFor(bundle, model);
    const prompt = buildStatePrompt(ctx);
    const result = await completeCompletion(
      model,
      getModelSecret(model.id),
      {
        messages: prompt.messages,
        options: {
          temperature: 0.2,
          topP: 0.8,
          repeatPenalty: 1.02,
          maxTokens: Math.min(900, model.maxTokens),
          numCtx: model.numCtx,
        },
      },
      controller.signal,
    );
    const parsed = parseJsonObject(result.content);
    const next = coerceState(parsed, bundle.state);
    saveState(chatId, next);
    emit('state:updated', { chatId, state: next, reason });
    return next;
  } catch (error) {
    const message = controller.signal.aborted ? '状态更新超时，已保留原状态' : `状态更新失败：${cleanError(error)}`;
    emit('state:updated', { chatId, error: message, reason });
    throw new Error(message);
  } finally {
    clear();
    stateBusy.delete(chatId);
  }
}

async function updateMemoriesInternal(
  chatId: string,
  reason: 'auto' | 'manual',
  mode: 'summary' | 'extract' | 'both' = 'both',
): Promise<Memory[] | null> {
  if (memoryBusy.has(chatId)) return null;
  memoryBusy.add(chatId);
  const { controller, clear } = withTimeout(180_000);
  try {
    const bundle = getChatBundle(chatId);
    const model = resolveModel(bundle);
    if (!model) throw new Error('尚未配置模型，无法生成记忆');
    let ctx = contextFor(bundle, model);
    const apiKey = getModelSecret(model.id);
    const options = {
      temperature: 0.35,
      topP: 0.9,
      repeatPenalty: 1.05,
      maxTokens: Math.min(1000, model.maxTokens),
      numCtx: model.numCtx,
    };

    if (mode === 'summary' || mode === 'both') {
      const prompt = buildMemoryPrompt(ctx, 'summary');
      const result = await completeCompletion(model, apiKey, { messages: prompt.messages, options }, controller.signal);
      const summary = result.content
        .trim()
        .replace(/^```[a-z]*\s*/i, '')
        .replace(/```$/i, '')
        .trim()
        .slice(0, 2000);
      if (summary) {
        const existing = latestSummary(chatId);
        upsertMemory(chatId, {
          id: existing?.id,
          kind: 'summary',
          content: summary,
          importance: 4,
          pinned: existing?.pinned ?? false,
        });
        ctx = contextFor(getChatBundle(chatId), model);
      }
    }

    if (mode === 'extract' || mode === 'both') {
      const prompt = buildMemoryPrompt(ctx, 'extract');
      const result = await completeCompletion(model, apiKey, { messages: prompt.messages, options }, controller.signal);
      const items = parseJsonArray(result.content);
      for (const item of items.slice(0, 6)) {
        const content = String(item?.content ?? '').trim();
        if (!content || content.length < 4) continue;
        const rawKind = String(item?.kind ?? 'long');
        const kind: Memory['kind'] =
          rawKind === 'thread' ? 'thread' : rawKind === 'pinned' ? 'pinned' : 'long';
        const importance = Math.max(1, Math.min(5, Number(item?.importance) || 3));
        insertGeneratedMemory(chatId, kind, content.slice(0, 400), importance);
      }
    }

    const memories = listMemories(chatId);
    emit('memory:updated', { chatId, memories, reason });
    return memories;
  } catch (error) {
    const message = controller.signal.aborted
      ? '记忆生成超时，已保留原有记忆'
      : `记忆生成失败：${cleanError(error)}`;
    emit('memory:updated', { chatId, error: message, reason });
    throw new Error(message);
  } finally {
    clear();
    memoryBusy.delete(chatId);
  }
}

// ---------------------------------------------------------------------------
// Prompt preview
// ---------------------------------------------------------------------------

function buildPreview(input: PreviewInput): ReturnType<typeof buildRoleplayPrompt> {
  const bundle = getChatBundle(input.chatId);
  const model = resolveModel(bundle, input.modelId ?? undefined);
  const chat = bundle.chat;
  let messages = bundle.messages;
  let mode: 'send' | 'regenerate' | 'continue' = input.mode ?? 'send';
  let lastUser: ChatMessage | undefined;

  if (mode === 'regenerate' && input.messageId) {
    const target = getMessage(input.messageId);
    if (!target || target.chatId !== chat.id) throw new Error('要重写的消息不存在');
    messages = getPathToMessage(chat.id, target.parentId);
    mode = 'regenerate';
  }
  lastUser = [...messages].reverse().find((message) => message.role === 'user');

  const kind = input.kind ?? 'roleplay';
  const persona =
    input.personaId !== undefined && input.personaId !== null ? getPersona(input.personaId) : bundle.persona;
  const ctx = contextFor(bundle, model, {
    messages,
    persona,
    draftContent: input.content,
    ooc: input.content
      ? detectIc(input.content)
        ? false
        : Boolean(input.ooc) || detectOoc(input.content)
      : Boolean(input.ooc ?? lastUser?.meta.ooc),
    tempInstruction: input.tempInstruction,
    mode,
  });

  if (kind === 'state' || kind === 'memory') {
    const prompt = kind === 'state' ? buildStatePrompt(ctx) : buildMemoryPrompt(ctx, 'summary');
    const tokens = estimateMessages(prompt.messages);
    const modelContext = contextLength(model);
    return {
      presetId: ctx.preset.id,
      presetName: `${ctx.preset.name} · ${prompt.label}`,
      modelId: model?.id ?? null,
      modelName: model?.name ?? '未配置模型',
      provider: model?.provider ?? 'none',
      blocks: [
        {
          id: `${kind}-system`,
          label: prompt.label,
          kind: 'text',
          enabled: true,
          content: prompt.system,
          tokens: estimateMessages([{ role: 'system', content: prompt.system }]),
          role: 'system',
        },
        {
          id: `${kind}-user`,
          label: '输出指令',
          kind: 'input',
          enabled: true,
          content: prompt.user,
          tokens: 0,
          role: 'user',
        },
      ],
      messages: prompt.messages,
      systemPrompt: prompt.system,
      totalTokens: tokens,
      contextLength: modelContext,
      contextPercent: Math.min(100, Math.round((tokens / modelContext) * 100)),
      worldbookHits: [],
      estimatedOutputTokens: Math.min(model?.maxTokens ?? 900, 900),
      ooc: false,
      assembledAt: Date.now(),
    };
  }

  return buildRoleplayPrompt(ctx);
}

// ---------------------------------------------------------------------------
// Character / worldbook import helpers
// ---------------------------------------------------------------------------

async function importCharacterFile(filePath: string): Promise<{ character: Character; worldbook: Worldbook | null }> {
  const ext = path.extname(filePath).toLowerCase();
  const raw = await fs.readFile(filePath);
  const fallbackName = path.basename(filePath, ext);
  let parsed;
  if (ext === '.png') {
    parsed = parseCharacterCardBuffer(raw, fallbackName);
  } else {
    let json: unknown;
    try {
      json = JSON.parse(raw.toString('utf8'));
    } catch {
      throw new Error('JSON 文件格式无效');
    }
    parsed = parseCharacterCardJson(json, fallbackName);
  }

  const created = createCharacter(parsed.fields as CharacterDraft, parsed.raw);
  let worldbook: Worldbook | null = null;
  if (parsed.worldbook && parsed.worldbook.entries.length) {
    worldbook = createImportedWorldbook(
      parsed.worldbook.name,
      parsed.worldbook.description,
      parsed.worldbook.entries,
    );
    updateCharacter(created.id, { worldbookId: worldbook.id });
  }
  if (ext === '.png') {
    const avatarPath = path.join(getPaths().cards, `${created.id}.png`);
    await fs.writeFile(avatarPath, raw);
    setCharacterAvatar(created.id, avatarPath);
  }
  const character = getCharacter(created.id)!;
  updateSettings({ activeCharacterId: character.id });
  return { character, worldbook };
}

async function importChatFile(filePath: string, characterId?: string): Promise<{ chatId: string; count: number }> {
  const raw = await fs.readFile(filePath, 'utf8');
  const fallbackTitle = path.basename(filePath, path.extname(filePath));
  const parsed = parseChatFile(raw, fallbackTitle);
  let character: Character | null = characterId ? getCharacter(characterId) : null;
  if (!character) {
    const metaName = String((parsed.metadata as any)?.character_name ?? '');
    character = listCharacters().find((item) => item.name === metaName) ?? listCharacters()[0] ?? null;
  }
  if (!character) {
    character = createCharacter({
      name: parsed.title || '导入的角色',
      greeting: parsed.messages[0]?.content ?? '',
      creatorNotes: '由聊天记录导入自动创建',
      sourceFormat: 'native',
    } as CharacterDraft);
  }
  const settings = getSettings();
  const modelId = character.defaultModelId ?? settings.activeModelId ?? listModels()[0]?.id ?? null;
  const preset = getPreset(settings.activePresetId) ?? getPreset('preset-deepseek-full');
  const chatId = `chat-${crypto.randomUUID()}`;
  const timestamp = Date.now();
  const database = getDb();
  database
    .prepare(
      `INSERT INTO chats (id, title, character_id, persona_id, model_id, preset_id, scene, active_leaf_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    )
    .run(
      chatId,
      parsed.title || fallbackTitle,
      character.id,
      settings.activePersonaId,
      modelId,
      preset?.id ?? null,
      character.scenario,
      timestamp,
      timestamp,
    );
  const initialState = character.defaultState
    ? coerceState(character.defaultState)
    : structuredClone(EMPTY_STATE);
  database
    .prepare('INSERT INTO chat_states (chat_id, data_json, updated_at) VALUES (?, ?, ?)')
    .run(chatId, JSON.stringify(initialState), timestamp);

  let parent: string | null = null;
  const base = parsed.messages[0]?.sendDate || timestamp;
  parsed.messages.forEach((line, index) => {
    const message = addMessage(
      chatId,
      parent,
      line.isUser ? 'user' : 'assistant',
      line.content,
      {
        imported: true,
        sendDate: line.sendDate,
        original: line.original,
      },
      base + index,
    );
    parent = message.id;
  });
  if (parent) setActiveLeaf(chatId, parent);
  updateSettings({ activeCharacterId: character.id });
  return { chatId, count: parsed.messages.length };
}

async function exportChatFile(chatId: string): Promise<string | null> {
  const chat = getChat(chatId);
  if (!chat) throw new Error('会话不存在');
  const character = getCharacter(chat.characterId);
  const payload = {
    format: 'loom-chat',
    version: 1,
    exportedAt: Date.now(),
    chat,
    characterName: character?.name ?? '',
    messages: getChatMessages(chatId),
    state: getState(chatId),
    memories: listMemories(chatId),
  };
  return saveFile(
    `${safeFileName(chat.title)}.json`,
    [{ name: 'Loom 会话 JSON', extensions: ['json'] }],
    JSON.stringify(payload, null, 2),
  );
}

// ---------------------------------------------------------------------------
// IPC registration
// ---------------------------------------------------------------------------

export function registerIpcHandlers(getWindowRef: GetWindow): void {
  getWindow = getWindowRef;

  ipcMain.handle('app:bootstrap', () => ({
    ...getBootstrap(),
    encryptionAvailable: safeStorage.isEncryptionAvailable(),
  }));

  ipcMain.handle('app:open-data-dir', async () => {
    await shell.openPath(getPaths().root);
  });
  ipcMain.handle('app:get-data-dir', () => getPaths().root);
  ipcMain.handle('app:copy-text', (_event, text: string) => {
    clipboard.writeText(String(text ?? ''));
  });
  ipcMain.handle('app:pick-image', async () => {
    return pickFile([{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }], '选择图片');
  });
  ipcMain.handle('app:pick-text-file', async () => {
    return pickFile(
      [{ name: '文本', extensions: ['txt', 'md', 'markdown', 'json'] }],
      '选择要蒸馏的文本',
    );
  });
  safeHandle('app:skill-source-info', async (filePath: string, mode?: 'skill' | 'galgame') =>
    inspectSource(filePath, mode),
  );
  ipcMain.handle('app:export-text', (_event, defaultName: string, content: string) => {
    return saveFile(defaultName, [{ name: '文本', extensions: ['txt', 'md', 'json'] }], content);
  });
  ipcMain.handle('app:open-external', async (_event, url: string) => {
    if (/^https:\/\//i.test(String(url))) await shell.openExternal(String(url));
  });

  ipcMain.handle('window:minimize', () => {
    getWindow()?.minimize();
  });
  ipcMain.handle('window:toggle-maximize', () => {
    const win = getWindow();
    if (!win) return false;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
    return win.isMaximized();
  });
  ipcMain.handle('window:close', () => {
    getWindow()?.close();
  });
  ipcMain.handle('window:is-maximized', () => Boolean(getWindow()?.isMaximized()));

  // Characters -------------------------------------------------------------
  ipcMain.handle('characters:create', (_event, draft: CharacterDraft) => createCharacter(draft));
  ipcMain.handle('characters:update', (_event, id: string, draft: Partial<CharacterDraft>) =>
    updateCharacter(id, draft),
  );
  ipcMain.handle('characters:remove', (_event, id: string) => deleteCharacter(id));
  ipcMain.handle('characters:duplicate', (_event, id: string) => duplicateCharacter(id));
  ipcMain.handle('characters:import', async () => {
    const file = await pickFile(
      [{ name: 'SillyTavern 角色卡', extensions: ['png', 'json'] }],
      '导入 SillyTavern 角色卡',
    );
    if (!file) return null;
    return importCharacterFile(file);
  });
  ipcMain.handle('characters:import-path', async (_event, filePath: string) => {
    if (!filePath) return null;
    return importCharacterFile(filePath);
  });
  ipcMain.handle('characters:export', async (_event, id: string) => {
    const character = getCharacter(id);
    if (!character) throw new Error('角色不存在');
    const worldbook = character.worldbookId ? getWorldbook(character.worldbookId) : null;
    const payload = buildSillyTavernCharacterJson(character, worldbook);
    return saveFile(
      `${safeFileName(character.name)}.json`,
      [{ name: 'SillyTavern 角色卡 JSON', extensions: ['json'] }],
      JSON.stringify(payload, null, 2),
    );
  });
  ipcMain.handle('characters:set-avatar', async (_event, id: string) => {
    const file = await pickFile(
      [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      '选择角色头像',
    );
    if (!file) return null;
    const character = getCharacter(id);
    if (!character) throw new Error('角色不存在');
    const ext = path.extname(file).toLowerCase() || '.png';
    const dest = path.join(getPaths().cards, `${id}-${Date.now()}${ext}`);
    await fs.copyFile(file, dest);
    return setCharacterAvatar(id, dest);
  });

  // 蒸馏工坊：长文本 -> 预处理 -> 翻译（可选） -> 多角色提炼 -> 角色卡 ----------
  setCharacterDistillEmitter((task) => emit('character:distill', task));
  safeHandle('characters:distill-start', async (input: CharacterDistillInput) => {
    if (!listModels().length) {
      throw new Error('还没有可用的模型：请先在 设置 → 模型 中配置一个，再开始蒸馏。');
    }
    return startCharacterDistill(input);
  });
  safeHandle('characters:distill-tasks', async () => listCharacterDistillTasks());
  safeHandle('characters:distill-task', async (id: string) => getCharacterDistillTask(id));
  safeHandle('characters:distill-cancel', async (id: string) => cancelCharacterDistill(id));

  /**
   * 批量导出蒸馏结果：用户挑一个目录，每张卡写一个 SillyTavern v2 JSON。
   * 重名追加序号，绝不覆盖已有文件。
   */
  safeHandle('characters:distill-export', async (cards: CharacterDraft[]) => {
    const list = Array.isArray(cards) ? cards.filter((card) => card && card.name) : [];
    if (!list.length) throw new Error('没有选中的角色卡。');
    const win = windowOrUndefined();
    const options: Electron.OpenDialogOptions = {
      title: '选择导出目录',
      defaultPath: getPaths().exports,
      properties: ['openDirectory', 'createDirectory'],
    };
    const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    if (picked.canceled || !picked.filePaths[0]) return null;
    const dir = picked.filePaths[0];
    const files: string[] = [];
    for (const card of list) {
      const base = safeFileName(card.name || '未命名角色');
      let target = path.join(dir, `${base}.json`);
      let suffix = 2;
      while (files.includes(target) || (await fileExists(target))) {
        target = path.join(dir, `${base}-${suffix}.json`);
        suffix += 1;
      }
      await fs.writeFile(target, JSON.stringify(buildSillyTavernDraftJson(card), null, 2), 'utf8');
      files.push(target);
    }
    return { dir, files };
  });

  // Personas ---------------------------------------------------------------
  ipcMain.handle('personas:create', (_event, draft: PersonaDraft) => createPersona(draft));
  ipcMain.handle('personas:update', (_event, id: string, draft: Partial<PersonaDraft>) =>
    updatePersona(id, draft),
  );
  ipcMain.handle('personas:remove', (_event, id: string) => deletePersona(id));

  // Worldbooks -------------------------------------------------------------
  ipcMain.handle('worldbooks:get', (_event, id: string) => getWorldbook(id));
  ipcMain.handle('worldbooks:create', (_event, draft: WorldbookDraft) => createWorldbook(draft));
  ipcMain.handle('worldbooks:update', (_event, id: string, draft: Partial<WorldbookDraft>) =>
    updateWorldbook(id, draft),
  );
  ipcMain.handle('worldbooks:remove', (_event, id: string) => deleteWorldbook(id));
  ipcMain.handle('worldbooks:upsert-entry', (_event, worldbookId: string, draft: WorldbookEntryDraft) =>
    upsertWorldbookEntry(worldbookId, draft),
  );
  ipcMain.handle('worldbooks:remove-entry', (_event, worldbookId: string, entryId: string) =>
    deleteWorldbookEntry(worldbookId, entryId),
  );
  ipcMain.handle('worldbooks:import', async () => {
    const file = await pickFile(
      [{ name: 'SillyTavern 世界书', extensions: ['json'] }],
      '导入 SillyTavern 世界书',
    );
    if (!file) return null;
    const raw = await fs.readFile(file, 'utf8');
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      throw new Error('世界书 JSON 格式无效');
    }
    const parsed = parseWorldbookJson(json, path.basename(file, '.json'));
    return createImportedWorldbook(parsed.name, parsed.description, parsed.entries);
  });
  ipcMain.handle('worldbooks:export', async (_event, id: string) => {
    const book = getWorldbook(id);
    if (!book) throw new Error('世界书不存在');
    return saveFile(
      `${safeFileName(book.name)}.json`,
      [{ name: 'SillyTavern 世界书 JSON', extensions: ['json'] }],
      JSON.stringify(buildSillyTavernWorldbookJson(book), null, 2),
    );
  });

  // Chats ------------------------------------------------------------------
  ipcMain.handle('chats:create', (_event, input: CreateChatInput) => createChat(input));
  ipcMain.handle('chats:get', (_event, id: string) => getChatBundle(id));
  ipcMain.handle('chats:tree', (_event, id: string) => {
    const chat = getChat(id);
    if (!chat) throw new Error('会话不存在');
    return { chatId: id, activeLeafId: chat.activeLeafId, messages: getChatMessages(id) };
  });
  ipcMain.handle('chats:update', (_event, input: UpdateChatInput) => updateChat(input));
  ipcMain.handle('chats:remove', (_event, id: string) => deleteChat(id));
  ipcMain.handle('chats:preview', (_event, input: PreviewInput) => buildPreview(input));

  safeHandle('chats:send', async (input: SendChatInput): Promise<SendChatResult> => {
    const content = String(input.content ?? '');
    if (!content.trim()) throw new Error('请输入内容');
    const bundle = getChatBundle(input.chatId);
    const model = resolveModel(bundle, input.modelId ?? undefined);
    if (!model) throw new Error('请先在设置中添加并选择一个模型');
    const ooc = detectIc(content) ? false : Boolean(input.ooc) || detectOoc(content);
    const preview = buildRoleplayPrompt(
      contextFor(bundle, model, {
        persona:
          input.personaId !== undefined && input.personaId !== null
            ? getPersona(input.personaId)
            : bundle.persona,
        draftContent: content,
        ooc,
        tempInstruction: input.tempInstruction,
        mode: 'send',
      }),
    );
    // The transient instruction is intentionally not written to message metadata:
    // it exists only in the request currently being assembled.
    const userMessage = addMessage(bundle.chat.id, bundle.chat.activeLeafId, 'user', content, { ooc });
    const assistantMessage = addMessage(bundle.chat.id, userMessage.id, 'assistant', '', {
      model: model.name,
      provider: model.provider,
    });
    setActiveLeaf(bundle.chat.id, assistantMessage.id);
    const requestId = startRoleplayStream({
      bundle,
      model,
      messages: preview.messages,
      assistant: assistantMessage,
      preview,
    });
    return { requestId, userMessage, assistantMessage, preview };
  });

  safeHandle('chats:regenerate', async (input: RegenerateInput): Promise<SendChatResult> => {
    const target = getMessage(input.messageId);
    if (!target) throw new Error('要重写的消息不存在');
    if (target.role !== 'assistant') throw new Error('只能重写角色消息');
    const bundle = getChatBundle(target.chatId);
    const model = resolveModel(bundle, input.modelId ?? undefined);
    if (!model) throw new Error('请先选择一个模型');
    const path = getPathToMessage(bundle.chat.id, target.parentId);
    const lastUser = [...path].reverse().find((message) => message.role === 'user');
    const preview = buildRoleplayPrompt(
      contextFor(bundle, model, {
        messages: path,
        ooc: lastUser?.meta.ooc ?? false,
        tempInstruction: input.tempInstruction,
        mode: 'regenerate',
      }),
    );
    const assistantMessage = addMessage(bundle.chat.id, target.parentId, 'assistant', '', {
      model: model.name,
      provider: model.provider,
      regenerated: true,
    });
    setActiveLeaf(bundle.chat.id, assistantMessage.id);
    const requestId = startRoleplayStream({
      bundle,
      model,
      messages: preview.messages,
      assistant: assistantMessage,
      preview,
    });
    return { requestId, userMessage: null, assistantMessage, preview };
  });

  safeHandle('chats:continue', async (input: ContinueInput): Promise<SendChatResult> => {
    const bundle = getChatBundle(input.chatId);
    const model = resolveModel(bundle, input.modelId ?? undefined);
    if (!model) throw new Error('请先选择一个模型');
    if (!bundle.chat.activeLeafId) throw new Error('当前会话还没有可继续的消息');
    const lastUser = [...bundle.messages].reverse().find((message) => message.role === 'user');
    const preview = buildRoleplayPrompt(
      contextFor(bundle, model, {
        ooc: lastUser?.meta.ooc ?? false,
        tempInstruction: input.tempInstruction,
        mode: 'continue',
      }),
    );
    const assistantMessage = addMessage(bundle.chat.id, bundle.chat.activeLeafId, 'assistant', '', {
      model: model.name,
      provider: model.provider,
    });
    setActiveLeaf(bundle.chat.id, assistantMessage.id);
    const requestId = startRoleplayStream({
      bundle,
      model,
      messages: preview.messages,
      assistant: assistantMessage,
      preview,
    });
    return { requestId, userMessage: null, assistantMessage, preview };
  });

  ipcMain.handle('chats:abort', (_event, chatId: string) => {
    activeStreams.get(chatId)?.controller.abort();
  });

  ipcMain.handle('chats:edit-message', (_event, messageId: string, content: string) => {
    if (!content.trim()) throw new Error('消息内容不能为空');
    return updateMessage(messageId, content);
  });

  ipcMain.handle('chats:delete-message', (_event, messageId: string) => {
    const message = getMessage(messageId);
    if (!message) throw new Error('消息不存在');
    const database = getDb();
    const children = database.prepare('SELECT id FROM messages WHERE parent_id = ?').all(messageId) as Array<{
      id: string;
    }>;
    database.transaction(() => {
      for (const child of children) {
        database.prepare('UPDATE messages SET parent_id = ? WHERE id = ?').run(message.parentId, child.id);
      }
      database.prepare('DELETE FROM messages WHERE id = ?').run(messageId);
      const chat = getChat(message.chatId);
      if (chat?.activeLeafId === messageId) {
        database
          .prepare('UPDATE chats SET active_leaf_id = ?, updated_at = ? WHERE id = ?')
          .run(message.parentId, Date.now(), message.chatId);
      } else {
        database.prepare('UPDATE chats SET updated_at = ? WHERE id = ?').run(Date.now(), message.chatId);
      }
    })();
    return { deletedIds: [messageId], activeLeafId: getChat(message.chatId)?.activeLeafId ?? null };
  });

  ipcMain.handle('chats:delete-to-message', (_event, messageId: string) => deleteMessageDeep(messageId));
  ipcMain.handle('chats:switch-branch', (_event, chatId: string, leafId: string) => {
    setMessageLeaf(chatId, leafId);
  });
  ipcMain.handle('chats:set-leaf', (_event, chatId: string, leafId: string | null) => {
    setMessageLeaf(chatId, leafId);
  });
  ipcMain.handle('chats:branch', (_event, input: { chatId: string; messageId: string }) =>
    branchChat(input.chatId, input.messageId),
  );
  ipcMain.handle('chats:export', (_event, id: string) => exportChatFile(id));
  ipcMain.handle('chats:import-sillytavern', async (_event, characterId?: string) => {
    const file = await pickFile(
      [{ name: 'SillyTavern 聊天记录', extensions: ['jsonl', 'json'] }],
      '导入 SillyTavern 聊天记录',
    );
    if (!file) return null;
    const { chatId, count } = await importChatFile(file, characterId);
    const summary = listChats().find((chat) => chat.id === chatId);
    if (!summary) throw new Error('导入失败');
    return { chat: summary, messages: count };
  });
  ipcMain.handle('chats:import-json', async (_event, characterId?: string) => {
    const file = await pickFile(
      [{ name: '聊天记录 JSON', extensions: ['json', 'jsonl'] }],
      '导入聊天记录',
    );
    if (!file) return null;
    const { chatId, count } = await importChatFile(file, characterId);
    const summary = listChats().find((chat) => chat.id === chatId);
    if (!summary) throw new Error('导入失败');
    return { chat: summary, messages: count };
  });

  // State ------------------------------------------------------------------
  ipcMain.handle('state:get', (_event, chatId: string) => getState(chatId));
  ipcMain.handle('state:save', (_event, chatId: string, state: GameState) => saveState(chatId, state));
  ipcMain.handle('state:update-ai', (_event, input: StateUpdateInput) =>
    updateStateInternal(input.chatId, input.reason ?? 'manual'),
  );

  // Memories ---------------------------------------------------------------
  ipcMain.handle('memories:list', (_event, chatId: string) => listMemories(chatId));
  ipcMain.handle('memories:upsert', (_event, chatId: string, draft: MemoryDraft) => {
    if (!draft.content.trim()) throw new Error('记忆内容不能为空');
    return upsertMemory(chatId, draft);
  });
  ipcMain.handle('memories:remove', (_event, id: string) => deleteMemory(id));
  ipcMain.handle('memories:toggle-pin', (_event, id: string) => toggleMemoryPin(id));
  ipcMain.handle('memories:update-ai', (_event, input: MemoryUpdateInput) =>
    updateMemoriesInternal(input.chatId, input.reason ?? 'manual', input.mode ?? 'both'),
  );

  // Models -----------------------------------------------------------------
  ipcMain.handle('models:create', (_event, input: ModelConfigInput) => createModel(normalizeModelInput(input)));
  ipcMain.handle('models:update', (_event, id: string, input: Partial<ModelConfigInput>) => {
    const existing = getModel(id);
    if (!existing) throw new Error('模型配置不存在');
    return updateModel(id, normalizeModelInput({ ...existing, ...input } as ModelConfigInput));
  });
  ipcMain.handle('models:remove', (_event, id: string) => deleteModel(id));
  safeHandle('models:test', async (id: string): Promise<ModelTestResult> => {
    const config = getModel(id);
    if (!config) throw new Error('模型配置不存在');
    const result = await testModelConnection(config, getModelSecret(id));
    updateModelTestResult(id, result);
    return result;
  });
  safeHandle('models:test-draft', async (input: ModelConfigInput): Promise<ModelTestResult> => {
    const existing = input.id ? getModel(input.id) : null;
    const normalized = normalizeModelInput(input);
    const config: ModelConfig = {
      ...(existing ?? {
        id: 'draft',
        name: normalized.name,
        provider: normalized.provider,
        baseUrl: normalized.baseUrl,
        model: normalized.model,
        hasApiKey: false,
        contextLength: normalized.contextLength,
        temperature: normalized.temperature,
        topP: normalized.topP,
        repeatPenalty: normalized.repeatPenalty,
        maxTokens: normalized.maxTokens,
        numCtx: normalized.numCtx,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
      ...normalized,
      id: existing?.id ?? 'draft',
      apiKey: undefined,
      hasApiKey: existing?.hasApiKey ?? false,
    };
    const key = normalized.apiKey?.trim() || (input.id ? getModelSecret(input.id) : '');
    const result = await testModelConnection(config, key);
    if (input.id) updateModelTestResult(input.id, result);
    return result;
  });
  ipcMain.handle('models:set-active', (_event, id: string) => {
    updateSettings({ activeModelId: id });
    const chats = listChats();
    const active = chats[0];
    if (active) updateChat({ id: active.id, modelId: id });
  });

  // Presets ----------------------------------------------------------------
  ipcMain.handle('presets:save', (_event, preset: PromptPreset) => savePreset(preset));
  ipcMain.handle('presets:reset', (_event, id: string) => resetPreset(id));
  ipcMain.handle('presets:create-from', (_event, id: string, name: string) => createPresetFrom(id, name));
  ipcMain.handle('presets:set-active', (_event, id: string) => {
    updateSettings({ activePresetId: id });
  });

  // Settings ---------------------------------------------------------------
  ipcMain.handle('settings:update', (_event, patch: Partial<AppSettings>) => updateSettings(patch));
  ipcMain.handle('settings:reorder-blocks', (_event, presetId: string, blockIds: string[]) => {
    const preset = getPreset(presetId);
    if (!preset) throw new Error('预设不存在');
    const map = new Map(preset.blocks.map((block) => [block.id, block]));
    const ordered = blockIds
      .map((id, index) => {
        const block = map.get(id);
        if (!block) return null;
        map.delete(id);
        return { ...block, order: (index + 1) * 10 };
      })
      .filter(Boolean) as PromptPreset['blocks'];
    let nextOrder = (ordered.length + 1) * 10;
    for (const remaining of map.values()) {
      ordered.push({ ...remaining, order: nextOrder });
      nextOrder += 10;
    }
    return savePreset({ ...preset, blocks: ordered });
  });

  // -------------------------------------------------------------------------
  // Skills (behavioural modules)
  // -------------------------------------------------------------------------

  setSkillEmitter((task) => emit('skill:task', task));

  safeHandle('skills:list', async (characterId: string | null) => getSkillBundle(characterId));
  safeHandle('skills:create', async (input: SkillDraftInput) => createSkill(input));
  safeHandle('skills:update', async (id: string, patch: Partial<SkillDraftInput>, note?: string) =>
    updateSkill(id, patch, note),
  );
  safeHandle('skills:remove', async (id: string) => {
    deleteSkill(id);
  });
  safeHandle('skills:set-enabled', async (id: string, enabled: boolean) => setSkillEnabled(id, enabled));
  safeHandle('skills:bind', async (characterId: string, skillId: string, enabled: boolean) => {
    bindSkill(characterId, skillId, enabled);
  });
  safeHandle('skills:unbind', async (characterId: string, skillId: string) => {
    unbindSkill(characterId, skillId);
  });
  safeHandle('skills:versions', async (skillId: string) => listSkillVersions(skillId));
  safeHandle('skills:rollback', async (skillId: string, version: number) => rollbackSkill(skillId, version));
  safeHandle('skills:drafts', async (characterId: string | null) => listDrafts(characterId));
  safeHandle('skills:approve-draft', async (id: string) => approveDraft(id));
  safeHandle('skills:reject-draft', async (id: string) => {
    rejectDraft(id);
  });
  safeHandle('skills:start-distill', async (input: SkillDistillInput) => {
    if (!listModels().length) {
      throw new Error('还没有可用的模型：请先在 设置 → 模型 中配置一个，再开始蒸馏。');
    }
    return startDistill(input);
  });
  safeHandle('skills:task', async (id: string) => getSkillTask(id));
  safeHandle('skills:tasks', async () => listSkillTasks());
  safeHandle('skills:pause-task', async (id: string) => pauseSkillTask(id));
  safeHandle('skills:resume-task', async (id: string) => resumeSkillTask(id));
  safeHandle('skills:cancel-task', async (id: string) => cancelSkillTask(id));
  safeHandle('skills:import-md', async (characterId: string | null) => {
    const filePath = await pickFile(
      [{ name: 'Skill 文件', extensions: ['md', 'markdown', 'txt'] }],
      '导入 SKILL.md',
    );
    if (!filePath) return null;
    const raw = await fs.readFile(filePath, 'utf8');
    const { frontmatter, body } = parseSkillMarkdown(raw);
    if (!body.trim()) throw new Error('这个文件没有可用的正文（frontmatter 之后为空）。');
    const skill = createSkill({
      characterId: characterId ?? null,
      name: frontmatter.name || path.basename(filePath).replace(/\.[^.]+$/, ''),
      description: frontmatter.description,
      whenToUse: frontmatter.whenToUse,
      body,
      tags: frontmatter.tags,
      source: 'imported',
    });
    if (characterId && !frontmatter.character) bindSkill(characterId, skill.id, true);
    return skill;
  });
  safeHandle('skills:export-md', async (id: string) => {
    const skill = getSkill(id);
    if (!skill) throw new Error('Skill 不存在');
    const content = serializeSkillMarkdown(skill, {
      ...(skill.characterId ? { character_id: skill.characterId } : {}),
      source: skill.source,
    });
    const defaultName = `${safeFileName(skill.name) || 'SKILL'}.md`;
    return saveFile(defaultName, [{ name: 'Skill 文件', extensions: ['md'] }], content);
  });

  // A convenience channel used by the renderer to show content mode policy.
  ipcMain.handle('app:content-mode', () => CONTENT_MODE_META);
}
