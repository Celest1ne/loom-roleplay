import http from 'node:http';
import assert from 'node:assert/strict';
import {
  OllamaAdapter,
  OpenAIAdapter,
  ollamaChatUrl,
  openAiChatUrl,
  streamCompletion,
} from '../dist-electron/electron/model-adapter.js';

const base = {
  id: 'm1',
  name: 'test',
  provider: 'ollama',
  baseUrl: 'http://127.0.0.1:11434',
  model: 'qwen2.5:7b',
  hasApiKey: false,
  contextLength: 8192,
  temperature: 0.8,
  topP: 0.9,
  repeatPenalty: 1.05,
  maxTokens: 512,
  numCtx: 8192,
  createdAt: 0,
  updatedAt: 0,
};

// 1) URL normalisation: /v1 must never survive in front of /api/chat.
assert.equal(ollamaChatUrl('http://localhost:11434/v1'), 'http://localhost:11434/api/chat');
assert.equal(ollamaChatUrl('http://localhost:11434/api/chat/'), 'http://localhost:11434/api/chat');
assert.equal(ollamaChatUrl('http://localhost:11434'), 'http://localhost:11434/api/chat');
assert.equal(openAiChatUrl('https://api.deepseek.com'), 'https://api.deepseek.com/v1/chat/completions');

// 2) Ollama body: params nested under options, never top-level.
const ollama = new OllamaAdapter();
const ollamaBody = ollama.buildBody(base, {
  messages: [{ role: 'user', content: 'hi' }],
  options: { temperature: 0.8, topP: 0.9, repeatPenalty: 1.05, maxTokens: 512, numCtx: 8192 },
});
assert.deepEqual(ollamaBody.options, {
  temperature: 0.8,
  top_p: 0.9,
  repeat_penalty: 1.05,
  num_predict: 512,
  num_ctx: 8192,
});
assert.equal(ollamaBody.temperature, undefined);
assert.equal(ollamaBody.stream, true);

const openai = new OpenAIAdapter();
const openaiBody = openai.buildBody({ ...base, provider: 'openai' }, {
  messages: [{ role: 'user', content: 'hi' }],
  options: { temperature: 0.8, topP: 0.9, repeatPenalty: 1.05, maxTokens: 512, numCtx: 8192 },
});
assert.equal(openaiBody.options, undefined);
assert.equal(openaiBody.temperature, 0.8);

// 3) NDJSON streaming.
let mode = 'ok';
const server = http.createServer((req, res) => {
  assert.equal(req.url, '/api/chat');
  if (mode === 'not-found') {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'model "nope" not found, try pulling it first' }));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
  res.write('{"model":"qwen2.5:7b","message":{"role":"assistant","content":"你"},"done":false}\n');
  res.write('\n');
  res.write('{"message":{"role":"assistant","content":"好"},"done":false}\r\n');
  res.end('{"done":true,"prompt_eval_count":12,"eval_count":5}\n');
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const config = { ...base, baseUrl: `http://127.0.0.1:${port}` };
const deltas = [];
const controller = new AbortController();
const result = await streamCompletion(
  config,
  '',
  {
    messages: [{ role: 'user', content: 'hi' }],
    options: { temperature: 0.8, topP: 0.9, repeatPenalty: 1.05, maxTokens: 512, numCtx: 8192 },
  },
  (delta) => deltas.push(delta),
  controller.signal,
);
assert.deepEqual(deltas, ['你', '好']);
assert.equal(result.content, '你好');
assert.equal(result.promptTokens, 12);
assert.equal(result.completionTokens, 5);

// 4) Model-not-found error must name the model.
mode = 'not-found';
await assert.rejects(
  () =>
    streamCompletion(
      { ...config, model: 'nope' },
      '',
      { messages: [{ role: 'user', content: 'hi' }], options: { temperature: 0.8, topP: 0.9, repeatPenalty: 1, maxTokens: 1, numCtx: 1 } },
      () => {},
      new AbortController().signal,
    ),
  (error) => {
    assert.match(error.message, /未找到模型 “nope”/);
    assert.equal(error.code, 'model-not-found');
    return true;
  },
);

server.close();
console.log('adapter assertions passed');
