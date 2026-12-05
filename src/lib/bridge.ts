import type { AppErrorCode, AppErrorPayload, RoleplayApi } from '@shared/types';
import { mockApi } from './mock';

export const isElectron = typeof window !== 'undefined' && Boolean(window.loom);
export const isWebPreview = !isElectron;

/**
 * Error raised by the renderer bridge when the main process reports a failure.
 *
 * It extends `Error` so every existing `error instanceof Error ? error.message`
 * call site keeps working, while `code` / `detail` / `status` let the UI pick a
 * proper title and a collapsible detail pane instead of guessing from prose.
 */
export class ApiError extends Error {
  readonly code: AppErrorCode;
  readonly detail?: string;
  readonly status?: number;
  readonly retryable?: boolean;
  readonly provider?: string;
  readonly endpoint?: string;

  constructor(payload: AppErrorPayload) {
    super(payload.message || '操作失败');
    this.name = 'ApiError';
    this.code = payload.code ?? 'unknown';
    this.detail = payload.detail;
    this.status = payload.status;
    this.retryable = payload.retryable;
    this.provider = payload.provider;
    this.endpoint = payload.endpoint;
  }

  toPayload(): AppErrorPayload {
    return {
      code: this.code,
      message: this.message,
      detail: this.detail,
      status: this.status,
      retryable: this.retryable,
      provider: this.provider,
      endpoint: this.endpoint,
    };
  }
}

interface Envelope {
  ok: boolean;
  data?: unknown;
  error?: AppErrorPayload;
}

/**
 * Only `{ ok, data | error }` counts as an envelope. `ModelTestResult` also has
 * an `ok` boolean but never a `data`/`error` key, so legacy results pass through.
 */
function isEnvelope(value: unknown): value is Envelope {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.ok === 'boolean' && ('data' in candidate || 'error' in candidate);
}

function unwrapEnvelope(value: unknown): unknown {
  if (!isEnvelope(value)) return value;
  if (value.ok) return value.data;
  throw new ApiError(
    value.error ?? { code: 'unknown', message: '操作失败' },
  );
}

/**
 * Wraps a whole API surface so every call transparently unwraps envelopes.
 * Channels that still throw flat strings pass through untouched.
 */
function wrapApi<T extends object>(target: T): T {
  const source = target as Record<string, unknown>;
  const wrapped: Record<string, unknown> = {};
  for (const key of Object.keys(source)) {
    const value = source[key];
    if (typeof value === 'function') {
      wrapped[key] = (...args: unknown[]) => {
        const result = (value as (...inner: unknown[]) => unknown)(...args);
        if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
          return (result as Promise<unknown>).then(unwrapEnvelope);
        }
        return unwrapEnvelope(result);
      };
    } else if (value && typeof value === 'object') {
      wrapped[key] = wrapApi(value as object);
    } else {
      wrapped[key] = value;
    }
  }
  return wrapped as T;
}

/**
 * The packaged renderer is served from `file://`. In that context a missing
 * preload bridge is a hard failure: falling back to the in-memory mock would
 * make a broken install look like a populated database (the mock ships demo
 * characters), so only http(s) previews may use it.
 */
function createMissingBridge(): RoleplayApi {
  const fail = () => Promise.reject(new Error('本地桥接未加载，请重新安装 Loom'));
  return new Proxy({}, { get: () => fail }) as unknown as RoleplayApi;
}

const bridgeMissing = typeof window !== 'undefined' && !window.loom && window.location.protocol === 'file:';
const rawApi: RoleplayApi = (typeof window !== 'undefined' ? window.loom : undefined)
  ?? (bridgeMissing ? createMissingBridge() : mockApi);

export const api: RoleplayApi = wrapApi(rawApi);

/** Normalises any thrown value into the shared error payload shape. */
export function errorPayloadOf(error: unknown): AppErrorPayload {
  if (error instanceof ApiError) return error.toPayload();
  if (error instanceof Error) return { code: 'unknown', message: error.message };
  return { code: 'unknown', message: String(error) };
}
