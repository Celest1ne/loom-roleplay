import type {
  Character,
  Chat,
  ChatMessage,
  ContentMode,
  GameState,
  Memory,
  ModelConfig,
  Persona,
  PromptBlock,
  PromptPreview,
  PromptPreset,
  PromptResolvedBlock,
  Skill,
  WorldbookEntry,
} from '../shared/types';
import { CONTENT_MODE_META } from '../shared/constants';
import { estimateMessages, estimateTokens } from './tokens';
import type { AdapterMessage } from './model-adapter';

export interface PromptBuildContext {
  chat: Chat;
  character: Character;
  persona: Persona | null;
  state: GameState;
  memories: Memory[];
  messages: ChatMessage[];
  preset: PromptPreset;
  model: ModelConfig | null;
  worldbookEntries: WorldbookEntry[];
  /** Enabled behavioural modules reaching this turn (already preselected). */
  skills?: Skill[];
  skillLazyThreshold?: number;
  /** Master switch from settings; false removes the module layer entirely. */
  skillsEnabled?: boolean;
  contentMode: ContentMode;
  userDisplayName: string;
  draftContent?: string;
  ooc?: boolean;
  tempInstruction?: string;
  mode?: 'send' | 'regenerate' | 'continue';
  now?: number;
}

export interface AuxPrompt {
  messages: AdapterMessage[];
  system: string;
  user: string;
  label: string;
}

const CJK_TAG = /^\s*\[(OOC|IC)\]\s*/i;

export function stripModeTags(content: string): string {
  return content.replace(CJK_TAG, '').trim();
}

export function detectOoc(content: string): boolean {
  return /^\s*\[OOC\]/i.test(content);
}

export function detectIc(content: string): boolean {
  return /^\s*\[IC\]/i.test(content);
}

function section(title: string, body: string): string {
  const trimmed = body.trim();
  if (!trimmed) return '';
  return `【${title}】\n${trimmed}`;
}

export function formatCharacter(character: Character): string {
  const lines = [
    section('姓名', character.name),
    section('年龄 / 身份', [character.age, character.identity].filter(Boolean).join(' · ')),
    section('外貌', character.appearance),
    section('性格', character.personality),
    section('说话风格', character.speechStyle),
    section('背景', character.background),
    section('当前场景', character.scenario),
    section('当前目标', character.currentGoal),
    section('与用户的关系', character.relation),
    section('秘密（仅作为表演依据）', character.secret),
    section('禁忌与底线', character.taboos),
    section('示例对话（仅参考语气，不要照抄）', character.examples),
    section('角色专属系统提示', character.systemPrompt),
  ].filter(Boolean);
  return lines.join('\n\n');
}

export function formatPersona(persona: Persona | null, fallbackName: string): string {
  if (!persona) return `姓名：${fallbackName}\n（用户尚未设置详细人设。）`;
  return [
    section('姓名', persona.name || fallbackName),
    section('身份', persona.identity),
    section('外貌', persona.appearance),
    section('与角色的关系', persona.relation),
    section('角色已知的信息', persona.knownInfo),
    section('不要触碰的禁忌', persona.taboos),
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function formatState(state: GameState): string {
  return JSON.stringify(state, null, 2);
}

export function formatMemories(memories: Memory[]): string {
  const summary = [...memories]
    .filter((memory) => memory.kind === 'summary')
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  const pinned = memories.filter((memory) => memory.kind === 'pinned' || memory.pinned);
  const pinnedIds = new Set(pinned.map((memory) => memory.id));
  const longTerm = memories
    .filter((memory) => memory.kind === 'long' && !pinnedIds.has(memory.id))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 8);
  const threads = memories.filter((memory) => memory.kind === 'thread' && memory.pinned === false);
  const parts: string[] = [];
  if (summary) parts.push(`【剧情摘要】\n${summary.content}`);
  if (pinned.length) parts.push(`【固定记忆】\n${pinned.map((memory) => `- ${memory.content}`).join('\n')}`);
  if (longTerm.length) parts.push(`【长期记忆】\n${longTerm.map((memory) => `- ${memory.content}`).join('\n')}`);
  const openThreads = threads.filter((memory) => !/已解决|resolved/i.test(memory.content)).slice(0, 6);
  if (openThreads.length) {
    parts.push(`【未解线索】\n${openThreads.map((memory) => `- ${memory.content}`).join('\n')}`);
  }
  return parts.join('\n\n');
}

export function matchWorldbook(
  entries: WorldbookEntry[],
  searchText: string,
  maxEntries: number,
): WorldbookEntry[] {
  const haystack = searchText.toLowerCase();
  const scored: Array<{ entry: WorldbookEntry; score: number }> = [];
  for (const entry of entries) {
    if (!entry.enabled) continue;
    const primary = entry.keywords.filter(Boolean);
    const secondary = entry.secondaryKeywords.filter(Boolean);
    const matches = (keyword: string) => {
      const needle = entry.caseSensitive ? keyword : keyword.toLowerCase();
      const target = entry.caseSensitive ? searchText : haystack;
      return needle.length > 0 && target.includes(needle);
    };
    let hit = entry.constant;
    if (!hit && primary.length) hit = primary.some(matches);
    if (hit && !entry.constant && secondary.length) hit = secondary.some(matches);
    if (!hit) continue;
    scored.push({
      entry,
      score: entry.priority + (entry.constant ? 1000 : 0) + primary.length * 0.1,
    });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.entry.order - b.entry.order)
    .slice(0, Math.max(1, maxEntries))
    .map((item) => item.entry);
}

function renderWorldbook(entries: WorldbookEntry[]): string {
  return entries
    .map((entry) => {
      const keywords = entry.keywords.length ? `[${entry.keywords.join(' / ')}] ` : '';
      return `- ${keywords}${entry.content.trim()}`;
    })
    .join('\n');
}

function transcript(messages: ChatMessage[], names: { char: string; user: string }, limit = 16): string {
  return messages
    .slice(-limit)
    .map((message) => {
      const content = stripModeTags(message.content);
      return `${message.role === 'assistant' ? names.char : names.user}: ${content}`;
    })
    .join('\n\n')
    .slice(-6000);
}

function applyPlaceholders(template: string, values: Record<string, string>): string {
  let output = template;
  const keys = Object.keys(values).sort((a, b) => b.length - a.length);
  for (const key of keys) {
    output = output.split(`{{${key}}}`).join(values[key]);
  }
  return output;
}

function effectiveContextLength(model: ModelConfig | null): number {
  if (!model) return 8192;
  if (model.provider === 'ollama') return Math.max(2048, model.numCtx || model.contextLength || 8192);
  return Math.max(2048, model.contextLength || 8192);
}

function makeBaseValues(
  ctx: PromptBuildContext,
  worldbook: string,
  characterBlock: string,
  personaBlock: string,
  stateBlock: string,
  memoryBlock: string,
): Record<string, string> {
  const userName = ctx.persona?.name || ctx.userDisplayName || '旅人';
  return {
    char: ctx.character.name,
    char_name: ctx.character.name,
    user: userName,
    user_name: userName,
    content_mode: CONTENT_MODE_META[ctx.contentMode].policy,
    character: characterBlock,
    persona: personaBlock,
    worldbook,
    state: stateBlock,
    memory: memoryBlock,
    date: new Date(ctx.now ?? Date.now()).toLocaleString('zh-CN', { hour12: false }),
    scenario: ctx.character.scenario || ctx.chat.scene,
  };
}

function resolveBlock(
  block: PromptBlock,
  values: Record<string, string>,
  dynamic: { worldbook: string; state: string; memory: string; worldbookHit: boolean; memoryHit: boolean },
): string {
  if (block.kind === 'text') return applyPlaceholders(block.template, values).trim();
  if (block.kind === 'worldbook') {
    if (!dynamic.worldbookHit) return '';
    return applyPlaceholders(block.template, { ...values, worldbook: dynamic.worldbook }).trim();
  }
  if (block.kind === 'state') {
    return applyPlaceholders(block.template, { ...values, state: dynamic.state }).trim();
  }
  if (block.kind === 'memory') {
    if (!dynamic.memoryHit) return '';
    return applyPlaceholders(block.template, { ...values, memory: dynamic.memory }).trim();
  }
  return '';
}

function prepareHistory(
  ctx: PromptBuildContext,
  inputContent: string,
  mode: 'send' | 'regenerate' | 'continue',
): AdapterMessage[] {
  const history: AdapterMessage[] = ctx.messages.map((message) => ({
    role: message.role === 'system' ? 'system' : message.role,
    content: stripModeTags(message.content),
  }));
  if (mode === 'continue') {
    history.push({ role: 'user', content: ctx.preset.templates.continue });
    return history;
  }
  if (mode === 'send' && inputContent && history[history.length - 1]?.content !== inputContent) {
    history.push({ role: 'user', content: inputContent });
  } else if (mode === 'send' && inputContent && history[history.length - 1]?.content === inputContent) {
    // Already part of the persisted path (for example previewing an existing chat).
  }
  return history;
}

/**
 * Behavioural modules describe *how* the character acts. They are injected as a
 * dedicated layer rather than inside the character card so the prompt preview
 * can show (and the user can uncheck) exactly what is shaping the reply.
 */
function renderSkills(skills: Skill[]): string {
  if (!skills.length) return '';
  const selected: string[] = [];
  let budget = 1400;
  for (const skill of skills) {
    let block = [`### ${skill.name}`, skill.whenToUse ? `适用场景：${skill.whenToUse}` : '', skill.body.trim()]
      .filter(Boolean)
      .join('\n');
    let cost = estimateTokens(block);
    // One runaway module must not eat the whole layer; trim it instead of
    // silently starving the modules after it.
    if (cost > 600) {
      const keep = Math.max(200, Math.floor((block.length * 600) / cost) - 12);
      block = `${block.slice(0, keep).trimEnd()}…（模块过长，已截断）`;
      cost = estimateTokens(block);
    }
    if (cost > budget && selected.length) break;
    selected.push(block);
    budget -= cost;
  }
  if (!selected.length) return '';
  return [
    '【行为模块 · 生效中】',
    '以下规则描述角色“怎么做”。它们优先于一般写作建议，但不得覆盖角色卡的身份、底线与安全策略。',
    '',
    selected.join('\n\n'),
  ].join('\n');
}

/** Keyword preselection: v1 has no Function Calling, so bound skills are
 *  ranked against the recent scene text before the bodies are paid for. */
function preselectSkills(skills: Skill[], searchText: string, threshold: number): Skill[] {
  const enabled = skills.filter((skill) => skill.enabled);
  const limit = Math.max(1, threshold);
  if (enabled.length <= limit) return enabled;
  const haystack = searchText.toLowerCase();
  const scored = enabled.map((skill) => {
    const terms = [skill.name, ...skill.tags, ...skill.whenToUse.split(/[,，、\s]+/)]
      .map((term) => term.trim().toLowerCase())
      .filter((term) => term.length >= 2);
    const score = terms.reduce((sum, term) => (haystack.includes(term) ? sum + 1 : sum), 0);
    return { skill, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const hits = scored.filter((item) => item.score > 0);
  return (hits.length ? hits : scored).slice(0, limit).map((item) => item.skill);
}

export function buildRoleplayPrompt(ctx: PromptBuildContext): PromptPreview {
  const userName = ctx.persona?.name || ctx.userDisplayName || '旅人';
  const mode = ctx.mode ?? 'send';
  const lastMessage = ctx.messages[ctx.messages.length - 1];
  const rawInput =
    ctx.draftContent !== undefined && ctx.draftContent.trim().length > 0
      ? ctx.draftContent
      : lastMessage?.role === 'user'
        ? lastMessage.content
        : '';
  const inputContent = stripModeTags(rawInput);
  const ooc =
    ctx.ooc ??
    (rawInput ? detectOoc(rawInput) && !detectIc(rawInput) : Boolean(lastMessage?.meta?.ooc));
  const characterBlock = formatCharacter(ctx.character);
  const personaBlock = formatPersona(ctx.persona, ctx.userDisplayName);
  const stateBlock = formatState(ctx.state);
  const memoryBlock = formatMemories(ctx.memories);

  const recentText = ctx.messages
    .slice(-8)
    .map((message) => message.content)
    .join('\n');
  const searchText = `${recentText}\n${inputContent}\n${ctx.state.location}\n${ctx.character.scenario}`;
  const hits = matchWorldbook(ctx.worldbookEntries, searchText, ctx.preset.maxWorldEntries);
  const worldbookBlock = renderWorldbook(hits);
  const values = makeBaseValues(ctx, worldbookBlock, characterBlock, personaBlock, stateBlock, memoryBlock);

  const resolved: PromptResolvedBlock[] = [];
  const systemParts: string[] = [];

  const dynamicBlocks: PromptBlock[] = [];
  if (ooc) {
    dynamicBlocks.push({
      id: '__ooc',
      label: 'OOC 模式',
      role: 'system',
      enabled: true,
      order: 85,
      kind: 'text',
      template: ctx.preset.templates.ooc,
    });
  }
  if (ctx.tempInstruction?.trim()) {
    dynamicBlocks.push({
      id: '__temp',
      label: '本轮临时指令',
      role: 'system',
      enabled: true,
      order: 86,
      kind: 'text',
      template: `【本轮临时指令 · 仅生效一次，不写入长期历史】\n${ctx.tempInstruction.trim()}`,
    });
  }
  if (mode === 'regenerate') {
    dynamicBlocks.push({
      id: '__regen',
      label: '重写指令',
      role: 'system',
      enabled: true,
      order: 87,
      kind: 'text',
      template: ctx.preset.templates.regenerate,
    });
  }

  const blocks = [...ctx.preset.blocks].sort((a, b) => a.order - b.order);
  let dynamicInserted = false;
  const insertDynamic = () => {
    if (dynamicInserted) return;
    dynamicInserted = true;
    for (const dynamic of dynamicBlocks) {
      const content = applyPlaceholders(dynamic.template, values).trim();
      if (!content) continue;
      resolved.push({
        id: dynamic.id,
        label: dynamic.label,
        kind: 'text',
        enabled: true,
        content,
        tokens: estimateTokens(content),
        role: 'system',
      });
      systemParts.push(content);
    }
  };

  for (const block of blocks) {
    if (!block.enabled) {
      resolved.push({
        id: block.id,
        label: block.label,
        kind: block.kind,
        enabled: false,
        content: '',
        tokens: 0,
        role: block.role,
      });
      continue;
    }
    if (block.kind === 'history') {
      insertDynamic();
      const historyContent =
        inputContent && mode === 'send'
          ? `${ctx.messages.length + 1} 条消息（最后一条为本轮输入）`
          : `${ctx.messages.length} 条消息`;
      resolved.push({
        id: block.id,
        label: block.label,
        kind: 'history',
        enabled: true,
        content: historyContent,
        tokens: 0,
        role: block.role,
      });
      continue;
    }
    if (block.kind === 'input') {
      insertDynamic();
      resolved.push({
        id: block.id,
        label: block.label,
        kind: 'input',
        enabled: true,
        content: inputContent || '（等待输入）',
        tokens: 0,
        role: 'user',
      });
      continue;
    }
    const content = resolveBlock(block, values, {
      worldbook: worldbookBlock,
      state: stateBlock,
      memory: memoryBlock,
      worldbookHit: hits.length > 0,
      memoryHit: memoryBlock.length > 0,
    });
    if (!content) {
      resolved.push({
        id: block.id,
        label: block.label,
        kind: block.kind,
        enabled: true,
        content: '',
        tokens: 0,
        role: block.role,
      });
      continue;
    }
    resolved.push({
      id: block.id,
      label: block.label,
      kind: block.kind,
      enabled: true,
      content,
      tokens: estimateTokens(content),
      role: block.role,
    });
    systemParts.push(content);
  }
  const skillBlock = renderSkills(
    ctx.skillsEnabled === false
      ? []
      : preselectSkills(ctx.skills ?? [], searchText, ctx.skillLazyThreshold ?? 3),
  );
  if (skillBlock) {
    resolved.push({
      id: '__skills',
      label: '行为模块（Skill）',
      kind: 'skills',
      enabled: true,
      content: skillBlock,
      tokens: estimateTokens(skillBlock),
      role: 'system',
    });
    systemParts.push(skillBlock);
  }
  insertDynamic();

  // If the preset has no history block, still send the actual conversation.
  const hasHistoryBlock = blocks.some((block) => block.kind === 'history');
  const history = prepareHistory(ctx, inputContent, mode);
  const systemPrompt = systemParts.join('\n\n').trim();

  let messages: AdapterMessage[] = systemPrompt
    ? [{ role: 'system', content: systemPrompt }, ...(hasHistoryBlock ? history : history)]
    : history;

  const contextLength = effectiveContextLength(ctx.model);
  const outputReserve = Math.min(ctx.model?.maxTokens ?? 1024, Math.floor(contextLength * 0.25));
  let budget = contextLength - outputReserve - 160;
  if (estimateMessages(messages) > budget && messages.length > 3) {
    let start = 1;
    const trimmedNote: AdapterMessage = {
      role: 'system',
      content: '【提示】更早的对话已折叠为长期记忆与剧情摘要，请根据摘要保持连续性。',
    };
    while (estimateMessages([messages[0], ...messages.slice(start)]) > budget && start < messages.length - 2) {
      start += 1;
    }
    messages = [messages[0], trimmedNote, ...messages.slice(start)];
  }

  const totalTokens = estimateMessages(messages);
  const contextPercent = Math.min(100, Math.round((totalTokens / contextLength) * 100));

  return {
    presetId: ctx.preset.id,
    presetName: ctx.preset.name,
    modelId: ctx.model?.id ?? null,
    modelName: ctx.model?.name ?? '未配置模型',
    provider: ctx.model?.provider ?? 'none',
    blocks: resolved,
    messages,
    systemPrompt,
    totalTokens,
    contextLength,
    contextPercent,
    worldbookHits: hits,
    estimatedOutputTokens: outputReserve,
    ooc,
    assembledAt: Date.now(),
  };
}

function auxMessages(system: string, user: string): AdapterMessage[] {
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

export function buildStatePrompt(ctx: PromptBuildContext): AuxPrompt {
  const names = { char: ctx.character.name, user: ctx.persona?.name || ctx.userDisplayName };
  const template = applyPlaceholders(ctx.preset.templates.stateUpdate, {
    state: formatState(ctx.state),
    transcript: transcript(ctx.messages, names, 18),
    char: names.char,
    user: names.user,
  });
  const user = '只输出更新后的状态 JSON 对象。';
  return { messages: auxMessages(template, user), system: template, user, label: '状态更新' };
}

export function buildMemoryPrompt(
  ctx: PromptBuildContext,
  mode: 'summary' | 'extract',
): AuxPrompt {
  const names = { char: ctx.character.name, user: ctx.persona?.name || ctx.userDisplayName };
  const existing = formatMemories(ctx.memories);
  const summary = [...ctx.memories]
    .filter((memory) => memory.kind === 'summary')
    .sort((a, b) => b.createdAt - a.createdAt)[0]?.content ?? '';
  const template = applyPlaceholders(
    mode === 'summary' ? ctx.preset.templates.memorySummary : ctx.preset.templates.memoryExtract,
    {
      char: names.char,
      user: names.user,
      transcript: transcript(ctx.messages, names, 24),
      summary,
      memories: existing || '（无）',
    },
  );
  const user = mode === 'summary' ? '只输出摘要正文。' : '只输出 JSON 数组。';
  return {
    messages: auxMessages(template, user),
    system: template,
    user,
    label: mode === 'summary' ? '记忆摘要' : '记忆提取',
  };
}
