import { inflateSync } from 'node:zlib';
import type { Character, CharacterDraft, Worldbook, WorldbookEntry } from '../shared/types';

export interface ParsedCardResult {
  fields: Partial<Character>;
  worldbook: {
    name: string;
    description: string;
    entries: Array<Partial<WorldbookEntry>>;
  } | null;
  spec: 'sillytavern-v2' | 'sillytavern-v3';
  raw: unknown;
}

export interface ParsedWorldbook {
  name: string;
  description: string;
  entries: Array<Partial<WorldbookEntry>>;
}

export interface ParsedChatLine {
  isUser: boolean;
  content: string;
  sendDate: number;
  name: string;
  original: Record<string, unknown>;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Extract every tEXt / zTXt / iTXt chunk from a PNG file. */
export function extractPngTextChunks(buffer: Buffer): Record<string, string> {
  if (buffer.length < 8 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('这不是有效的 PNG 文件');
  }
  const chunks: Record<string, string> = {};
  let offset = 8;
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) break;
    const data = buffer.subarray(dataStart, dataEnd);
    try {
      if (type === 'tEXt') {
        const zero = data.indexOf(0);
        if (zero > 0) {
          chunks[data.toString('latin1', 0, zero)] = data.toString('latin1', zero + 1);
        }
      } else if (type === 'zTXt') {
        const zero = data.indexOf(0);
        if (zero > 0) {
          const method = data[zero + 1];
          if (method === 0) {
            chunks[data.toString('latin1', 0, zero)] = inflateSync(data.subarray(zero + 2)).toString('utf8');
          }
        }
      } else if (type === 'iTXt') {
        const zero = data.indexOf(0);
        if (zero > 0) {
          const keyword = data.toString('latin1', 0, zero);
          const compressionFlag = data[zero + 1];
          let cursor = zero + 3;
          cursor = data.indexOf(0, cursor) + 1; // language tag
          cursor = data.indexOf(0, cursor) + 1; // translated keyword
          if (cursor > 0 && cursor <= data.length) {
            const textData = data.subarray(cursor);
            chunks[keyword] =
              compressionFlag === 1 ? inflateSync(textData).toString('utf8') : textData.toString('utf8');
          }
        }
      }
    } catch {
      // A malformed ancillary chunk should never block importing the card.
    }
    if (type === 'IEND') break;
    offset = dataEnd + 4;
  }
  return chunks;
}

function decodeCardPayload(value: string): unknown | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  try {
    const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
    return JSON.parse(decoded);
  } catch {
    return null;
  }
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}

function asKeywords(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(asString).map((s) => s.trim()).filter(Boolean);
  if (typeof value === 'string') {
    return value
      .split(/[,，\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function mapBookEntries(rawBook: any): ParsedCardResult['worldbook'] {
  if (!rawBook) return null;
  const rawEntries = Array.isArray(rawBook.entries)
    ? rawBook.entries
    : rawBook.entries && typeof rawBook.entries === 'object'
      ? Object.values(rawBook.entries)
      : [];
  const entries = rawEntries.map((entry: any, index: number) => {
    const position = ['before_char', 'after_char', 'before_history', 'at_depth'].includes(entry?.position)
      ? entry.position
      : 'before_char';
    return {
      keywords: asKeywords(entry?.keys ?? entry?.key ?? entry?.keywords),
      secondaryKeywords: asKeywords(entry?.secondary_keys ?? entry?.keysecondary),
      content: asString(entry?.content),
      enabled: entry?.enabled !== false && entry?.disable !== true,
      priority: Number.isFinite(Number(entry?.priority)) ? Number(entry.priority) : 50,
      position: position as WorldbookEntry['position'],
      constant: Boolean(entry?.constant),
      order: Number.isFinite(Number(entry?.insertion_order ?? entry?.order))
        ? Number(entry.insertion_order ?? entry.order)
        : index,
      caseSensitive: Boolean(entry?.case_sensitive),
    };
  });
  return {
    name: asString(rawBook.name) || '导入的世界书',
    description: asString(rawBook.description),
    entries,
  };
}

export function parseCharacterCardBuffer(buffer: Buffer, fallbackName = '未命名角色'): ParsedCardResult {
  const chunks = extractPngTextChunks(buffer);
  const payload = chunks.ccv3 ?? chunks.chara ?? chunks.Chara ?? chunks.character;
  if (!payload) {
    throw new Error('PNG 中未找到角色卡元数据（chara / ccv3）');
  }
  let parsed = decodeCardPayload(payload);
  if (!parsed || typeof parsed !== 'object') throw new Error('角色卡元数据无法解析为 JSON');
  if (Array.isArray(parsed)) parsed = parsed[0];
  if (!parsed || typeof parsed !== 'object') throw new Error('角色卡元数据为空');

  const root = parsed as Record<string, any>;
  const spec = root.spec === 'chara_card_v3' ? 'sillytavern-v3' : 'sillytavern-v2';
  const data = root.data && typeof root.data === 'object' ? root.data : root;

  const fields: Partial<Character> = {
    name: asString(data.name) || fallbackName,
    age: asString(data.age),
    identity: asString(data.identity),
    appearance: asString(data.appearance),
    personality: asString(data.personality),
    speechStyle: asString(data.speech_style),
    background: asString(data.description),
    scenario: asString(data.scenario),
    currentGoal: asString(data.current_goal),
    secret: asString(data.secret),
    taboos: asString(data.taboos),
    relation: asString(data.relation),
    examples: asString(data.mes_example),
    greeting: asString(data.first_mes),
    altGreetings: Array.isArray(data.alternate_greetings)
      ? data.alternate_greetings.map(asString).filter(Boolean)
      : [],
    systemPrompt: asString(data.system_prompt),
    creatorNotes: asString(data.creator_notes),
    tags: Array.isArray(data.tags) ? data.tags.map(asString).filter(Boolean) : [],
    sourceFormat: spec,
    cardJson: root,
    defaultState: null,
    worldbookId: null,
    defaultModelId: null,
  };

  return {
    fields,
    worldbook: mapBookEntries(data.character_book),
    spec,
    raw: root,
  };
}

export function parseCharacterCardJson(json: unknown, fallbackName = '未命名角色'): ParsedCardResult {
  let root = json as Record<string, any>;
  if (Array.isArray(root)) root = root[0];
  if (!root || typeof root !== 'object') throw new Error('JSON 不是有效的角色卡');
  const wrapped = root.spec || root.data;
  const data = wrapped && typeof root.data === 'object' ? root.data : root;
  const spec = root.spec === 'chara_card_v3' ? 'sillytavern-v3' : 'sillytavern-v2';
  const fields: Partial<Character> = {
    name: asString(data.name) || asString(root.name) || fallbackName,
    age: asString(data.age),
    identity: asString(data.identity),
    appearance: asString(data.appearance),
    personality: asString(data.personality ?? root.personality),
    speechStyle: asString(data.speech_style),
    background: asString(data.description ?? root.description),
    scenario: asString(data.scenario ?? root.scenario),
    currentGoal: asString(data.current_goal),
    secret: asString(data.secret),
    taboos: asString(data.taboos),
    relation: asString(data.relation),
    examples: asString(data.mes_example ?? root.mes_example),
    greeting: asString(data.first_mes ?? root.first_mes),
    altGreetings: Array.isArray(data.alternate_greetings ?? root.alternate_greetings)
      ? (data.alternate_greetings ?? root.alternate_greetings).map(asString).filter(Boolean)
      : [],
    systemPrompt: asString(data.system_prompt ?? root.system_prompt),
    creatorNotes: asString(data.creator_notes ?? root.creator_notes),
    tags: Array.isArray(data.tags) ? data.tags.map(asString) : [],
    sourceFormat: spec,
    cardJson: root,
    defaultState: null,
    worldbookId: null,
    defaultModelId: null,
  };
  return {
    fields,
    worldbook: mapBookEntries(data.character_book),
    spec,
    raw: root,
  };
}

export function parseWorldbookJson(json: unknown, fallbackName = '导入的世界书'): ParsedWorldbook {
  const root = json as any;
  if (!root) throw new Error('世界书内容为空');
  const rawBook = root.character_book ?? root;
  const mapped = mapBookEntries(rawBook);
  if (!mapped) throw new Error('世界书缺少 entries 字段');
  const rawEntries = Array.isArray(rawBook.entries)
    ? rawBook.entries
    : rawBook.entries && typeof rawBook.entries === 'object'
      ? Object.values(rawBook.entries)
      : [];
  // Keep SillyTavern comments as a readable prefix when content itself is empty.
  mapped.entries = mapped.entries.map((entry, index) => {
    const source: any = rawEntries[index];
    if (!entry.content && source?.comment) entry.content = asString(source.comment);
    return entry;
  });
  return {
    name: asString(rawBook.name) || fallbackName,
    description: asString(rawBook.description),
    entries: mapped.entries,
  };
}

export function parseChatFile(raw: string, fallbackTitle: string): {
  title: string;
  messages: ParsedChatLine[];
  metadata: Record<string, unknown>;
  format: 'sillytavern' | 'loom';
} {
  let loom: any = null;
  try {
    loom = JSON.parse(raw);
  } catch {
    loom = null;
  }
  if (loom && loom.format === 'loom-chat' && Array.isArray(loom.messages)) {
    const messages: ParsedChatLine[] = loom.messages.map((m: any) => ({
      isUser: m.role === 'user',
      content: asString(m.content),
      sendDate: Number(m.createdAt) || Date.now(),
      name: asString(m.meta?.name),
      original: { loom: true, role: m.role, meta: m.meta ?? {} },
    }));
    return {
      title: asString(loom.chat?.title) || fallbackTitle,
      messages,
      metadata: { importedFrom: 'loom', sourceChatId: loom.chat?.id ?? null },
      format: 'loom',
    };
  }

  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const parsedLines: any[] = [];
  for (const line of lines) {
    try {
      parsedLines.push(JSON.parse(line));
    } catch {
      // Allow an exported JSON array as well.
    }
  }
  if (!parsedLines.length && loom && Array.isArray(loom.messages)) {
    parsedLines.push(...loom.messages);
  }
  if (!parsedLines.length) throw new Error('聊天记录为空或格式无法识别');

  let metadata: Record<string, unknown> = {};
  const first = parsedLines[0];
  if (first?.chat_metadata && typeof first.chat_metadata === 'object') metadata = first.chat_metadata;
  if (loom?.chat_metadata && typeof loom.chat_metadata === 'object') metadata = loom.chat_metadata;

  const messages: ParsedChatLine[] = parsedLines
    .filter((m) => m && (typeof m.mes === 'string' || typeof m.content === 'string'))
    .map((m: any) => {
      const rawDate = m.send_date ?? m.create_date ?? m.createdAt;
      let sendDate = Date.now();
      if (typeof rawDate === 'number') sendDate = rawDate;
      else if (typeof rawDate === 'string') {
        const asNumber = Number(rawDate);
        if (Number.isFinite(asNumber) && asNumber > 0) sendDate = asNumber;
        else {
          const parsedDate = Date.parse(rawDate);
          if (Number.isFinite(parsedDate)) sendDate = parsedDate;
        }
      }
      return {
        isUser: m.is_user === true || m.role === 'user',
        content: asString(m.mes ?? m.content),
        sendDate,
        name: asString(m.name),
        original: m as Record<string, unknown>,
      };
    });

  return {
    title: asString(metadata.name) || fallbackTitle,
    messages,
    metadata,
    format: 'sillytavern',
  };
}

/** Build a SillyTavern-compatible v2 character card for export. */
export function buildSillyTavernCharacterJson(character: Character, worldbook?: Worldbook | null): unknown {
  return {
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name: character.name,
      description: character.background,
      personality: character.personality,
      scenario: character.scenario,
      first_mes: character.greeting,
      mes_example: character.examples,
      creator_notes: character.creatorNotes,
      system_prompt: character.systemPrompt,
      post_history_instructions: '',
      alternate_greetings: character.altGreetings,
      tags: character.tags,
      creator: 'Loom',
      character_version: '1.0',
      extensions: {
        loom: {
          age: character.age,
          identity: character.identity,
          appearance: character.appearance,
          speechStyle: character.speechStyle,
          currentGoal: character.currentGoal,
          secret: character.secret,
          taboos: character.taboos,
          relation: character.relation,
          defaultState: character.defaultState,
          sourceFormat: character.sourceFormat,
        },
      },
      character_book: worldbook
        ? {
            name: worldbook.name,
            description: worldbook.description,
            entries: worldbook.entries.map((entry, index) => ({
              keys: entry.keywords,
              secondary_keys: entry.secondaryKeywords,
              content: entry.content,
              enabled: entry.enabled,
              insertion_order: entry.order ?? index,
              case_sensitive: entry.caseSensitive,
              priority: entry.priority,
              constant: entry.constant,
              position: entry.position,
              name: entry.keywords[0] ?? `条目 ${index + 1}`,
            })),
          }
        : undefined,
    },
  };
}

/**
 * Draft variant for the workshop batch export: a distilled card has no id or
 * avatar yet, so fill the Character shape with neutral placeholders instead of
 * saving it to SQLite first.
 */
export function buildSillyTavernDraftJson(draft: CharacterDraft): unknown {
  const character = {
    ...draft,
    id: draft.id ?? 'distill-draft',
    avatarPath: draft.avatarPath ?? null,
    createdAt: 0,
    updatedAt: 0,
  } satisfies Character;
  return buildSillyTavernCharacterJson(character, null);
}

export function buildSillyTavernWorldbookJson(worldbook: Worldbook): unknown {
  const entries: Record<string, unknown> = {};
  worldbook.entries.forEach((entry, index) => {
    entries[String(index)] = {
      uid: index,
      key: entry.keywords,
      keysecondary: entry.secondaryKeywords,
      comment: entry.keywords[0] ?? `条目 ${index + 1}`,
      content: entry.content,
      constant: entry.constant,
      selective: entry.secondaryKeywords.length > 0,
      order: entry.order ?? index,
      position: entry.position,
      disable: !entry.enabled,
      addMemo: true,
      excludeRecursion: false,
      probability: 100,
      useProbability: true,
      depth: 4,
      group: '',
      priority: entry.priority,
    };
  });
  return {
    name: worldbook.name,
    description: worldbook.description,
    entries,
    extensions: { source: 'loom', exportedAt: Date.now() },
  };
}
