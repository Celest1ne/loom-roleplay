import { Check, Copy, Layers, MessageSquare, X } from 'lucide-react';
import { useState } from 'react';
import type { PromptPreview } from '@shared/types';
import { api } from '@/lib/bridge';
import { useStore } from '@/store/useStore';
import { Badge, ModalShell } from './ui';
import { cn, truncate } from '@/lib/utils';

const ROLE_LABELS: Record<string, string> = {
  system: 'System',
  user: 'User',
  assistant: 'Assistant',
};

export function PromptPreviewModal({
  open,
  onClose,
  preview,
  title = '提示词精确预览',
}: {
  open: boolean;
  onClose: () => void;
  preview: PromptPreview | null;
  title?: string;
}) {
  const [tab, setTab] = useState<'layers' | 'messages'>('layers');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const toast = useStore((state) => state.toast);

  const copyAll = async () => {
    if (!preview) return;
    const text = preview.messages.map((message) => `### ${message.role}\n${message.content}`).join('\n\n');
    await api.app.copyText(text);
    setCopied(true);
    toast('已复制完整请求消息', 'success');
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <ModalShell open={open && Boolean(preview)} onClose={onClose} width={1180} className="preview-modal">
      {preview ? (
        <>
          <header className="modal-head preview-head">
            <div>
              <span className="modal-eyebrow">EXACT REQUEST PREVIEW</span>
              <h2>{title}</h2>
              <p>
                {preview.presetName} · {preview.modelName} · {preview.messages.length} 条消息
                {preview.ooc ? ' · OOC 轮次' : ''}
              </p>
            </div>
            <div className="preview-head-actions">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => void copyAll()}>
                {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? '已复制' : '复制全部'}
              </button>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
                <X size={17} />
              </button>
            </div>
          </header>

          <div className="preview-stats">
            <div className="preview-stat">
              <span>提示词</span>
              <strong>{preview.totalTokens.toLocaleString()} tok</strong>
            </div>
            <div className="preview-stat">
              <span>上下文</span>
              <strong>
                {preview.contextLength.toLocaleString()} tok · {preview.contextPercent}%
              </strong>
            </div>
            <div className="preview-stat">
              <span>输出预留</span>
              <strong>{preview.estimatedOutputTokens.toLocaleString()} tok</strong>
            </div>
            <div className="preview-stat">
              <span>世界书命中</span>
              <strong>{preview.worldbookHits.length} 条</strong>
            </div>
            <div className="preview-context-bar">
              <span style={{ width: `${Math.min(100, preview.contextPercent)}%` }} />
            </div>
          </div>

          <div className="preview-tabs">
            <button type="button" className={cn(tab === 'layers' && 'is-active')} onClick={() => setTab('layers')}>
              <Layers size={13} /> 分层视图
            </button>
            <button type="button" className={cn(tab === 'messages' && 'is-active')} onClick={() => setTab('messages')}>
              <MessageSquare size={13} /> 最终消息
            </button>
            <div className="preview-tabs-note">
              {tab === 'layers'
                ? '按注入顺序排列；点击任意层查看原文。'
                : '以下内容与实际发送到模型的 messages 完全一致。'}
            </div>
          </div>

          <div className="preview-body">
            {tab === 'layers' ? (
              <div className="preview-layers">
                {preview.blocks
                  .filter((block) => block.content || block.enabled)
                  .map((block) => (
                    <div className={cn('preview-layer', !block.enabled && 'is-disabled')} key={block.id}>
                      <button
                        type="button"
                        className="preview-layer-head"
                        onClick={() => setExpanded(expanded === block.id ? null : block.id)}
                      >
                        <span className={cn('layer-kind-dot', `kind-${block.kind}`)} />
                        <span className="preview-layer-name">{block.label}</span>
                        <Badge tone={block.enabled ? 'neutral' : 'warn'}>{block.enabled ? block.kind : '关闭'}</Badge>
                        <span className="preview-layer-tokens">{block.tokens.toLocaleString()} tok</span>
                        <span className="preview-layer-chevron">{expanded === block.id ? '−' : '+'}</span>
                      </button>
                      {expanded === block.id || (block.tokens > 0 && block.kind === 'input') ? (
                        <pre className="preview-layer-content">{block.content || '（空）'}</pre>
                      ) : (
                        <p className="preview-layer-preview">{truncate(block.content.replace(/\s+/g, ' '), 150) || '（空层）'}</p>
                      )}
                    </div>
                  ))}
                {preview.worldbookHits.length ? (
                  <div className="preview-hits">
                    <h4>本次命中的世界书条目</h4>
                    {preview.worldbookHits.map((entry) => (
                      <div className="preview-hit" key={entry.id}>
                        <span>{entry.keywords.join(', ')}</span>
                        <p>{truncate(entry.content, 110)}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="preview-messages">
                {preview.messages.map((message, index) => (
                  <div className={cn('preview-message', `role-${message.role}`)} key={index}>
                    <div className="preview-message-role">
                      <span>{ROLE_LABELS[message.role] ?? message.role}</span>
                      <span>#{index + 1}</span>
                      <button
                        type="button"
                        className="text-btn"
                        onClick={() => {
                          void api.app.copyText(message.content);
                          toast('已复制这条消息', 'success');
                        }}
                      >
                        <Copy size={11} /> 复制
                      </button>
                    </div>
                    <pre>{message.content}</pre>
                  </div>
                ))}
              </div>
            )}
          </div>

          <footer className="preview-foot">
            <span>这是主进程实际组装的请求体，预览与发送共用同一个构建函数。</span>
            <span>组装于 {new Date(preview.assembledAt).toLocaleTimeString()}</span>
          </footer>
        </>
      ) : null}
    </ModalShell>
  );
}
