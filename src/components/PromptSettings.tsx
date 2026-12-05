import {
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  GripVertical,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PromptBlock, PromptPreset, PromptPreview, PromptTemplates } from '@shared/types';
import { useStore } from '@/store/useStore';
import { api } from '@/lib/bridge';
import { Badge, Switch } from './ui';
import { Select } from './Select';
import { PromptPreviewModal } from './PromptPreviewModal';
import { cn, uid } from '@/lib/utils';

const BLOCK_KIND_LABELS: Record<string, string> = {
  text: '文本',
  worldbook: '世界书',
  state: '状态',
  memory: '记忆',
  history: '历史',
  input: '输入',
};

const TEMPLATE_FIELDS: Array<{ key: keyof PromptTemplates; label: string; hint: string }> = [
  { key: 'stateUpdate', label: '状态更新请求', hint: '独立请求，输出 JSON 状态' },
  { key: 'memorySummary', label: '记忆摘要', hint: '把旧对话压缩为摘要' },
  { key: 'memoryExtract', label: '记忆提取', hint: '提取事实、关系与未解线索' },
  { key: 'ooc', label: 'OOC 提示', hint: '暂停扮演时的系统约束' },
  { key: 'continue', label: '继续生成', hint: '接着最后一句写下去' },
  { key: 'regenerate', label: '重新生成', hint: '换一个方向重写' },
  { key: 'greeting', label: '开场提示', hint: '首轮回复的额外要求' },
  { key: 'title', label: '会话标题', hint: '自动命名会话' },
];

function clone(preset: PromptPreset): PromptPreset {
  return {
    ...preset,
    blocks: preset.blocks.map((block) => ({ ...block })),
    templates: { ...preset.templates },
  };
}

export function PromptSettings() {
  const presets = useStore((state) => state.presets);
  const settings = useStore((state) => state.settings);
  const bundle = useStore((state) => state.bundle);
  const savePreset = useStore((state) => state.savePreset);
  const resetPreset = useStore((state) => state.resetPreset);
  const duplicatePreset = useStore((state) => state.duplicatePreset);
  const requestConfirm = useStore((state) => state.requestConfirm);
  const toast = useStore((state) => state.toast);
  const setActivePreset = useStore((state) => state.setActivePreset);
  const [draft, setDraft] = useState<PromptPreset | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [tab, setTab] = useState<'blocks' | 'templates'>('blocks');
  const [dirty, setDirty] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PromptPreview | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewing, setPreviewing] = useState(false);

  useEffect(() => {
    if (draft) return;
    const initial =
      presets.find((preset) => preset.id === bundle?.chat.presetId) ??
      presets.find((preset) => preset.id === settings.activePresetId) ??
      presets[0];
    if (initial) {
      setDraft(clone(initial));
      setExpanded(initial.blocks[0]?.id ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presets.length]);

  if (!draft) return <div className="settings-empty">还没有提示词预设。</div>;

  const patch = (value: Partial<PromptPreset>) => {
    setDraft((current) => (current ? { ...current, ...value } : current));
    setDirty(true);
  };

  const patchBlock = (id: string, value: Partial<PromptBlock>) => {
    patch({ blocks: draft.blocks.map((block) => (block.id === id ? { ...block, ...value } : block)) });
  };

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draft.blocks.length) return;
    const blocks = [...draft.blocks];
    [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
    patch({ blocks });
  };

  const dropOn = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    const blocks = [...draft.blocks];
    const from = blocks.findIndex((block) => block.id === dragId);
    const to = blocks.findIndex((block) => block.id === targetId);
    if (from < 0 || to < 0) return;
    const [moved] = blocks.splice(from, 1);
    blocks.splice(to, 0, moved);
    patch({ blocks });
    setDragId(null);
  };

  const save = async (silent = false) => {
    const normalized: PromptPreset = {
      ...draft,
      blocks: draft.blocks.map((block, index) => ({ ...block, order: index * 10 })),
    };
    const saved = await savePreset(normalized);
    if (saved) {
      setDraft(clone(saved));
      setDirty(false);
      if (!silent) toast('提示词预设已保存', 'success');
    }
    return saved;
  };

  const doPreview = async () => {
    if (!bundle) {
      toast('先打开一个会话，才能预览实际请求', 'info');
      return;
    }
    setPreviewing(true);
    try {
      if (dirty) await save(true);
      if (bundle.chat.presetId !== draft.id) {
        await useStore.getState().updateChat({ presetId: draft.id });
      }
      const result = await api.chats.preview({
        chatId: bundle.chat.id,
        content: useStore.getState().composer.content.trim() || undefined,
        ooc: useStore.getState().composer.ooc,
      });
      setPreview(result);
      setPreviewOpen(true);
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setPreviewing(false);
    }
  };

  const select = (preset: PromptPreset) => {
    if (dirty) {
      requestConfirm({
        title: '放弃未保存的修改？',
        message: '当前预设的修改还没有保存。',
        confirmLabel: '放弃修改',
        danger: true,
        action: () => {
          setDraft(clone(preset));
          setDirty(false);
          setExpanded(preset.blocks[0]?.id ?? null);
        },
      });
      return;
    }
    setDraft(clone(preset));
    setExpanded(preset.blocks[0]?.id ?? null);
  };

  const addBlock = () => {
    const block: PromptBlock = {
      id: uid('block'),
      label: '自定义层',
      description: '自定义文本层',
      role: 'system',
      enabled: true,
      order: draft.blocks.length * 10,
      kind: 'text',
      template: '',
    };
    patch({ blocks: [...draft.blocks, block] });
    setExpanded(block.id);
  };

  return (
    <div className="prompt-settings">
      <aside className="prompt-preset-list">
        <div className="models-list-head">
          <span>提示词预设</span>
          <button
            type="button"
            className="icon-btn"
            title="复制当前预设"
            onClick={async () => {
              const copy = await duplicatePreset(draft.id, `${draft.name} 副本`);
              if (copy) {
                setDraft(clone(copy));
                setDirty(false);
              }
            }}
          >
            <Copy size={14} />
          </button>
        </div>
        <div className="prompt-preset-scroll">
          {presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={cn('prompt-preset-item', draft.id === preset.id && 'is-active')}
              onClick={() => select(preset)}
            >
              <span className="prompt-preset-icon">
                <Layers size={15} />
              </span>
              <div>
                <strong>{preset.name}</strong>
                <span>{preset.blocks.filter((block) => block.enabled).length} 层 · {preset.target}</span>
              </div>
              {settings.activePresetId === preset.id ? <Badge tone="accent">全局</Badge> : null}
            </button>
          ))}
        </div>
        <div className="prompt-preset-list-foot">
          <p>预设随会话保存，不会影响其他时间线。</p>
          {settings.activePresetId !== draft.id ? (
            <button
              type="button"
              className="text-btn"
              onClick={async () => {
                await setActivePreset(draft.id);
                toast('已设为全局默认预设', 'success');
              }}
            >
              设为全局默认
            </button>
          ) : null}
        </div>
      </aside>

      <div className="prompt-editor">
        <div className="prompt-editor-head">
          <div className="prompt-editor-title">
            <input className="prompt-name-input" value={draft.name} onChange={(event) => patch({ name: event.target.value })} />
            <input
              className="prompt-desc-input"
              value={draft.description}
              onChange={(event) => patch({ description: event.target.value })}
              placeholder="描述这个预设适合的模型与玩法…"
            />
          </div>
          <div className="prompt-editor-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void doPreview()} disabled={previewing}>
              <Eye size={13} /> {previewing ? '组装中…' : '预览'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void save()} disabled={!dirty}>
              <Save size={13} /> 保存预设
            </button>
          </div>
        </div>

        <div className="prompt-meta-row">
          <div className="field">
            <span className="field-label">目标模型</span>
            <Select
              value={draft.target}
              onChange={(target) => patch({ target })}
              options={[
                { value: 'deepseek', label: 'DeepSeek / 大上下文' },
                { value: 'ollama', label: 'Ollama / 本地小模型' },
                { value: 'custom', label: '自定义' },
              ]}
            />
          </div>
          <label className="field">
            <span className="field-label">世界书最多注入</span>
            <input
              type="number"
              min={0}
              max={20}
              value={draft.maxWorldEntries}
              onChange={(event) => patch({ maxWorldEntries: Math.max(0, Math.min(20, Number(event.target.value) || 0)) })}
            />
          </label>
          <div className="prompt-meta-stat">
            <span>启用层</span>
            <strong>{draft.blocks.filter((block) => block.enabled).length} / {draft.blocks.length}</strong>
          </div>
          <div className="prompt-meta-stat">
            <span>模板</span>
            <strong>{Object.keys(draft.templates).length} 个</strong>
          </div>
          {dirty ? <Badge tone="warn">未保存</Badge> : <Badge tone="ok">已保存</Badge>}
        </div>

        <div className="prompt-editor-tabs">
          <button type="button" className={cn(tab === 'blocks' && 'is-active')} onClick={() => setTab('blocks')}>
            <Layers size={13} /> 提示词层
          </button>
          <button type="button" className={cn(tab === 'templates' && 'is-active')} onClick={() => setTab('templates')}>
            <Sparkles size={13} /> 独立请求模板
          </button>
          <div className="prompt-editor-tabs-note">
            {tab === 'blocks' ? '拖动排序，或使用上下箭头。顺序即注入顺序。' : '这些模板不会进入正文历史。'}
          </div>
        </div>

        <div className="prompt-editor-scroll">
          {tab === 'blocks' ? (
            <div className="block-list">
              {draft.blocks.map((block, index) => (
                <div
                  className={cn('block-card', !block.enabled && 'is-disabled', expanded === block.id && 'is-open')}
                  key={block.id}
                  draggable
                  onDragStart={() => setDragId(block.id)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => dropOn(block.id)}
                >
                  <div className="block-card-head">
                    <span className="block-drag" title="拖动排序">
                      <GripVertical size={14} />
                    </span>
                    <span className={cn('layer-kind-dot', `kind-${block.kind}`)} />
                    <button type="button" className="block-card-title" onClick={() => setExpanded(expanded === block.id ? null : block.id)}>
                      <strong>{block.label}</strong>
                      <span>{BLOCK_KIND_LABELS[block.kind] ?? block.kind} · {block.template.length} 字符</span>
                    </button>
                    <div className="block-card-controls">
                      <button type="button" className="tiny-icon" onClick={() => move(index, -1)} disabled={index === 0} title="上移">
                        <ChevronUp size={13} />
                      </button>
                      <button type="button" className="tiny-icon" onClick={() => move(index, 1)} disabled={index === draft.blocks.length - 1} title="下移">
                        <ChevronDown size={13} />
                      </button>
                      <Switch
                        checked={block.enabled}
                        label={`启用 ${block.label}`}
                        onChange={(value) => patchBlock(block.id, { enabled: value })}
                      />
                      {block.kind === 'text' && block.id.startsWith('block-') ? (
                        <button
                          type="button"
                          className="tiny-icon danger-hover"
                          title="删除自定义层"
                          onClick={() => patch({ blocks: draft.blocks.filter((item) => item.id !== block.id) })}
                        >
                          <Trash2 size={12} />
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {expanded === block.id ? (
                    <div className="block-card-body">
                      <div className="form-grid two">
                        <label className="field">
                          <span className="field-label">层名称</span>
                          <input value={block.label} onChange={(event) => patchBlock(block.id, { label: event.target.value })} />
                        </label>
                        <label className="field">
                          <span className="field-label">说明</span>
                          <input value={block.description ?? ''} onChange={(event) => patchBlock(block.id, { description: event.target.value })} />
                        </label>
                      </div>
                      <label className="field">
                        <span className="field-label">
                          模板内容
                          <span className="field-hint">
                            {block.kind === 'text'
                              ? '可使用 {{char}}、{{user}}、{{persona}}、{{state}}、{{memory}}、{{worldbook}} 等变量'
                              : '此层由主进程生成内容，模板可留空'}
                          </span>
                        </span>
                        <textarea
                          value={block.template}
                          onChange={(event) => patchBlock(block.id, { template: event.target.value })}
                          rows={7}
                          spellCheck={false}
                        />
                      </label>
                    </div>
                  ) : null}
                </div>
              ))}
              <button type="button" className="add-block-btn" onClick={addBlock}>
                <Plus size={13} /> 添加自定义文本层
              </button>
            </div>
          ) : (
            <div className="template-list">
              {TEMPLATE_FIELDS.map((field) => (
                <section className="template-card" key={field.key}>
                  <div className="template-card-head">
                    <div>
                      <strong>{field.label}</strong>
                      <span>{field.hint}</span>
                    </div>
                    <button
                      type="button"
                      className="text-btn"
                      onClick={() => {
                        void api.app.copyText(draft.templates[field.key]);
                        toast('模板已复制', 'success');
                      }}
                    >
                      <Copy size={11} /> 复制
                    </button>
                  </div>
                  <textarea
                    value={draft.templates[field.key]}
                    onChange={(event) => patch({ templates: { ...draft.templates, [field.key]: event.target.value } })}
                    rows={field.key === 'stateUpdate' || field.key === 'memoryExtract' ? 9 : 5}
                    spellCheck={false}
                  />
                </section>
              ))}
            </div>
          )}
        </div>

        <div className="prompt-editor-foot">
          <button
            type="button"
            className="text-btn"
            onClick={() =>
              requestConfirm({
                title: '恢复默认预设？',
                message: '当前预设的所有层、顺序与模板都会被默认内容覆盖。自定义层会丢失。',
                confirmLabel: '恢复默认',
                danger: true,
                action: async () => {
                  const reset = await resetPreset(draft.id);
                  if (reset) {
                    setDraft(clone(reset));
                    setDirty(false);
                  }
                },
              })
            }
          >
            <RefreshCw size={11} /> 恢复默认
          </button>
          <span className="prompt-editor-foot-note">保存后，下一次请求立即使用新预设。</span>
        </div>
      </div>

      <PromptPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} preview={preview} />
    </div>
  );
}
