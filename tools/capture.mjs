import fs from 'node:fs';

const port = process.argv[2] ?? '9260';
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
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  }
});
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});

function send(method, params = {}) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}

await send('Runtime.enable');
await send('Page.enable');
const info = await evaluate(`(async () => {
  const bridge = window.loom;
  const bootstrap = await bridge.bootstrap();
  const tabs = [...document.querySelectorAll('.right-tabs button, .right-drawer button')];
  const stateTab = tabs.find((el) => el.textContent.includes('状态'));
  stateTab?.click();
  await new Promise((r) => setTimeout(r, 700));
  const messages = [...document.querySelectorAll('.message')];
  return {
    title: document.title,
    messages: messages.length,
    chatTitle: document.querySelector('.chat-title')?.textContent,
    model: document.querySelector('.model-pill')?.textContent,
    statePanel: Boolean(document.querySelector('.state-panel')),
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
    bodyText: document.body.innerText.slice(0, 400),
    chats: bootstrap.chats.length,
    characters: bootstrap.characters.length,
  };
})()`);
await new Promise((resolve) => setTimeout(resolve, 600));
const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
fs.writeFileSync('shot-live.png', Buffer.from(shot.data, 'base64'));
console.log(JSON.stringify(info, null, 2));
ws.close();
