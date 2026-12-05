import type { AppErrorCode } from '@shared/types';
import { ApiError, errorPayloadOf } from './bridge';

export interface ErrorCopy {
  title: string;
  /** Static remediation hint shown inside the detail drawer. */
  hint?: string;
}

/**
 * The single copy table for backend failures. Nothing in the UI should write a
 * hardcoded diagnosis string again — add a `code` instead.
 */
export const ERROR_COPY: Record<AppErrorCode, ErrorCopy> = {
  auth: { title: 'API Key 无效或无权限', hint: '在 设置 → 模型 中更新密钥，然后重新测试连接。' },
  'model-not-found': {
    title: '当前模型不可用',
    hint: '本地模型请确认已 ollama pull；云端请核对模型 ID 与账号权限。',
  },
  'bad-url': { title: '接口地址不正确', hint: '核对 Base URL 是否指向服务根地址（不是具体的 /chat 路径）。' },
  'rate-limit': { title: '请求过于频繁', hint: '服务返回了限流或额度不足，稍后重试或更换 Key。' },
  network: { title: '无法连接到服务', hint: '确认服务已启动、端口正确、没有被防火墙或代理拦截。' },
  cancelled: { title: '已取消', hint: '' },
  'bad-request': { title: '请求被拒绝', hint: '请求参数不被该服务接受，下面的原始响应通常写明了原因。' },
  server: { title: '服务暂时不可用', hint: '这是模型服务侧的故障，通常稍后重试即可。' },
  unknown: { title: '操作失败', hint: '' },
};

export interface DescribedError {
  code: AppErrorCode;
  title: string;
  message: string;
  detail?: string;
}

function buildDetail(payload: ReturnType<typeof errorPayloadOf>, hint?: string): string | undefined {
  const lines: string[] = [];
  if (hint) lines.push(hint);
  if (payload.status) lines.push(`HTTP ${payload.status}`);
  if (payload.provider) lines.push(`Provider: ${payload.provider}`);
  if (payload.endpoint) lines.push(`Endpoint: ${payload.endpoint}`);
  if (payload.detail) lines.push('', payload.detail);
  const text = lines.join('\n').trim();
  return text || undefined;
}

/**
 * Maps a thrown value to title/message/detail for a toast.
 * `fallbackTitle` is the action being attempted ("发送失败"), used when the
 * error has no meaningful code.
 */
export function describeError(error: unknown, fallbackTitle?: string): DescribedError {
  const payload = errorPayloadOf(error);
  const copy = ERROR_COPY[payload.code] ?? ERROR_COPY.unknown;
  const hasSpecificCode = payload.code !== 'unknown';
  const title = hasSpecificCode ? copy.title : fallbackTitle || copy.title;
  return {
    code: payload.code,
    title,
    message: payload.message || copy.title,
    detail: buildDetail(payload, copy.hint || undefined),
  };
}

/** True when the error is worth showing a retry affordance for. */
export function isRetryable(error: unknown): boolean {
  if (error instanceof ApiError) return Boolean(error.retryable);
  return false;
}
