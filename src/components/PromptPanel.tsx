import {
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  Copy,
  Expand,
  Layers,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { PromptPreview } from '@shared/types';
import { useStore } from '@/store/useStore';
import { api } from '@/lib/bridge';
import { Badge, IconButton, Segmented, Spinner } from './ui';
import { Select } from './Select';
import { PromptPreviewModal } from './PromptPreviewModal';
import { cn, formatRelative, truncate } from '@/lib/utils';

type Kind = 'roleplay' | 'state' | 'memory';

export function PromptPanel() {
  const bundle = useStore((state) => state.bundle);
  const presets = useStore((state) => state.presets);
  const composer = useStore((state) => state.composer);
  const settings = useStore((state) => state.settings);
  const updateChat = useStore((state) => state.updateChat);
  const updateSettings = useStore((state) => state.updateSettings);
  const openModal = useStore((state) => state.openModal);
  const duplicatePreset = useStore((state) => state.duplicatePreset);
  const resetPreset = useStore((state) => state.resetPreset);
  const requestConfirm = useStore((state) => state.requestConfirm);
  const toast = useStore((state) => state.toast);
  const setRightTab = useStore((state) => state.setRightTab);
  const [kind, setKind] = useState<Kind>('roleplay');
  const [preview, setPreview] = useState<PromptPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [fullOpen, setFullOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const preset = bundle?.preset ?? presets.find((item) => item.id === settings.activePresetId) ?? null;

  useEffect(() => {
    if (!bundle) return;
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      void api.chats
        .preview({
          chatId: bundle.chat.id,
          content: composer.content.trim() || undefined,
          ooc: composer.ooc,
          tempInstruction: composer.tempInstruction.trim() || undefined,
          kind,
        })
        .then((result) => {
          if (cancelled) return;
          setPreview(result);
          setError(null);
        })
        .catch((cause: unknown) => {
          if (cancelled) return;
          setError(cause instanceof Error ? cause.message : String(cause));
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    bundle?.chat.id,
    bundle?.preset?.updatedAt,
    bundle?.chat.updatedAt,
    composer.content,
    composer.ooc,
    composer.tempInstruction,
    kind,
    settings.contentMode,
    refreshKey,
  ]);

  const presetOptions = useMemo(() => presets.map((item) => ({ value: item.id, label: item.name })), [presets]);

  if (!bundle) return <div className="pane-empty">选择一个会话后，这里会显示精确提示词预览。</div>;

  const copySystem = async () => {
    if (!preview) return;
    await api.app.copyText(preview.systemPrompt);
    toast('已复制系统提示词', 'success');
  };

  return (
    <div className="pane prompt-pane">
      <div className="pane-title-row">
        <div>
          <span className="pane-eyebrow">PROMPT INSPECTOR</span>
          <h3>提示词</h3>
        </div>
        <div className="pane-title-actions">
          <IconButton label="刷新预览" onClick={() => setRefreshKey((value) => value + 1)}>
            <RefreshCw size={13} className={cn(loading && 'spin')} />
          </IconButton>
          <IconButton label="打开完整编辑器" onClick={() => openModal({ type: 'settings', tab: 'prompts' })}>
            <SlidersHorizontal size={13} />
          </IconButton>
        </div>
      </div>

      <div className="prompt-kind-tabs">
        <Segmented
          value={kind}
          options={[
            { value: 'roleplay', label: '正文' },
            { value: 'state', label: '状态请求' },
            { value: 'memory', label: '记忆请求' },
          ]}
          onChange={setKind}
        />
      </div>

      <div className="prompt-preset-row">
        <span>当前预设</span>
        <div className="prompt-preset-control">
          <Select
            value={bundle.chat.presetId ?? preset?.id ?? ''}
            onChange={(value) => void updateChat({ presetId: value })}
            options={presetOptions}
          />
          <Badge tone={preset?.target === 'deepseek' ? 'violet' : 'neutral'}>{preset?.target ?? 'custom'}</Badge>
        </div>
      </div>

      <div className="prompt-stats-row">
        <div className="prompt-stat">
          <span>注入 tokens</span>
          <strong>{preview ? preview.totalTokens.toLocaleString() : '—'}</strong>
        </div>
        <div className="prompt-stat">
          <span>上下文占用</span>
          <strong>{preview ? `${preview.contextPercent}%` : '—'}</strong>
        </div>
        <div className="prompt-stat">
          <span>世界书命中</span>
          <strong>{preview ? preview.worldbookHits.length : '—'}</strong>
        </div>
      </div>
      <div className="prompt-usage-bar">
        <span style={{ width: `${Math.min(100, preview?.contextPercent ?? 0)}%` }} />
      </div>

      <div className="prompt-flags">
        <button
          type="button"
          className={cn('flag-toggle', composer.ooc && 'is-on')}
          onClick={() => useStore.getState().setComposer({ ooc: !composer.ooc })}
        >
          OOC {composer.ooc ? '开' : '关'}
        </button>
        <span className="prompt-flag-note">
          {composer.content.trim() ? `包含当前草稿 ${truncate(composer.content.trim(), 18)}` : '尚未输入，预览当前上下文'}
        </span>
      </div>

      {error ? (
        <div className="prompt-error">
          <AlertTriangle size={14} />
          <span>{error}</span>
          <button type="button" className="text-btn" onClick={() => setRefreshKey((value) => value + 1)}>
            重试
          </button>
        </div>
      ) : null}

      <div className="prompt-block-list">
        {loading && !preview ? (
          <div className="pane-loading">
            <Spinner size={16} /> 正在组装提示词…
          </div>
        ) : null}
        {preview?.blocks.map((block) => (
          <div className={cn('prompt-block', !block.enabled && 'is-disabled')} key={block.id}>
            <button
              type="button"
              className="prompt-block-head"
              onClick={() => setExpanded(expanded === block.id ? null : block.id)}
            >
              <span className={cn('layer-kind-dot', `kind-${block.kind}`)} />
              <span className="prompt-block-name">{block.label}</span>
              <span className="prompt-block-kind">{block.kind}</span>
              <span className="prompt-block-tokens">{block.tokens} tok</span>
              <ChevronDown size={12} className={cn('prompt-block-chevron', expanded === block.id && 'is-open')} />
            </button>
            {expanded === block.id ? (
              <div className="prompt-block-content">
                <pre>{block.content || '（本层没有内容）'}</pre>
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => {
                    void api.app.copyText(block.content);
                    toast('已复制该层内容', 'success');
                  }}
                >
                  <Copy size={11} /> 复制本层
                </button>
              </div>
            ) : (
              <p className="prompt-block-preview">{truncate(block.content.replace(/\s+/g, ' '), 88) || '（空层）'}</p>
            )}
          </div>
        ))}
      </div>

      {preview?.worldbookHits.length ? (
        <div className="prompt-hit-card">
          <div className="prompt-hit-head">
            <Sparkles size={12} /> 本次命中的世界书
          </div>
          {preview.worldbookHits.map((entry) => (
            <div className="prompt-hit-row" key={entry.id}>
              <span>{entry.keywords.slice(0, 3).join(' / ')}</span>
              <Badge tone="neutral">P{entry.priority}</Badge>
            </div>
          ))}
          <button type="button" className="text-btn" onClick={() => setRightTab('world')}>
            查看世界书 <ArrowUpRight size={11} />
          </button>
        </div>
      ) : null}

      <div className="prompt-actions-row">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setFullOpen(true)} disabled={!preview}>
          <Expand size={12} /> 精确预览
        </button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => void copySystem()}>
          <Copy size={12} /> 系统提示
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => openModal({ type: 'settings', tab: 'prompts' })}
        >
          <Layers size={12} /> 编辑层
        </button>
      </div>

      <div className="prompt-preset-actions">
        <button
          type="button"
          className="text-btn"
          onClick={async () => {
            if (!preset) return;
            const copy = await duplicatePreset(preset.id, `${preset.name} 副本`);
            if (copy) await updateChat({ presetId: copy.id });
          }}
        >
          <Copy size={11} /> 复制预设
        </button>
        <button
          type="button"
          className="text-btn"
          onClick={() =>
            requestConfirm({
              title: '恢复默认预设？',
              message: '当前预设中所有自定义的层、顺序与模板都会被默认内容覆盖。',
              confirmLabel: '恢复默认',
              danger: true,
              action: async () => {
                if (!preset) return;
                await resetPreset(preset.id);
                setRefreshKey((value) => value + 1);
              },
            })
          }
        >
          <RefreshCw size={11} /> 恢复默认
        </button>
        <span className="prompt-updated">
          {preset ? `更新于 ${formatRelative(preset.updatedAt)}` : ''}
        </span>
      </div>

      <div className="prompt-templates-card">
        <div className="prompt-templates-head">
          <Wand2 size={12} /> 独立请求模板
        </div>
        <div className="prompt-template-row">
          <span>状态更新</span>
          <button
            type="button"
            className="text-btn"
            onClick={() => openModal({ type: 'settings', tab: 'prompts' })}
          >
            编辑
          </button>
        </div>
        <div className="prompt-template-row">
          <span>记忆摘要 / 提取</span>
          <button
            type="button"
            className="text-btn"
            onClick={() => openModal({ type: 'settings', tab: 'prompts' })}
          >
            编辑
          </button>
        </div>
        <p>状态与记忆请求使用独立模板，不会混入正文历史，也不会写入聊天记录。</p>
      </div>

      <PromptPreviewModal
        open={fullOpen}
        onClose={() => setFullOpen(false)}
        preview={preview}
        title={kind === 'roleplay' ? '正文请求' : kind === 'state' ? '状态更新请求' : '记忆更新请求'}
      />
    </div>
  );
}
