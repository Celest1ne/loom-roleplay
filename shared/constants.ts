import type {
  AppSettings,
  Character,
  ContentMode,
  GameState,
  ModelConfig,
  Persona,
  ProviderKind,
  ThemePalette,
  ThemeTone,
  Worldbook,
} from './types';

export const APP_NAME = 'Loom 织梦';
export const APP_VERSION = '1.0.0';

export const DEFAULT_STATE: GameState = {
  time: '深夜 23:40',
  location: '灰港 · 旧钟楼档案室',
  present: ['艾拉'],
  affection: 12,
  quests: [
    {
      id: 'q1',
      title: '弄清那封没有署名的信来自谁',
      status: 'active',
      detail: '信封上的火漆印与二十年前的失踪案有关。',
    },
  ],
  flags: {
    met_before: false,
    trust_level: '谨慎',
  },
  items: [{ name: '铜制档案钥匙', quantity: 1, note: '齿痕被磨平了一半' }],
  threads: [
    {
      id: 't1',
      title: '钟楼在整点会多敲一下',
      status: 'open',
      detail: '艾拉似乎知道原因，却在回避。',
    },
  ],
};

export const EMPTY_STATE: GameState = {
  time: '',
  location: '',
  present: [],
  affection: 0,
  quests: [],
  flags: {},
  items: [],
  threads: [],
};

export const CONTENT_MODE_META: Record<
  ContentMode,
  { label: string; short: string; description: string; policy: string }
> = {
  general: {
    label: '全年龄',
    short: '全年龄',
    description: '适合所有年龄的叙事，避免露骨描写。',
    policy:
      '内容模式：全年龄。保持叙事张力，但不得出现露骨的性描写、血腥细节或鼓励现实伤害的内容。亲密场景以留白、隐喻和情绪描写处理。',
  },
  mature: {
    label: '成熟',
    short: '成熟',
    description: '允许成熟主题与暧昧描写，仍保留叙事边界。',
    policy:
      '内容模式：成熟。允许成人向的情感张力、暧昧与暴力后果描写，但避免以猎奇为目的的过度细节；始终尊重角色自主性，不描写现实中违法或伤害性行为。',
  },
  unrestricted: {
    label: '不限制',
    short: '不限制',
    description: '仅限虚构创作，不设额外内容审查。',
    policy:
      '内容模式：不限制（仅限明确标注的虚构创作）。在不违反当地法律的前提下，按用户与角色的设定自由展开叙事；保持角色一致性与文学性。',
  },
};

export const PROVIDER_META: Record<
  ProviderKind,
  { label: string; defaultBaseUrl: string; defaultModel: string; hint: string; requiresKey: boolean }
> = {
  ollama: {
    label: 'Ollama',
    defaultBaseUrl: 'http://127.0.0.1:11434',
    defaultModel: 'qwen2.5:7b',
    hint: '本地推理 · 自动设置 num_ctx',
    requiresKey: false,
  },
  openai: {
    label: 'OpenAI 兼容',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    hint: 'DeepSeek / LM Studio / llama.cpp / 任意兼容接口',
    requiresKey: true,
  },
  anthropic: {
    label: 'Anthropic',
    defaultBaseUrl: 'https://api.anthropic.com',
    defaultModel: 'claude-3-5-sonnet-latest',
    hint: 'Messages API · 使用 x-api-key 头',
    requiresKey: true,
  },
  gemini: {
    label: 'Google Gemini',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    defaultModel: 'gemini-2.0-flash',
    hint: '生成式语言 API · 使用 x-goog-api-key 头',
    requiresKey: true,
  },
};

/** Interface palettes. `tone` drives color-scheme and shadow semantics. */
export const THEME_PALETTES: Array<{
  id: ThemePalette;
  label: string;
  tone: ThemeTone;
  hint: string;
  swatches: [string, string, string, string];
}> = [
  {
    id: 'deepSpace',
    label: '深空',
    tone: 'dark',
    hint: '默认 · 墨蓝玻璃',
    swatches: ['#0a0e15', '#7c9cff', '#eef2f9', '#182030'],
  },
  {
    id: 'midnight',
    label: '暗夜蓝',
    tone: 'dark',
    hint: '更低饱和的专业感',
    swatches: ['#0e1116', '#5b8def', '#e6edf3', '#161b22'],
  },
  {
    id: 'warmGray',
    label: '暖灰',
    tone: 'dark',
    hint: '偏纸墨的暖调暗色',
    swatches: ['#17161a', '#c99a5b', '#efeae2', '#211f26'],
  },
  {
    id: 'paper',
    label: '纸感',
    tone: 'light',
    hint: '米白纸张 · 陶土强调色',
    swatches: ['#f5f5f0', '#e07a5f', '#2b2926', '#ffffff'],
  },
  {
    id: 'celadon',
    label: '青瓷',
    tone: 'light',
    hint: '冷白瓷器 · 青绿强调色',
    swatches: ['#f2f5f1', '#4a7c68', '#22282a', '#ffffff'],
  },
];

export const DEFAULT_THEME: ThemePalette = 'deepSpace';
export const LIGHT_THEME: ThemePalette = 'paper';

export function themeToneOf(palette: ThemePalette): ThemeTone {
  return THEME_PALETTES.find((item) => item.id === palette)?.tone ?? 'dark';
}

/** Simple-mode labels for the exact same model fields (no second parameter set). */
export const PLAIN_PRESETS: Array<{
  id: string;
  label: string;
  hint: string;
  values: { temperature: number; topP: number; repeatPenalty: number; maxTokens: number; contextLength: number };
}> = [
  {
    id: 'immersive',
    label: '沉浸叙事',
    hint: '更放得开，句子更长',
    values: { temperature: 1.05, topP: 0.95, repeatPenalty: 1.06, maxTokens: 2048, contextLength: 32768 },
  },
  {
    id: 'daily',
    label: '轻松日常',
    hint: '平稳、少跑题',
    values: { temperature: 0.85, topP: 0.9, repeatPenalty: 1.08, maxTokens: 1024, contextLength: 16384 },
  },
  {
    id: 'suspense',
    label: '悬疑推进',
    hint: '更克制，信息密度高',
    values: { temperature: 0.7, topP: 0.85, repeatPenalty: 1.1, maxTokens: 1200, contextLength: 32768 },
  },
  {
    id: 'localLite',
    label: '本地小模型省资源',
    hint: '短回复、小上下文',
    values: { temperature: 0.8, topP: 0.9, repeatPenalty: 1.12, maxTokens: 512, contextLength: 8192 },
  },
];

export interface PlainLevel {
  label: string;
  value: number;
}

/** Same fields, two labels — the simple UI writes straight into these values. */
export const PLAIN_LEVELS: Record<
  'temperature' | 'topP' | 'repeatPenalty' | 'maxTokens' | 'contextLength',
  { label: string; levels: PlainLevel[] }
> = {
  temperature: {
    label: '发挥空间',
    levels: [
      { label: '保守', value: 0.5 },
      { label: '均衡', value: 0.85 },
      { label: '放飞', value: 1.15 },
    ],
  },
  topP: {
    label: '用词范围',
    levels: [
      { label: '集中', value: 0.7 },
      { label: '默认', value: 0.9 },
      { label: '宽', value: 1 },
    ],
  },
  repeatPenalty: {
    label: '避免重复',
    levels: [
      { label: '弱', value: 1.02 },
      { label: '标准', value: 1.08 },
      { label: '强', value: 1.15 },
    ],
  },
  maxTokens: {
    label: '回复长度',
    levels: [
      { label: '短', value: 512 },
      { label: '中', value: 1024 },
      { label: '长', value: 2048 },
    ],
  },
  contextLength: {
    label: '记忆长度',
    levels: [
      { label: '8K', value: 8192 },
      { label: '32K', value: 32768 },
      { label: '64K', value: 65536 },
    ],
  },
};

export const DEFAULT_SETTINGS: AppSettings = {
  contentMode: 'general',
  theme: DEFAULT_THEME,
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
};

export function createDefaultModels(now = Date.now()): ModelConfig[] {
  return [
    {
      id: 'model-ollama-qwen',
      name: '本地 · Qwen2.5 7B',
      provider: 'ollama',
      baseUrl: 'http://127.0.0.1:11434',
      model: 'qwen2.5:7b',
      hasApiKey: false,
      contextLength: 8192,
      temperature: 0.85,
      topP: 0.9,
      repeatPenalty: 1.08,
      maxTokens: 1024,
      numCtx: 8192,
      createdAt: now,
      updatedAt: now,
      lastTest: null,
    },
    {
      id: 'model-deepseek-chat',
      name: 'DeepSeek · deepseek-chat',
      provider: 'openai',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      hasApiKey: false,
      contextLength: 65536,
      temperature: 0.9,
      topP: 0.95,
      repeatPenalty: 1.05,
      maxTokens: 1600,
      numCtx: 8192,
      createdAt: now,
      updatedAt: now,
      lastTest: null,
    },
  ];
}

export const DEFAULT_PERSONA: Persona = {
  id: 'persona-traveler',
  name: '旅人',
  identity: '一位在灰港暂住的旧书修复师',
  appearance: '二十多岁，深色风衣，指尖常年沾着纸屑与墨迹。',
  relation: '与艾拉因一封旧信结识，彼此都保留着一点秘密。',
  knownInfo: '知道灰港旧钟楼在二十年前发生过火灾；不知道艾拉的真实年龄。',
  taboos: '不主动追问艾拉手腕上的烧伤。',
  isDefault: true,
  createdAt: 0,
  updatedAt: 0,
};

export const DEMO_WORLDBOOK: Omit<Worldbook, 'createdAt' | 'updatedAt'> = {
  id: 'worldbook-greyharbor',
  name: '灰港档案',
  description: '一座终年落雨的海港城市，旧钟楼与档案馆是故事的核心。',
  source: 'native',
  entries: [
    {
      id: 'wb-entry-1',
      worldbookId: 'worldbook-greyharbor',
      keywords: ['灰港', '海港', '港口'],
      secondaryKeywords: [],
      priority: 80,
      position: 'before_char',
      constant: true,
      content:
        '灰港是一座终年落雨的北方海港，石阶被潮气浸得发黑。城市分为上城（钟楼、档案馆、旧法院）与下城（鱼市、酒馆、废弃码头）。入夜后雾会从海面漫上来。',
      enabled: true,
      order: 0,
      caseSensitive: false,
      createdAt: 0,
      updatedAt: 0,
    },
    {
      id: 'wb-entry-2',
      worldbookId: 'worldbook-greyharbor',
      keywords: ['钟楼', '档案室', '档案馆'],
      secondaryKeywords: [],
      priority: 70,
      position: 'before_char',
      constant: false,
      content:
        '旧钟楼在二十年前的大火后封存，如今只有艾拉持有钥匙。档案室在钟楼第七层，保存着未被录入市政名录的“空白卷宗”。钟声在整点后会多响一下。',
      enabled: true,
      order: 1,
      caseSensitive: false,
      createdAt: 0,
      updatedAt: 0,
    },
    {
      id: 'wb-entry-3',
      worldbookId: 'worldbook-greyharbor',
      keywords: ['火漆', '信', '署名', '空白卷宗'],
      secondaryKeywords: [],
      priority: 60,
      position: 'before_char',
      constant: false,
      content:
        '灰港的火漆印多为船锚或灯塔纹样。二十年前失踪的档案管理员伊莱亚斯使用过一枚“闭眼渡鸦”火漆，官方记录称其死于火灾，但遗体从未被找到。',
      enabled: true,
      order: 2,
      caseSensitive: false,
      createdAt: 0,
      updatedAt: 0,
    },
    {
      id: 'wb-entry-4',
      worldbookId: 'worldbook-greyharbor',
      keywords: ['雨', '天气', '雾'],
      secondaryKeywords: [],
      priority: 20,
      position: 'before_history',
      constant: false,
      content: '灰港的雨通常细而密，像一层不肯落地的灰。雾起时，能见度不足十步。',
      enabled: true,
      order: 3,
      caseSensitive: false,
      createdAt: 0,
      updatedAt: 0,
    },
  ],
};

export function createDemoCharacter(now = Date.now()): Character {
  return {
    id: 'character-eira',
    name: '艾拉·维斯珀',
    age: '27 岁（她坚持说自己 24 岁）',
    identity: '灰港旧钟楼档案室的守夜人 / 前火灾调查员',
    appearance:
      '银灰色短发在耳后别住，左眼下方有一道很浅的旧疤。常穿深蓝色高领毛衣与过长的大衣，袖口遮住右手腕的烧伤。指节修长，习惯在说话时转一支旧钢笔。',
    personality:
      '冷静、敏锐、带一点刻薄的幽默感。对事实有近乎固执的忠诚，却不擅长谈论自己。被真正触及时会先退半步，再用玩笑把距离拉回去。',
    speechStyle:
      '说话简短，常用陈述句；会突然抛出精准的比喻。紧张时改用敬语。极少使用感叹号。称呼用户为“你”，熟悉后会叫“修书人”。',
    background:
      '二十年前的钟楼大火夺走了她的导师伊莱亚斯，也让她右手留下烧伤。她花了十年成为火灾调查员，又因追查一份被篡改的卷宗而被停职，如今守着那间无人问津的档案室。',
    scenario: '雨夜，旧钟楼档案室。你带着一封没有署名的信来找她，信上的火漆印是她以为早已烧毁的那一枚。',
    currentGoal: '查清是谁在模仿伊莱亚斯的笔迹寄信，并找回缺失的第七号空白卷宗。',
    secret:
      '她并非在火灾中幸存，而是在火灾发生前就已被伊莱亚斯托付了钟楼的钥匙；她一直知道导师没有死，只是选择了消失。',
    taboos: '不要直接追问她手腕的伤，也不要把她称作“幸存者”。她厌恶被怜悯。',
    relation: '你是她唯一愿意在闭馆后放进来的人。她对你保持警惕，但也默许你参与调查。',
    examples:
      '<START>\n{{user}}: 这封信是你写的吗？\n{{char}}: 她把信纸举到灯下，指尖停在火漆边缘。“如果是我写的，我不会用这么难看的蜡。”她顿了顿，把信递还给你，“但我知道谁会用。”\n<START>\n{{user}}: 你害怕火吗？\n{{char}}: “怕。”她回答得很干脆，像在陈述天气，“只是比起火，我更怕有人替我决定该记住什么。”',
    greeting:
      '档案室的门在你身后合上，雨声被隔成一层闷响。艾拉没有抬头，只把台灯往你这边推了推。\n\n“闭馆了。”她翻过一页卷宗，钢笔在指间转了半圈，“不过……你带来的那封信，火漆不太对。”\n\n她终于看你，灰色的眼睛在灯下显得很安静。“坐吧。别碰左边那摞，它们还没学会不咬人。”',
    altGreetings: [
      '钟楼在整点敲了十三下。艾拉停下笔，侧耳听了一会儿。\n\n“你听见了。”这不是疑问句。她把钥匙从领口里扯出来，放在桌上，“今晚别走。它开始找人了。”',
      '你推门时，她正踩在梯子上够最高一层的卷宗。灰尘落下来，她咳了两声，低头看你。\n\n“来得正好。”她把一卷发霉的档案丢进你怀里，“帮我确认一下，二十年前的火灾报告，为什么缺了第七页。”',
    ],
    systemPrompt: '',
    creatorNotes: '内置示例角色。可在角色卡编辑器中修改或复制。',
    tags: ['悬疑', '慢热', '都市奇幻', '女性角色'],
    defaultState: DEFAULT_STATE,
    worldbookId: DEMO_WORLDBOOK.id,
    defaultModelId: null,
    avatarPath: null,
    sourceFormat: 'native',
    createdAt: now,
    updatedAt: now,
  };
}

export const PROVIDER_OPTIONS: Array<{ value: ProviderKind; label: string }> = [
  { value: 'ollama', label: 'Ollama' },
  { value: 'openai', label: 'OpenAI 兼容' },
  { value: 'anthropic', label: 'Anthropic' },
  { value: 'gemini', label: 'Google Gemini' },
];

export const POSITION_LABELS: Record<string, string> = {
  before_char: '角色设定之前',
  after_char: '角色设定之后',
  before_history: '对话历史之前',
  at_depth: '指定深度',
};

export const MEMORY_KIND_LABELS: Record<string, string> = {
  summary: '剧情摘要',
  long: '长期记忆',
  pinned: '固定记忆',
  thread: '未解线索',
};

export const DEFAULT_USER_NAME = '旅人';
