/**
 * Turns anything thrown inside an IPC handler into the shared `AppErrorPayload`
 * envelope. The renderer must never have to regex a flat string again.
 */
import type { AppErrorPayload, AppErrorCode } from '../shared/types';
import { ModelError } from './model-adapter';

const KNOWN_CODES: AppErrorCode[] = [
  'auth',
  'model-not-found',
  'bad-url',
  'rate-limit',
  'network',
  'cancelled',
  'bad-request',
  'server',
  'unknown',
];

function isKnownCode(value: unknown): value is AppErrorCode {
  return typeof value === 'string' && (KNOWN_CODES as string[]).includes(value);
}

export function toErrorPayload(
  error: unknown,
  fallback: { provider?: string; endpoint?: string } = {},
): AppErrorPayload {
  if (error instanceof ModelError) {
    return {
      code: isKnownCode(error.code) ? error.code : 'unknown',
      message: error.message,
      detail: error.detail,
      status: error.status,
      retryable: error.retryable,
      provider: fallback.provider,
      endpoint: error.endpoint ?? fallback.endpoint,
    };
  }
  if (error instanceof Error) {
    return {
      code: 'unknown',
      message: error.message || '操作失败',
      provider: fallback.provider,
      endpoint: fallback.endpoint,
    };
  }
  return {
    code: 'unknown',
    message: String(error ?? '操作失败'),
    provider: fallback.provider,
    endpoint: fallback.endpoint,
  };
}
