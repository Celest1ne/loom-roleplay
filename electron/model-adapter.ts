/**
 * Model adapters (strategy pattern).
 *
 * Two very different wire protocols live behind one small interface:
 *  - Ollama native  POST {root}/api/chat          NDJSON, params under `options`
 *  - OpenAI compat  POST {root}/v1/chat/completions  SSE `data:` frames
 *
 * Nothing provider-specific is allowed to leak into the shared request path:
 * each adapter owns its URL, body shape, stream parser and error mapping.
 */
import type { AppErrorCode, ModelConfig, ModelTestResult, ProviderKind } from '../shared/types';
import { estimateTokens } from './tokens';

export interface AdapterMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AdapterOptions {
  temperature: number;
  topP: number;
  repeatPenalty: number;
  maxTokens: number;
  numCtx: number;
}

export interface AdapterRequest {
  messages: AdapterMessage[];
  options: AdapterOptions;
}

export interface StreamResult {
  content: string;
  promptTokens?: number;
  completionTokens?: number;
}

export class ModelError extends Error {
  status?: number;
  retryable: boolean;
  /** Machine-readable hint for the settings UI and the toast copy table. */
  code?: AppErrorCode;
  /** Raw response body (already sanitised) for the "查看详情" drawer. */
  detail?: string;
  /** The URL that was actually requested, for troubleshooting. */
  endpoint?: string;

  constructor(
    message: string,
    status?: number,
    retryable = false,
    code?: AppErrorCode,
    extra?: { detail?: string; endpoint?: string },
  ) {
    super(message);
    this.name = 'ModelError';
    this.status = status;
    this.retryable = retryable;
    this.code = code;
    this.detail = extra?.detail;
    this.endpoint = extra?.endpoint;
  }
}

// ---------------------------------------------------------------------------
// URL normalisation
// ---------------------------------------------------------------------------

function stripTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

/**
 * Ollama's native API root. `/v1` is an OpenAI-compatibility shim and must
 * never end up in front of `/api/chat`, so it is stripped here — this is the
 * single place that decides where native calls go.
 */
export function ollamaRootUrl(baseUrl: string): string {
  let base = stripTrailingSlash(baseUrl || 'http://127.0.0.1:11434');
  base = base.replace(/\/v1\/chat\/completions$/i, '');
  base = base.replace(/\/chat\/completions$/i, '');
  base = base.replace(/\/api\/chat$/i, '');
  base = base.replace(/\/api$/i, '');
  base = base.replace(/\/v1$/i, '');
  return stripTrailingSlash(base) || 'http://127.0.0.1:11434';
}

export function ollamaChatUrl(baseUrl: string): string {
  return `${ollamaRootUrl(baseUrl)}/api/chat`;
}

export function ollamaTagsUrl(baseUrl: string): string {
  return `${ollamaRootUrl(baseUrl)}/api/tags`;
}

export function openAiChatUrl(baseUrl: string): string {
  const base = stripTrailingSlash(baseUrl || 'https://api.deepseek.com/v1');
  if (/\/chat\/completions$/i.test(base)) return base;
  if (/\/v\d+$/i.test(base)) return `${base}/chat/completions`;
  return `${base}/v1/chat/completions`;
}

export function openAiRootUrl(baseUrl: string): string {
  return openAiChatUrl(baseUrl).replace(/\/chat\/completions$/i, '');
}

/**
 * Per-provider credential plumbing.
 *
 * Sending `Authorization: Bearer` to Anthropic or Gemini is a guaranteed 401,
 * so every new provider MUST be handled here instead of appending a header in
 * the shared request path.
 */
function authHeaders(apiKey: string | undefined, provider: ProviderKind): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (provider === 'ollama') {
    headers.Accept = 'application/x-ndjson';
  } else if (provider === 'anthropic') {
    headers.Accept = 'text/event-stream';
    headers['anthropic-version'] = '2023-06-01';
    if (apiKey) headers['x-api-key'] = apiKey;
  } else if (provider === 'gemini') {
    headers.Accept = 'text/event-stream';
    // Header beats ?key= because query strings leak into proxy logs.
    if (apiKey) headers['x-goog-api-key'] = apiKey;
  } else {
    headers.Accept = 'text/event-stream';
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  }
  return headers;
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

function sanitizeErrorText(raw: string, apiKey: string): string {
  let text = raw;
  if (apiKey) text = text.split(apiKey).join('•••');
  return text.replace(/\s+/g, ' ').trim().slice(0, 500);
}

function apiMessageOf(payload: any): string {
  const error = payload?.error;
  if (typeof error === 'string') return error;
  if (typeof error?.message === 'string') return error.message;
  if (typeof payload?.message === 'string') return payload.message;
  return '';
}

function quotedModelName(text: string, fallback: string): string {
  const match = /model\s+["'`]([^"'`]+)["'`]/i.exec(text);
  return match?.[1] ?? fallback;
}

function modelMissingError(
  provider: ProviderKind,
  model: string,
  detail: string,
  endpoint?: string,
): ModelError {
  if (provider === 'ollama') {
    return new ModelError(
      `未找到模型 “${model}”。Ollama 本地没有这个模型（${detail || 'model not found'}）。` +
        `请先运行 ollama pull ${model}，或在“模型 ID”中改成已下载的模型名。`,
      404,
      false,
      'model-not-found',
      { detail, endpoint },
    );
  }
  return new ModelError(
    `模型 “${model}” 不存在，或当前 API Key 无权访问它（${detail || 'model not found'}）。` +
      '请检查模型 ID 与账号权限。',
    404,
    false,
    'model-not-found',
    { detail, endpoint },
  );
}

function networkError(url: string, error: unknown): ModelError {
  const message = error instanceof Error ? error.message : String(error);
  if (/abort/i.test(message)) {
    return new ModelError('请求已取消', undefined, false, 'cancelled', { endpoint: url });
  }
  return new ModelError(
    `无法连接到 ${url}。请确认服务已启动、地址正确，且没有被防火墙拦截。`,
    undefined,
    true,
    'network',
    { detail: message, endpoint: url },
  );
}

function isRetryableError(error: unknown): boolean {
  if (error instanceof ModelError) return error.retryable;
  const message = error instanceof Error ? error.message : String(error);
  return /ECONN|ETIMEDOUT|ENOTFOUND|fetch failed|network|socket|terminated/i.test(message);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ModelError('请求已取消', undefined, false, 'cancelled'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ModelError('请求已取消', undefined, false, 'cancelled'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function normalizeMessages(messages: AdapterMessage[]): AdapterMessage[] {
  const cleaned = messages
    .map((message) => ({ role: message.role, content: String(message.content ?? '') }))
    .filter((message) => message.content.length > 0 || message.role === 'assistant');
  if (!cleaned.length) cleaned.push({ role: 'user', content: '(空)' });
  return cleaned;
}

// ---------------------------------------------------------------------------
// Adapter contract
// ---------------------------------------------------------------------------

interface ParseContext {
  config: ModelConfig;
  apiKey: string;
  onDelta: (delta: string) => void;
  content: string;
  promptTokens?: number;
  completionTokens?: number;
  finished: boolean;
}

export interface ModelAdapter {
  readonly provider: ProviderKind;
  chatUrl(config: ModelConfig): string;
  buildBody(config: ModelConfig, request: AdapterRequest): Record<string, unknown>;
  stream(
    config: ModelConfig,
    apiKey: string,
    request: AdapterRequest,
    onDelta: (delta: string) => void,
    signal: AbortSignal,
  ): Promise<StreamResult>;
  test(config: ModelConfig, apiKey: string, signal: AbortSignal): Promise<ModelTestResult>;
}

abstract class BaseAdapter implements ModelAdapter {
  abstract readonly provider: ProviderKind;

  abstract chatUrl(config: ModelConfig): string;
  abstract buildBody(config: ModelConfig, request: AdapterRequest): Record<string, unknown>;

  /** Feed one protocol frame (a line for NDJSON, one `data:` payload for SSE). */
  protected abstract consumeFrame(frame: string, ctx: ParseContext): void;

  /** Some servers ignore `stream: true`; adapters may accept a plain JSON body. */
  protected abstract consumeWholeBody(raw: string, ctx: ParseContext): boolean;

  protected async httpError(response: Response, config: ModelConfig, url: string, apiKey: string): Promise<ModelError> {
    let raw = '';
    try {
      raw = await response.text();
    } catch {
      raw = '';
    }
    const clean = sanitizeErrorText(raw, apiKey);
    let payload: any;
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = undefined;
    }
    const detail = sanitizeErrorText(apiMessageOf(payload), apiKey);
    const haystack = `${detail} ${clean}`;
    const extra = { detail: clean || detail || undefined, endpoint: url };

    if (/model.*(not found|does not exist|no such model)|not found.*model/i.test(haystack)) {
      return modelMissingError(this.provider, quotedModelName(haystack, config.model), detail, url);
    }
    if (response.status === 401 || response.status === 403) {
      return new ModelError(
        'API Key 无效或没有访问权限，请在设置中检查密钥。',
        response.status,
        false,
        'auth',
        extra,
      );
    }
    if (response.status === 404) {
      return new ModelError(
        `接口路径不存在（404）：POST ${url}。` +
          (this.provider === 'ollama'
            ? 'Ollama 原生接口应为 http://localhost:11434/api/chat，请在“Base URL”中只填写服务根地址。'
            : '请核对 Base URL 与模型名是否与所用服务的接口一致。') +
          (clean ? ` 服务返回：${clean}` : ''),
        404,
        false,
        'bad-url',
        extra,
      );
    }
    if (response.status === 429) {
      return new ModelError('请求过于频繁或额度不足（429），请稍后重试。', 429, true, 'rate-limit', extra);
    }
    if (response.status >= 500) {
      return new ModelError(
        `模型服务暂时不可用（${response.status}）。`,
        response.status,
        true,
        'server',
        extra,
      );
    }
    if (response.status >= 400) {
      return new ModelError(
        `模型请求被拒绝（${response.status}）。`,
        response.status,
        false,
        'bad-request',
        extra,
      );
    }
    return new ModelError(
      `模型请求失败（${response.status}）。`,
      response.status,
      false,
      'unknown',
      extra,
    );
  }

  async stream(
    config: ModelConfig,
    apiKey: string,
    request: AdapterRequest,
    onDelta: (delta: string) => void,
    signal: AbortSignal,
  ): Promise<StreamResult> {
    const url = this.chatUrl(config);
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: authHeaders(apiKey, this.provider),
        body: JSON.stringify(this.buildBody(config, request)),
        signal,
      });
    } catch (error) {
      throw networkError(url, error);
    }
    if (!response.ok) throw await this.httpError(response, config, url, apiKey);
    if (!response.body) throw new ModelError('模型服务返回了空响应。');

    const ctx: ParseContext = {
      config,
      apiKey,
      onDelta,
      content: '',
      finished: false,
    };

    const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
    const expectStream =
      contentType.includes('event-stream') ||
      contentType.includes('ndjson') ||
      contentType.includes('jsonl');
    if (contentType.includes('application/json') && !expectStream) {
      const raw = await response.text();
      if (!this.consumeWholeBody(raw, ctx)) {
        throw new ModelError(`模型返回了无法解析的响应。${sanitizeErrorText(raw, apiKey)}`);
      }
      return { content: ctx.content, promptTokens: ctx.promptTokens, completionTokens: ctx.completionTokens };
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (!ctx.finished) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        // Both protocols are newline framed. Keep the incomplete tail.
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          this.consumeFrame(line.replace(/\r$/, ''), ctx);
          if (ctx.finished) break;
        }
      }
      if (!ctx.finished) {
        buffer += decoder.decode();
        for (const line of buffer.split('\n')) {
          if (line.trim()) this.consumeFrame(line.replace(/\r$/, ''), ctx);
        }
      }
    } catch (error) {
      if (signal.aborted) throw new ModelError('请求已取消', undefined, false, 'cancelled');
      throw error;
    } finally {
      void reader.cancel().catch(() => undefined);
    }
    return { content: ctx.content, promptTokens: ctx.promptTokens, completionTokens: ctx.completionTokens };
  }

  abstract test(config: ModelConfig, apiKey: string, signal: AbortSignal): Promise<ModelTestResult>;
}

// ---------------------------------------------------------------------------
// Ollama native adapter
// ---------------------------------------------------------------------------

function numeric(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export class OllamaAdapter extends BaseAdapter {
  readonly provider = 'ollama' as const;

  chatUrl(config: ModelConfig): string {
    // Never `/v1`: native chat lives at {root}/api/chat.
    return ollamaChatUrl(config.baseUrl);
  }

  buildBody(config: ModelConfig, request: AdapterRequest): Record<string, unknown> {
    const options: Record<string, number> = {};
    const temperature = numeric(request.options.temperature);
    const topP = numeric(request.options.topP);
    const repeatPenalty = numeric(request.options.repeatPenalty);
    const numPredict = numeric(request.options.maxTokens);
    const numCtx = numeric(request.options.numCtx) ?? numeric(config.numCtx);
    if (temperature !== undefined) options.temperature = temperature;
    if (topP !== undefined) options.top_p = topP;
    if (repeatPenalty !== undefined) options.repeat_penalty = repeatPenalty;
    if (numPredict !== undefined && numPredict > 0) options.num_predict = numPredict;
    if (numCtx !== undefined && numCtx > 0) options.num_ctx = numCtx;

    return {
      model: config.model,
      messages: normalizeMessages(request.messages),
      stream: true,
      // Sampling params MUST be nested: Ollama ignores unknown top-level keys.
      options,
    };
  }

  protected consumeFrame(frame: string, ctx: ParseContext): void {
    const line = frame.trim();
    // Ollama is NDJSON: blank lines are keep-alives, `[DONE]` is never needed
    // but some proxies add it — filter both so JSON.parse never sees them.
    if (!line || line === '[DONE]') return;
    let payload: any;
    try {
      payload = JSON.parse(line);
    } catch {
      return;
    }
    if (payload?.error) {
      const detail = sanitizeErrorText(String(payload.error), ctx.apiKey);
      if (/not found|does not exist|no such model/i.test(detail)) {
        throw modelMissingError('ollama', quotedModelName(detail, ctx.config.model), detail);
      }
      throw new ModelError(`Ollama 返回错误：${detail}`, undefined, false);
    }
    const delta = payload?.message?.content ?? payload?.response;
    if (typeof delta === 'string' && delta.length) {
      ctx.content += delta;
      ctx.onDelta(delta);
    }
    if (payload?.done) {
      if (Number.isFinite(payload.prompt_eval_count)) ctx.promptTokens = Number(payload.prompt_eval_count);
      if (Number.isFinite(payload.eval_count)) ctx.completionTokens = Number(payload.eval_count);
      ctx.finished = true;
    }
  }

  protected consumeWholeBody(raw: string, ctx: ParseContext): boolean {
    const text = raw.trim();
    if (!text) return false;
    // Accept a single NDJSON object or a pretty-printed JSON document.
    const candidates = text.startsWith('{') && text.includes('\n{') ? text.split('\n') : [text];
    try {
      for (const candidate of candidates) {
        if (!candidate.trim()) continue;
        this.consumeFrame(candidate, ctx);
      }
      return true;
    } catch {
      return false;
    }
  }

  async test(config: ModelConfig, apiKey: string, signal: AbortSignal): Promise<ModelTestResult> {
    const started = Date.now();
    const url = ollamaTagsUrl(config.baseUrl);
    let response: Response;
    try {
      response = await fetch(url, { headers: authHeaders(apiKey, 'ollama'), signal });
    } catch (error) {
      const aborted = error instanceof Error && /abort/i.test(error.message);
      return {
        ok: false,
        message: aborted
          ? '连接超时（12 秒）。请确认 Ollama 已启动。'
          : `无法连接到 ${ollamaRootUrl(config.baseUrl)}。请确认 Ollama 已运行。`,
        at: Date.now(),
        latencyMs: Date.now() - started,
      };
    }
    if (!response.ok) {
      return {
        ok: false,
        message: (await this.httpError(response, config, url, apiKey)).message,
        at: Date.now(),
        latencyMs: Date.now() - started,
      };
    }
    const payload: any = await response.json().catch(() => null);
    const models: string[] = (payload?.models ?? [])
      .map((m: any) => String(m?.name ?? m?.model ?? ''))
      .filter(Boolean);
    const wanted = config.model.trim();
    const found = models.some(
      (name) =>
        name === wanted ||
        name === `${wanted}:latest` ||
        name.split(':')[0] === wanted.split(':')[0],
    );
    const preview = models.slice(0, 6).join('、');
    return {
      ok: found,
      message: found
        ? `已连接 Ollama，找到模型 ${wanted}（共 ${models.length} 个本地模型）。`
        : `已连接 Ollama，但本地没有模型 “${wanted}”。` +
          (preview ? `当前已安装：${preview}${models.length > 6 ? ' 等' : ''}。` : '当前没有任何本地模型。') +
          `请运行 ollama pull ${wanted}。`,
      at: Date.now(),
      latencyMs: Date.now() - started,
    };
  }
}

// ---------------------------------------------------------------------------
// OpenAI-compatible adapter
// ---------------------------------------------------------------------------

export class OpenAIAdapter extends BaseAdapter {
  readonly provider = 'openai' as const;

  chatUrl(config: ModelConfig): string {
    return openAiChatUrl(config.baseUrl);
  }

  buildBody(config: ModelConfig, request: AdapterRequest): Record<string, unknown> {
    const body: Record<string, unknown> = {
      model: config.model,
      messages: normalizeMessages(request.messages),
      stream: true,
    };
    const temperature = numeric(request.options.temperature);
    const topP = numeric(request.options.topP);
    const maxTokens = numeric(request.options.maxTokens);
    if (temperature !== undefined) body.temperature = temperature;
    if (topP !== undefined) body.top_p = topP;
    if (maxTokens !== undefined && maxTokens > 0) body.max_tokens = maxTokens;
    // NOTE: `options` is an Ollama concept and is deliberately absent here.
    return body;
  }

  protected consumeFrame(frame: string, ctx: ParseContext): void {
    const line = frame.trim();
    if (!line || line.startsWith(':')) return;
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') {
      ctx.finished = true;
      return;
    }
    let payload: any;
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }
    if (payload?.error) {
      const detail = sanitizeErrorText(String(payload.error.message ?? payload.error), ctx.apiKey);
      if (/not found|does not exist|no such model/i.test(detail)) {
        throw modelMissingError('openai', quotedModelName(detail, ctx.config.model), detail);
      }
      throw new ModelError(`模型服务错误：${detail}`);
    }
    const choice = payload?.choices?.[0];
    const delta = choice?.delta?.content ?? choice?.message?.content;
    if (typeof delta === 'string' && delta.length) {
      ctx.content += delta;
      ctx.onDelta(delta);
    } else if (Array.isArray(delta)) {
      for (const part of delta) {
        const text = typeof part?.text === 'string' ? part.text : '';
        if (text) {
          ctx.content += text;
          ctx.onDelta(text);
        }
      }
    }
    if (payload?.usage) {
      if (Number.isFinite(payload.usage.prompt_tokens)) ctx.promptTokens = payload.usage.prompt_tokens;
      if (Number.isFinite(payload.usage.completion_tokens)) ctx.completionTokens = payload.usage.completion_tokens;
    }
  }

  protected consumeWholeBody(raw: string, ctx: ParseContext): boolean {
    try {
      const payload = JSON.parse(raw);
      if (payload?.error) {
        const detail = sanitizeErrorText(apiMessageOf(payload), ctx.apiKey);
        throw new ModelError(`模型服务错误：${detail}`);
      }
      const content = payload?.choices?.[0]?.message?.content;
      if (typeof content === 'string' && content) {
        ctx.content = content;
        ctx.onDelta(content);
      }
      if (payload?.usage) {
        if (Number.isFinite(payload.usage.prompt_tokens)) ctx.promptTokens = payload.usage.prompt_tokens;
        if (Number.isFinite(payload.usage.completion_tokens)) ctx.completionTokens = payload.usage.completion_tokens;
      }
      return typeof content === 'string';
    } catch (error) {
      if (error instanceof ModelError) throw error;
      return false;
    }
  }

  async test(config: ModelConfig, apiKey: string, signal: AbortSignal): Promise<ModelTestResult> {
    const started = Date.now();
    const url = `${openAiRootUrl(config.baseUrl)}/models`;
    let response: Response;
    try {
      response = await fetch(url, { headers: authHeaders(apiKey, 'openai'), signal });
    } catch (error) {
      const aborted = error instanceof Error && /abort/i.test(error.message);
      return {
        ok: false,
        message: aborted
          ? '连接超时（12 秒）。请确认服务地址与网络。'
          : `无法连接到 ${config.baseUrl}。请确认服务已启动、地址正确，且没有被防火墙拦截。`,
        at: Date.now(),
        latencyMs: Date.now() - started,
      };
    }
    if (response.status === 404) {
      return {
        ok: true,
        message: '服务可达；该接口未实现 /models，聊天请求仍可尝试。',
        at: Date.now(),
        latencyMs: Date.now() - started,
      };
    }
    if (!response.ok) {
      return {
        ok: false,
        message: (await this.httpError(response, config, url, apiKey)).message,
        at: Date.now(),
        latencyMs: Date.now() - started,
      };
    }
    const payload: any = await response.json().catch(() => null);
    const models: string[] = Array.isArray(payload?.data)
      ? payload.data.map((m: any) => String(m?.id ?? '')).filter(Boolean)
      : [];
    const found = !models.length || models.includes(config.model);
    return {
      ok: true,
      message: found
        ? `已连接，模型 ${config.model} 可用${models.length ? `（服务共 ${models.length} 个模型）` : ''}。`
        : `已连接，但模型列表中没有 ${config.model}；如果服务允许直接指定模型名可以忽略此提示。`,
      at: Date.now(),
      latencyMs: Date.now() - started,
    };
  }
}

// ---------------------------------------------------------------------------
// Anthropic Messages API
// ---------------------------------------------------------------------------

export function anthropicRootUrl(baseUrl: string): string {
  let base = stripTrailingSlash(baseUrl || 'https://api.anthropic.com');
  base = base.replace(/\/v1\/messages$/i, '');
  base = base.replace(/\/messages$/i, '');
  base = base.replace(/\/v1$/i, '');
  return stripTrailingSlash(base) || 'https://api.anthropic.com';
}

export function anthropicChatUrl(baseUrl: string): string {
  return `${anthropicRootUrl(baseUrl)}/v1/messages`;
}

/** Anthropic rejects consecutive same-role turns and a non-user first turn. */
function anthropicTurns(messages: AdapterMessage[]): Array<{ role: 'user' | 'assistant'; content: string }> {
  const turns: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const message of messages) {
    if (message.role === 'system') continue;
    const role = message.role === 'assistant' ? 'assistant' : 'user';
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.content += `\n\n${message.content}`;
    else turns.push({ role, content: message.content });
  }
  if (!turns.length) turns.push({ role: 'user', content: '(空)' });
  if (turns[0].role === 'assistant') turns.unshift({ role: 'user', content: '(对话继续)' });
  return turns;
}

export class AnthropicAdapter extends BaseAdapter {
  readonly provider = 'anthropic' as const;

  chatUrl(config: ModelConfig): string {
    return anthropicChatUrl(config.baseUrl);
  }

  buildBody(config: ModelConfig, request: AdapterRequest): Record<string, unknown> {
    const messages = request.messages;
    // The prompt builder emits the whole roleplay prompt as the first system
    // turn; Anthropic wants it as a top-level `system` string instead.
    const system = messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n')
      .trim();
    const body: Record<string, unknown> = {
      model: config.model,
      messages: anthropicTurns(messages),
      // Required, unlike the OpenAI shape.
      max_tokens: Math.max(64, numeric(request.options.maxTokens) ?? config.maxTokens ?? 1024),
      stream: true,
    };
    if (system) body.system = system;
    const temperature = numeric(request.options.temperature);
    const topP = numeric(request.options.topP);
    if (temperature !== undefined) body.temperature = Math.min(1, temperature);
    if (topP !== undefined) body.top_p = topP;
    return body;
  }

  protected consumeFrame(frame: string, ctx: ParseContext): void {
    const line = frame.trim();
    if (!line || line.startsWith('event:') || line.startsWith(':')) return;
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') return;
    let payload: any;
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }
    if (payload?.type === 'error') {
      const message = sanitizeErrorText(String(apiMessageOf(payload) || 'unknown error'), ctx.apiKey);
      if (/not found|does not exist/i.test(message)) {
        throw modelMissingError('anthropic', ctx.config.model, message, this.chatUrl(ctx.config));
      }
      throw new ModelError(`Anthropic 返回错误：${message}`, undefined, false, 'bad-request', {
        detail: message,
        endpoint: this.chatUrl(ctx.config),
      });
    }
    if (payload?.type === 'message_start') {
      if (Number.isFinite(payload?.message?.usage?.input_tokens)) {
        ctx.promptTokens = payload.message.usage.input_tokens;
      }
      return;
    }
    if (payload?.type === 'content_block_delta') {
      const text = payload?.delta?.text;
      if (typeof text === 'string' && text.length) {
        ctx.content += text;
        ctx.onDelta(text);
      }
      return;
    }
    if (payload?.type === 'message_delta') {
      if (Number.isFinite(payload?.usage?.output_tokens)) ctx.completionTokens = payload.usage.output_tokens;
      if (payload?.delta?.stop_reason) ctx.finished = true;
      return;
    }
    // Anthropic has no `[DONE]` sentinel; message_stop is the terminal frame.
    if (payload?.type === 'message_stop') ctx.finished = true;
  }

  protected consumeWholeBody(raw: string, ctx: ParseContext): boolean {
    try {
      const payload = JSON.parse(raw);
      if (payload?.type === 'error') {
        throw new ModelError(`Anthropic 返回错误：${sanitizeErrorText(apiMessageOf(payload), ctx.apiKey)}`);
      }
      const blocks = Array.isArray(payload?.content) ? payload.content : [];
      const text = blocks
        .map((block: any) => (block?.type === 'text' && typeof block.text === 'string' ? block.text : ''))
        .join('');
      if (Number.isFinite(payload?.usage?.input_tokens)) ctx.promptTokens = payload.usage.input_tokens;
      if (Number.isFinite(payload?.usage?.output_tokens)) ctx.completionTokens = payload.usage.output_tokens;
      if (!text) return false;
      ctx.content = text;
      ctx.onDelta(text);
      return true;
    } catch (error) {
      if (error instanceof ModelError) throw error;
      return false;
    }
  }

  async test(config: ModelConfig, apiKey: string, signal: AbortSignal): Promise<ModelTestResult> {
    const started = Date.now();
    const url = `${anthropicRootUrl(config.baseUrl)}/v1/models`;
    let response: Response;
    try {
      response = await fetch(url, { headers: authHeaders(apiKey, 'anthropic'), signal });
    } catch (error) {
      const aborted = error instanceof Error && /abort/i.test(error.message);
      return {
        ok: false,
        message: aborted
          ? '连接超时（12 秒）。请确认网络与 Base URL。'
          : `无法连接到 ${url}。请确认地址正确且网络可用。`,
        at: Date.now(),
        latencyMs: Date.now() - started,
      };
    }
    if (!response.ok) {
      const error = await this.httpError(response, config, url, apiKey);
      return { ok: false, message: error.message, at: Date.now(), latencyMs: Date.now() - started };
    }
    const payload: any = await response.json().catch(() => null);
    const models: string[] = Array.isArray(payload?.data)
      ? payload.data.map((item: any) => String(item?.id ?? '')).filter(Boolean)
      : [];
    const found = !models.length || models.includes(config.model);
    return {
      ok: true,
      message: found
        ? `已连接 Anthropic，模型 ${config.model} 可用${models.length ? `（账号可见 ${models.length} 个模型）` : ''}。`
        : `已连接，但模型列表中没有 ${config.model}。请核对模型 ID。`,
      at: Date.now(),
      latencyMs: Date.now() - started,
    };
  }
}

// ---------------------------------------------------------------------------
// Google Gemini API
// ---------------------------------------------------------------------------

export function geminiRootUrl(baseUrl: string): string {
  let base = stripTrailingSlash(baseUrl || 'https://generativelanguage.googleapis.com');
  base = base.replace(/\/v1beta\/models\/[^/]+(:[a-zA-Z]+)?$/i, '');
  base = base.replace(/\/v1beta$/i, '');
  base = base.replace(/\/v1$/i, '');
  return stripTrailingSlash(base) || 'https://generativelanguage.googleapis.com';
}

export function geminiModelName(model: string): string {
  return String(model || '').trim().replace(/^models\//i, '');
}

export function geminiChatUrl(baseUrl: string, model: string): string {
  const name = geminiModelName(model) || 'gemini-2.0-flash';
  return `${geminiRootUrl(baseUrl)}/v1beta/models/${encodeURIComponent(name)}:streamGenerateContent?alt=sse`;
}

export class GeminiAdapter extends BaseAdapter {
  readonly provider = 'gemini' as const;

  chatUrl(config: ModelConfig): string {
    return geminiChatUrl(config.baseUrl, config.model);
  }

  buildBody(config: ModelConfig, request: AdapterRequest): Record<string, unknown> {
    const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    const systems: string[] = [];
    for (const message of request.messages) {
      if (message.role === 'system') {
        systems.push(message.content);
        continue;
      }
      // Gemini only knows user/model, and consecutive identical roles are a 400.
      const role = message.role === 'assistant' ? 'model' : 'user';
      const last = contents[contents.length - 1];
      if (last && last.role === role) last.parts[0].text += `\n\n${message.content}`;
      else contents.push({ role, parts: [{ text: message.content }] });
    }
    if (!contents.length) contents.push({ role: 'user', parts: [{ text: '(空)' }] });
    if (contents[0].role === 'model') contents.unshift({ role: 'user', parts: [{ text: '(对话继续)' }] });

    const body: Record<string, unknown> = { contents };
    const system = systems.join('\n\n').trim();
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    const generationConfig: Record<string, number> = {};
    const temperature = numeric(request.options.temperature);
    const topP = numeric(request.options.topP);
    const maxTokens = numeric(request.options.maxTokens);
    if (temperature !== undefined) generationConfig.temperature = temperature;
    if (topP !== undefined) generationConfig.topP = topP;
    if (maxTokens !== undefined && maxTokens > 0) generationConfig.maxOutputTokens = maxTokens;
    if (Object.keys(generationConfig).length) body.generationConfig = generationConfig;
    return body;
  }

  protected consumeFrame(frame: string, ctx: ParseContext): void {
    const line = frame.trim();
    if (!line || line.startsWith('event:') || line.startsWith(':')) return;
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') {
      ctx.finished = true;
      return;
    }
    let payload: any;
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }
    if (payload?.error) {
      const message = sanitizeErrorText(String(apiMessageOf(payload) || 'unknown error'), ctx.apiKey);
      if (/not found|not supported|does not exist/i.test(message)) {
        throw modelMissingError('gemini', ctx.config.model, message, this.chatUrl(ctx.config));
      }
      throw new ModelError(`Gemini 返回错误：${message}`, undefined, false, 'bad-request', {
        detail: message,
        endpoint: this.chatUrl(ctx.config),
      });
    }
    const candidate = payload?.candidates?.[0];
    const parts = candidate?.content?.parts;
    if (Array.isArray(parts)) {
      for (const part of parts) {
        const text = typeof part?.text === 'string' ? part.text : '';
        if (text) {
          ctx.content += text;
          ctx.onDelta(text);
        }
      }
    }
    if (payload?.usageMetadata) {
      if (Number.isFinite(payload.usageMetadata.promptTokenCount)) {
        ctx.promptTokens = payload.usageMetadata.promptTokenCount;
      }
      if (Number.isFinite(payload.usageMetadata.candidatesTokenCount)) {
        ctx.completionTokens = payload.usageMetadata.candidatesTokenCount;
      }
    }
    // Gemini has no `[DONE]`: a finishReason on a candidate ends the stream.
    if (candidate?.finishReason) ctx.finished = true;
  }

  protected consumeWholeBody(raw: string, ctx: ParseContext): boolean {
    try {
      const parsed = JSON.parse(raw);
      const payload = Array.isArray(parsed) ? parsed[parsed.length - 1] : parsed;
      if (payload?.error) {
        throw new ModelError(`Gemini 返回错误：${sanitizeErrorText(apiMessageOf(payload), ctx.apiKey)}`);
      }
      const parts = payload?.candidates?.[0]?.content?.parts;
      if (!Array.isArray(parts)) return false;
      const text = parts.map((part: any) => (typeof part?.text === 'string' ? part.text : '')).join('');
      if (!text) return false;
      ctx.content = text;
      ctx.onDelta(text);
      if (payload?.usageMetadata?.promptTokenCount) ctx.promptTokens = payload.usageMetadata.promptTokenCount;
      if (payload?.usageMetadata?.candidatesTokenCount) {
        ctx.completionTokens = payload.usageMetadata.candidatesTokenCount;
      }
      return true;
    } catch (error) {
      if (error instanceof ModelError) throw error;
      return false;
    }
  }

  async test(config: ModelConfig, apiKey: string, signal: AbortSignal): Promise<ModelTestResult> {
    const started = Date.now();
    const url = `${geminiRootUrl(config.baseUrl)}/v1beta/models`;
    let response: Response;
    try {
      response = await fetch(url, { headers: authHeaders(apiKey, 'gemini'), signal });
    } catch (error) {
      const aborted = error instanceof Error && /abort/i.test(error.message);
      return {
        ok: false,
        message: aborted
          ? '连接超时（12 秒）。请确认网络与 Base URL。'
          : `无法连接到 ${url}。请确认地址正确且网络可用。`,
        at: Date.now(),
        latencyMs: Date.now() - started,
      };
    }
    if (!response.ok) {
      const error = await this.httpError(response, config, url, apiKey);
      return { ok: false, message: error.message, at: Date.now(), latencyMs: Date.now() - started };
    }
    const payload: any = await response.json().catch(() => null);
    const models: string[] = Array.isArray(payload?.models)
      ? payload.models.map((item: any) => geminiModelName(String(item?.name ?? ''))).filter(Boolean)
      : [];
    const wanted = geminiModelName(config.model);
    const found = !models.length || models.includes(wanted);
    return {
      ok: true,
      message: found
        ? `已连接 Gemini，模型 ${wanted} 可用${models.length ? `（账号可见 ${models.length} 个模型）` : ''}。`
        : `已连接，但模型列表中没有 ${wanted}。请核对模型 ID。`,
      at: Date.now(),
      latencyMs: Date.now() - started,
    };
  }
}

// ---------------------------------------------------------------------------
// Factory + public helpers
// ---------------------------------------------------------------------------

const adapters: Record<ProviderKind, ModelAdapter> = {
  ollama: new OllamaAdapter(),
  openai: new OpenAIAdapter(),
  anthropic: new AnthropicAdapter(),
  gemini: new GeminiAdapter(),
};

export function getAdapter(provider: ProviderKind): ModelAdapter {
  return adapters[provider] ?? adapters.openai;
}

/**
 * Stream a completion with a single automatic retry when the connection fails
 * before the first token. Mid-stream failures are surfaced to the UI so the
 * user can decide whether to regenerate, instead of silently duplicating text.
 */
export async function streamCompletion(
  config: ModelConfig,
  apiKey: string,
  request: AdapterRequest,
  onDelta: (delta: string) => void,
  signal: AbortSignal,
): Promise<StreamResult> {
  const adapter = getAdapter(config.provider);
  let emitted = false;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await adapter.stream(
        config,
        apiKey,
        request,
        (delta) => {
          emitted = true;
          onDelta(delta);
        },
        signal,
      );
    } catch (error) {
      lastError = error;
      if (signal.aborted || emitted || attempt >= 1 || !isRetryableError(error)) throw error;
      await sleep(700, signal);
    }
  }
  throw lastError;
}

export async function completeCompletion(
  config: ModelConfig,
  apiKey: string,
  request: AdapterRequest,
  signal: AbortSignal,
): Promise<StreamResult> {
  return streamCompletion(config, apiKey, request, () => undefined, signal);
}

export async function testModelConnection(config: ModelConfig, apiKey: string): Promise<ModelTestResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    return await getAdapter(config.provider).test(config, apiKey, controller.signal);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      message,
      at: Date.now(),
    };
  } finally {
    clearTimeout(timer);
  }
}

export function usageFromResult(
  result: StreamResult,
  messages: AdapterMessage[],
  contextLength: number,
): {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  contextLength: number;
  contextPercent: number;
} {
  const promptTokens =
    result.promptTokens ?? messages.reduce((sum, message) => sum + estimateTokens(message.content) + 4, 0);
  const completionTokens = result.completionTokens ?? estimateTokens(result.content);
  const totalTokens = promptTokens + completionTokens;
  const contextPercent = Math.min(100, Math.round((totalTokens / Math.max(contextLength, 512)) * 100));
  return { promptTokens, completionTokens, totalTokens, contextLength, contextPercent };
}
