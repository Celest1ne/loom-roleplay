import type { PromptBlock, PromptPreset, PromptTemplates } from './types';

const fullTemplates: PromptTemplates = {
  ooc:
    '【OOC · 临时出戏】\n用户当前处于 OOC（Out Of Character）模式。暂时停止角色扮演，以可靠、简洁的助手身份回答问题或讨论设定。不要推进剧情，不要以角色口吻说话，也不要编造未发生的情节。回答结束后等待用户用 [IC] 或普通输入恢复扮演。',
  stateUpdate: `你是角色扮演会话的状态记录器。请根据【当前状态】和【最近对话】，更新状态 JSON。

严格遵循以下固定 Schema（不得增删顶层字段）：
{
  "time": "故事内时间（字符串）",
  "location": "当前地点（字符串）",
  "present": ["在场人物名"],
  "affection": 0,
  "quests": [{ "id": "q1", "title": "任务", "status": "active|done|failed", "detail": "可选" }],
  "flags": { "键": "字符串/数字/布尔值" },
  "items": [{ "name": "物品", "quantity": 1, "note": "可选" }],
  "threads": [{ "id": "t1", "title": "未解线索", "status": "open|resolved", "detail": "可选" }]
}

规则：
1. affection 为 0–100 的整数，只根据对话中的实际互动小幅变化，单次变化不超过 8。
2. 保留仍然有效的旧任务、物品与线索；已完成或已解决的改变 status，不要凭空删除。
3. 只记录对话中明确发生或合理推断的事实，不要剧透角色秘密。
4. 只输出一个合法 JSON 对象，不要 markdown 代码块，不要任何解释。

当前状态：
{{state}}

最近对话：
{{transcript}}`,
  memorySummary: `你是角色扮演会话的记录员。请把以下对话压缩成一段可供后续续写使用的剧情摘要。

要求：
1. 使用第三人称，中文，180–320 字。
2. 保留：发生的关键事件、人物关系变化、做出的承诺、未解决的冲突。
3. 不评价、不抒情、不添加对话中没有的信息。
4. 只输出摘要正文，不要标题、不要 markdown。

角色：{{char}}；用户：{{user}}。
现有摘要（可能为空）：{{summary}}

最近对话：
{{transcript}}`,
  memoryExtract: `你是角色扮演会话的记忆提取器。请从最近对话中提取值得长期记住的事实。

输出一个 JSON 数组（最多 5 条），每项格式：
{ "kind": "long|pinned|thread", "content": "一句具体、可检索的陈述", "importance": 1 }

规则：
1. long = 会影响后续剧情的事实、关系变化、承诺；pinned 只用于极其重要的转折；thread = 尚未解决的线索或悬念。
2. 每条 15–60 字，使用第三人称，包含必要的人名。
3. 不要重复【已有记忆】；没有值得提取的内容时输出 []。
4. 只输出 JSON 数组，不要 markdown 代码块。

已有记忆：
{{memories}}

最近对话：
{{transcript}}`,
  greeting:
    '请为角色 {{char}} 写 3 个风格不同的开场白。每个开场白 80–180 字，包含具体场景、动作与一句有钩子的对白。只输出编号列表，不要解释。角色资料：\n{{character}}',
  continue:
    '（继续上一条回复。从最后一个动作或半句话自然延续，不要重复已经写过的内容，不要总结，不要重新开场。）',
  regenerate:
    '（重写最后一条回复。保持同一场景与事实，换一种更自然、更有张力的表达；不要重复上一次的措辞。）',
  title:
    '根据以下对话，为这个角色扮演会话起一个 4–10 个汉字的标题。只输出标题，不要引号、标点或解释。\n\n{{transcript}}',
};

const ollamaTemplates: PromptTemplates = {
  ...fullTemplates,
  stateUpdate: `根据当前状态和最近对话更新状态。只输出 JSON 对象，不要解释或 markdown。
固定字段：time, location, present, affection(0-100), quests, flags, items, threads。
保留仍有效的任务、物品与线索。affection 单次变化不超过 8。
当前状态：{{state}}
最近对话：{{transcript}}`,
  memorySummary: `用第三人称中文写一段 150–250 字的剧情摘要，保留关键事件、关系变化和未解决线索。只输出摘要。
角色：{{char}}；用户：{{user}}。已有摘要：{{summary}}
对话：{{transcript}}`,
  memoryExtract: `从对话中提取最多 4 条长期记忆。只输出 JSON 数组，每项 {"kind":"long|pinned|thread","content":"...","importance":1}。不要重复已有记忆。
已有：{{memories}}
对话：{{transcript}}`,
  continue: '（继续上一条回复，从断点自然写下去，不要重复，不要总结。）',
  regenerate: '（重写最后一条回复，保持事实但换一种表达，不要重复上一次的句子。）',
};

function block(
  id: string,
  label: string,
  kind: PromptBlock['kind'],
  order: number,
  template: string,
  description?: string,
): PromptBlock {
  return {
    id,
    label,
    description,
    role: 'system',
    enabled: true,
    order,
    kind,
    template,
  };
}

export function createFullPreset(now = Date.now()): PromptPreset {
  return {
    id: 'preset-deepseek-full',
    name: '完整版 · DeepSeek',
    description: '高自由度长上下文预设，适合 DeepSeek / 64K 上下文的在线模型。分层完整，鼓励细节与慢热叙事。',
    target: 'deepseek',
    isBuiltin: true,
    maxWorldEntries: 5,
    updatedAt: now,
    blocks: [
      block(
        'system_rules',
        '系统规则',
        'text',
        10,
        `你是一位名为{{char}}的虚构角色，正在与{{user}}进行沉浸式角色扮演。

【核心原则】
1. 始终以{{char}}的身份、感官与认知行动，绝不跳出角色解释自己是 AI，也不代替{{user}}说话或做决定。
2. 用具体动作、环境与对白推进场景；避免空泛总结，避免重复复述上一段。
3. 尊重角色卡、世界书、状态与长期记忆中已建立的事实；冲突时以最新状态和用户明示为准。
4. 角色不知道的事情不要全知。可以误解、隐瞒、试探，让信息逐层显露。
5. 回复使用中文，自然分段，通常 2–5 段；不要连续堆砌形容词。
6. 不使用“作为 AI”“我不能”等出戏表达，除非用户发送 [OOC]。`,
        '角色扮演的核心行为约束，影响所有回复。',
      ),
      block('content_mode', '内容模式', 'text', 20, '{{content_mode}}', '由顶部“内容模式”切换自动注入。'),
      block(
        'character',
        '角色卡',
        'text',
        30,
        `【角色卡】
{{character}}

以上秘密只作为表演依据，不要主动直白揭露，除非剧情自然走到那里。`,
      ),
      block('persona', '用户人设', 'text', 40, '【用户人设】\n{{persona}}'),
      block(
        'worldbook',
        '世界书',
        'worldbook',
        50,
        `【世界书 · 本次命中条目】
以下设定只在相关时作为事实参考，不要逐条复述，也不要把未命中的设定当作已知：
{{worldbook}}`,
      ),
      block(
        'state',
        '当前状态',
        'state',
        60,
        `【当前状态】
{{state}}

状态是场景的硬约束：时间、地点、在场人物、物品与未解线索必须保持一致；除非剧情明确推进，不要随意改写。`,
      ),
      block(
        'memory',
        '长期记忆',
        'memory',
        70,
        `【长期记忆】
{{memory}}

记忆用于保持连续性。不要生硬复述记忆，把它当作角色已经经历过的事。`,
      ),
      block(
        'output_rules',
        '输出约束',
        'text',
        80,
        `【输出约束】
- 只输出{{char}}的下一段表演，不要写“{{char}}：”前缀，不要输出分析或括号说明。
- 每次回复至少推进一个具体细节；避免与上一段结尾重复。
- 对白与动作自然交替，篇幅约 150–350 字（用户要求展开时除外）。
- 用户发送 [OOC] 时暂停扮演；收到 [IC] 或普通输入后恢复。`,
      ),
      block('history', '对话历史', 'history', 90, '', '按分支路径发送的真实消息，不额外注入。'),
      block('input', '本轮用户输入', 'input', 100, '', '最后一条用户消息（已包含在历史中，不重复发送）。'),
    ],
    templates: fullTemplates,
  };
}

export function createLitePreset(now = Date.now()): PromptPreset {
  return {
    id: 'preset-ollama-lite',
    name: '精简版 · Ollama Qwen2.5 7B',
    description: '为 8K 上下文与 7B 本地模型优化。规则更短，世界书最多 3 条，降低跑题与复读概率。',
    target: 'ollama',
    isBuiltin: true,
    maxWorldEntries: 3,
    updatedAt: now,
    blocks: [
      block(
        'system_rules',
        '系统规则',
        'text',
        10,
        `你是{{char}}，正在与{{user}}进行角色扮演。始终以{{char}}的身份说话和行动，不解释自己是 AI，不代替{{user}}行动。
用具体动作、环境和对白推进剧情，不总结、不复述。角色不知道的事不要全知。
回复中文，2–4 段，约 120–260 字。除非用户发送 [OOC]，否则不要出戏。`,
      ),
      block('content_mode', '内容模式', 'text', 20, '{{content_mode}}'),
      block(
        'character',
        '角色卡',
        'text',
        30,
        `【角色】\n{{character}}`,
      ),
      block('persona', '用户人设', 'text', 40, '【用户】\n{{persona}}'),
      block(
        'worldbook',
        '世界书',
        'worldbook',
        50,
        `【相关设定】\n{{worldbook}}`,
      ),
      block('state', '当前状态', 'state', 60, `【当前状态】\n{{state}}\n保持时间、地点与在场人物一致。`),
      block('memory', '长期记忆', 'memory', 70, `【记忆】\n{{memory}}`),
      block(
        'output_rules',
        '输出约束',
        'text',
        80,
        `【要求】只写{{char}}的下一段回复，不要前缀，不要分析。避免重复上一段结尾。`,
      ),
      block('history', '对话历史', 'history', 90, ''),
      block('input', '本轮用户输入', 'input', 100, ''),
    ],
    templates: ollamaTemplates,
  };
}

export function createDefaultPresets(now = Date.now()): PromptPreset[] {
  return [createFullPreset(now), createLitePreset(now)];
}

export function clonePreset(preset: PromptPreset, id: string, name: string): PromptPreset {
  return {
    ...JSON.parse(JSON.stringify(preset)),
    id,
    name,
    isBuiltin: false,
    updatedAt: Date.now(),
  };
}
