// 真机截图：连上正在运行的 Loom（CDP），造一批演示数据，然后逐页截图。
// 用法：先跑 npm run build && electron . --remote-debugging-port=9261 --user-data-dir=...
//      再跑 node tools/shots.mjs 9261
import fs from 'node:fs';
import path from 'node:path';

const port = process.argv[2] ?? '9261';
const outDir = path.resolve('docs/shots');
fs.mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const target = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = target.find((item) => item.type === 'page');
if (!page) throw new Error('no page target');
const ws = new WebSocket(page.webSocketDebuggerUrl);
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(msg.error.message));
    else resolve(msg.result);
  }
});
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});

const send = (method, params = {}) => {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
};

const evaluate = async (expression) => {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description ?? JSON.stringify(result.exceptionDetails));
  }
  return result.result.value;
};

const clickText = (text, selector = 'button') =>
  evaluate(`(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find((node) => (node.textContent ?? '').includes(${JSON.stringify(text)}));
    if (!el) return false;
    el.click();
    return true;
  })()`);

const clickLabel = (label, selector = 'button') =>
  evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)} + '[aria-label=' + ${JSON.stringify(JSON.stringify(label))} + ']');
    const node = el ?? [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find((item) => item.getAttribute('aria-label') === ${JSON.stringify(label)});
    if (!node) return false;
    node.click();
    return true;
  })()`);

const exists = (selector) => evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`);

async function shot(name) {
  await sleep(420);
  const result = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const file = path.join(outDir, name);
  fs.writeFileSync(file, Buffer.from(result.data, 'base64'));
  const kb = Math.round(fs.statSync(file).size / 1024);
  console.log(`✓ ${name} (${kb} KB)`);
}

async function waitGone(selector, timeout = 8000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (!(await exists(selector))) return true;
    await sleep(250);
  }
  return false;
}

async function waitFor(expression, timeout = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await evaluate(expression)) return true;
    await sleep(300);
  }
  return false;
}

await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width: 1400,
  height: 900,
  deviceScaleFactor: 2,
  mobile: false,
});

// --- 1. 新手引导 -----------------------------------------------------------
if (await exists('.onboarding-layer')) {
  await shot('01-onboarding.png');
  await clickText('简洁');
  await sleep(300);
  for (let i = 0; i < 6; i += 1) {
    if (!(await exists('.onboarding-layer'))) break;
    await clickText('下一步');
    await sleep(450);
  }
  await waitGone('.onboarding-layer');
}

// --- 2. 种数据 -------------------------------------------------------------
const sample = path.join(process.env.TEMP ?? '.', 'loom-shots', 'sample.txt');
fs.mkdirSync(path.dirname(sample), { recursive: true });
const paragraph = `雨停之后，雏见泽的石阶上还浮着一层水光。前原圭一踩着台阶往上走，鞋底发出细碎的声响。
「你走那么快做什么。」龙宫礼奈提着伞跟在后头，声音轻得像怕惊动什么，「祠堂那边，今天不该去。」
他还是往前走。拐过鸟居的时候，园崎魅音正靠在柱子边，球棒横在膝上，笑得很大声：「部长都到了，你们才来？」
北条沙都子从树后闪出来，手里攥着一卷绳子：「别动！再走一步你就完蛋了——啊，是你们啊。」
四个人在祠堂前站成一圈，谁都没先开口。风从山谷里上来，把灯笼吹得晃了一下。
`;
fs.writeFileSync(sample, paragraph.repeat(46), 'utf8');

const seeded = await evaluate(`(async () => {
  const b = window.loom;
  const existing = await b.bootstrap();
  if (existing.characters.length) return { reused: true };

  const model = await b.models.create({
    name: 'Mock 8B · 本地',
    provider: 'openai',
    baseUrl: 'http://127.0.0.1:8899/v1',
    model: 'mock-8b',
    apiKey: 'sk-local',
    contextLength: 8192,
    temperature: 0.8,
    topP: 0.9,
    repeatPenalty: 1.1,
    maxTokens: 1024,
    numCtx: 8192,
  });
  await b.models.setActive(model.id);

  const book = await b.worldbooks.create({ name: '雏见泽 · 村落设定', description: '村子、规矩、祠堂与旧事。' });
  await b.worldbooks.upsertEntry(book.id, {
    keywords: ['雏见泽', '村子'],
    secondaryKeywords: [],
    content: '山间村落，只有一条巴士线路通往外镇。每年夏天举行「绵流祭」，天黑后祠堂一带不许靠近。',
    priority: 10,
    position: 'before_char',
    constant: false,
    caseSensitive: false,
    enabled: true,
    order: 0,
  });
  await b.worldbooks.upsertEntry(book.id, {
    keywords: ['绵流祭', '祭典'],
    secondaryKeywords: ['祠堂'],
    content: '以「绵流し」为名的夏祭，传说曾有御社神作祟；祭典之后，村里总有人搬走。',
    priority: 10,
    position: 'before_char',
    constant: false,
    caseSensitive: false,
    enabled: true,
    order: 1,
  });
  await b.worldbooks.upsertEntry(book.id, {
    keywords: ['园崎家', '规矩'],
    secondaryKeywords: [],
    content: '村里最有话语权的家族，代代守着不成文的规矩：祭典上不许提旧事，也不许追问谁没有回来。',
    priority: 8,
    position: 'after_char',
    constant: false,
    caseSensitive: false,
    enabled: true,
    order: 2,
  });

  const make = (over) => ({
    age: '',
    identity: '',
    appearance: '',
    personality: '',
    speechStyle: '',
    background: '',
    scenario: '',
    currentGoal: '',
    secret: '',
    taboos: '',
    relation: '初识',
    examples: '',
    greeting: '（她抬眼看过来。）',
    altGreetings: [],
    systemPrompt: '',
    creatorNotes: '',
    tags: [],
    defaultState: null,
    worldbookId: book.id,
    defaultModelId: null,
    sourceFormat: 'native',
    ...over,
  });

  const k = await b.characters.create(make({
    name: '前原圭一',
    age: '十六岁',
    identity: '初中转学生',
    appearance: '校服袖口卷到手肘，书包上挂着一串旧钥匙扣。',
    personality: '用玩笑挡住紧张，真遇到事最冷静；怕的不是鬼，是有人因为自己受伤。',
    speechStyle: '句子短，爱用反问和自嘲。',
    background: '从城里搬来，父亲工作调动频繁。',
    scenario: '社团活动结束后的傍晚，祠堂前的石阶上。',
    currentGoal: '查清村里接连发生的怪事。',
    secret: '夜里会复盘当天的对话。',
    taboos: '不提「搬走」。',
    greeting: '（他蹲在石阶上，把手电筒在掌心敲了两下。）\\n\\n「走吧。别掉队。」',
    tags: ['少年', '悬疑'],
  }));
  await b.characters.create(make({
    name: '龙宫礼奈',
    age: '十六岁',
    identity: '同班同学',
    personality: '体贴到近乎周到，一旦察觉隐瞒就会安静下来。',
    speechStyle: '语速慢，句尾常带「呢」。',
    greeting: '（她把便当盒往你桌上推了推。）\\n\\n「多带了一份哦。」',
    tags: ['少女', '温柔'],
  }));
  await b.characters.create(make({
    name: '园崎魅音',
    age: '十七岁',
    identity: '社团部长',
    personality: '把热闹当责任，真正生气时会先笑，然后一句话都不说。',
    speechStyle: '音量大，爱给人起绰号。',
    greeting: '（她一脚踹开门，球棒往肩上一扛。）\\n\\n「作战会议——开始！」',
    tags: ['部长', '热闹'],
  }));

  const chat = await b.chats.create({ characterId: k.id, title: '雨后的祠堂' });
  await b.chats.send({ chatId: chat.id, content: '刚才那个声音，你也听见了吧？', ooc: false });
  await b.chats.send({ chatId: chat.id, content: '我总觉得，祠堂里还有人。', ooc: false });
  return { reused: false, chatId: chat.id };
})()`);
console.log('seed:', JSON.stringify(seeded));

await evaluate('location.reload()');
await sleep(2600);
await waitFor('Boolean(document.querySelector(".app"))', 15000);
await sleep(1200);

// --- 3. 主聊天 -------------------------------------------------------------
await shot('02-chat.png');

// --- 4. 世界书面板 ---------------------------------------------------------
await clickLabel('世界');
if (!(await waitFor('Boolean(document.querySelector(".world-pane, .worldbook-list"))', 4000))) {
  await waitFor('document.body.innerText.includes("雏见泽")', 6000);
}
await shot('03-worldbook.png');

// --- 5. 状态面板 -----------------------------------------------------------
await clickLabel('状态');
await sleep(700);
await shot('04-state.png');

// --- 6. 角色编辑器 ---------------------------------------------------------
await clickLabel('角色');
await sleep(600);
await clickText('前原圭一', '.character-card, .character-item, .char-item, button, div');
await sleep(900);
const editorOpen = await exists('.character-editor, .editor-modal');
if (editorOpen) {
  await shot('05-character-editor.png');
  await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((n) => (n.textContent ?? '').includes('取消') || (n.textContent ?? '').includes('关闭')); b?.click(); })()`);
  await sleep(500);
}

// --- 7. 设置 ---------------------------------------------------------------
await clickLabel('设置');
await sleep(900);
if (await exists('.settings-modal, .settings-content')) {
  await shot('06-settings-models.png');
  await clickText('提示词', '.settings-tab, button');
  await sleep(700);
  await shot('07-settings-prompts.png');
  await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((n) => n.getAttribute('aria-label') === '关闭设置' || (n.textContent ?? '').trim() === '关闭'); b?.click(); })()`);
  await sleep(500);
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  await sleep(500);
}

// --- 8. 工坊 ---------------------------------------------------------------
await clickText('工坊', '.topbar-workshop, button');
await sleep(1000);
await shot('08-workshop.png');

await clickText('蒸馏', 'button');
await sleep(800);
await shot('09-distill-config.png');

await evaluate(`(async () => {
  await window.loom.characters.startDistill({
    sourcePath: ${JSON.stringify(sample)},
    translate: false,
    distillModelId: null,
    glossary: '',
  });
})()`);

await waitFor('Boolean(document.querySelector(".dw-pipe"))', 12000);
await sleep(2200);
await shot('10-distill-running.png');

await waitFor('document.body.innerText.includes("已完成")', 90000);
await sleep(1400);
await shot('11-distill-result.png');

ws.close();
console.log('done');
