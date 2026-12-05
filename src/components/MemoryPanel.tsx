import {
  Brain,
  Check,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Memory, MemoryDraft, MemoryKind } from '@shared/types';
import { MEMORY_KIND_LABELS } from '@shared/constants';
import { useStore } from '@/store/useStore';
import { Badge, Switch } from './ui';
import { Select } from './Select';
import { cn, formatRelative, truncate } from '@/lib/utils';

type Filter = 'all' | MemoryKind | 'pinned';

const KINDS: MemoryKind[] = ['summary', 'long', 'pinned', 'thread'];

function emptyDraft(): MemoryDraft {
  return { kind: 'long', content: '', importance: 3, pinned: false };
}

export function MemoryPanel() {
  const bundle = useStore((state) => state.bundle);
  const settings = useStore((state) => state.settings);
  const updateSettings = useStore((state) => state.updateSettings);
  const saveMemory = useStore((state) => state.saveMemory);
  const deleteMemory = useStore((state) => state.deleteMemory);
  const toggleMemoryPin = useStore((state) => state.toggleMemoryPin);
  const updateMemoriesWithAI = useStore((state) => state.updateMemoriesWithAI);
  const requestConfirm = useStore((state) => state.requestConfirm);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<MemoryDraft | null>(null);
  const [pending, setPending] = useState<'summary' | 'extract' | 'both' | null>(null);

  const memories = bundle?.memories ?? [];
  const filtered = useMemo(() => {
    return memories
      .filter((memory) => {
        if (filter === 'all') return true;
        if (filter === 'pinned') return memory.pinned;
        return memory.kind === filter;
      })
      .filter((memory) => (query.trim() ? memory.content.toLowerCase().includes(query.trim().toLowerCase()) : true))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.importance - a.importance || b.updatedAt - a.updatedAt);
  }, [memories, filter, query]);

  if (!bundle) return <div className="pane-empty">选择一个会话后，这里会显示长期记忆。</div>;

  const runAI = async (mode: 'summary' | 'extract' | 'both') => {
    setPending(mode);
    try {
      await updateMemoriesWithAI(mode);
    } finally {
      setPending(null);
    }
  };

  const startEdit = (memory: Memory) => {
    setEditing({
      id: memory.id,
      kind: memory.kind,
      content: memory.content,
      importance: memory.importance,
      pinned: memory.pinned,
    });
  };

  return (
    <div className="pane memory-pane">
      <div className="pane-title-row">
        <div>
          <span className="pane-eyebrow">LONG-TERM MEMORY</span>
          <h3>记忆</h3>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing(emptyDraft())}>
          <Plus size={12} /> 新记忆
        </button>
      </div>

      <div className="memory-auto-card">
        <div className="memory-auto-head">
          <span className="memory-auto-icon">
            <Brain size={15} />
          </span>
          <div>
            <strong>自动记忆</strong>
            <span>独立请求，不阻塞正文流式输出</span>
          </div>
          <Switch
            checked={settings.autoSummary}
            label="自动记忆"
            onChange={(value) => void updateSettings({ autoSummary: value })}
          />
        </div>
        <div className="memory-auto-controls">
          <span>每</span>
          <input
            type="number"
            min={4}
            max={80}
            value={settings.autoSummaryEvery}
            onChange={(event) => void updateSettings({ autoSummaryEvery: Math.max(4, Math.min(80, Number(event.target.value) || 12)) })}
          />
          <span>轮整理一次</span>
          <div className="memory-ai-actions">
            <button type="button" className="btn btn-violet btn-sm" disabled={pending !== null} onClick={() => void runAI('both')}>
              {pending === 'both' ? <RefreshCw size={12} className="spin" /> : <Wand2 size={12} />}
              AI 更新
            </button>
            <button type="button" className="text-btn" disabled={pending !== null} onClick={() => void runAI('summary')}>
              {pending === 'summary' ? <RefreshCw size={11} className="spin" /> : <Sparkles size={11} />} 摘要
            </button>
            <button type="button" className="text-btn" disabled={pending !== null} onClick={() => void runAI('extract')}>
              {pending === 'extract' ? <RefreshCw size={11} className="spin" /> : <Sparkles size={11} />} 提取
            </button>
          </div>
        </div>
      </div>

      {editing ? (
        <div className="memory-editor">
          <div className="memory-editor-head">
            <span>{editing.id ? '编辑记忆' : '新建记忆'}</span>
            <button type="button" onClick={() => setEditing(null)}>
              <X size={13} />
            </button>
          </div>
          <div className="form-grid two">
            <div className="field">
              <span className="field-label">类型</span>
              <Select
                value={editing.kind}
                onChange={(kind) => setEditing({ ...editing, kind })}
                options={KINDS.map((kind) => ({ value: kind, label: MEMORY_KIND_LABELS[kind] }))}
              />
            </div>
            <label className="field">
              <span className="field-label">重要性</span>
              <input
                type="range"
                min={1}
                max={5}
                value={editing.importance}
                onChange={(event) => setEditing({ ...editing, importance: Number(event.target.value) })}
              />
            </label>
          </div>
          <label className="field">
            <span className="field-label">内容</span>
            <textarea
              value={editing.content}
              onChange={(event) => setEditing({ ...editing, content: event.target.value })}
              rows={4}
              placeholder="一条可以被之后剧情引用的事实、关系变化或未解线索…"
              autoFocus
            />
          </label>
          <div className="memory-editor-foot">
            <label className="inline-check">
              <input
                type="checkbox"
                checked={editing.pinned}
                onChange={(event) => setEditing({ ...editing, pinned: event.target.checked })}
              />
              固定记忆（每次注入）
            </label>
            <div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!editing.content.trim()}
                onClick={async () => {
                  await saveMemory(editing);
                  setEditing(null);
                }}
              >
                <Check size={12} /> 保存
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="memory-filter-row">
        <div className="chip-row">
          {(
            [
              ['all', '全部', memories.length],
              ['pinned', '固定', memories.filter((memory) => memory.pinned).length],
              ['summary', '摘要', memories.filter((memory) => memory.kind === 'summary').length],
              ['long', '事实', memories.filter((memory) => memory.kind === 'long').length],
              ['thread', '线索', memories.filter((memory) => memory.kind === 'thread').length],
            ] as Array<[Filter, string, number]>
          ).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              className={cn('filter-chip', filter === key && 'is-active')}
              onClick={() => setFilter(key)}
            >
              {label} <span>{count}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="drawer-search memory-search">
        <Search size={13} />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索记忆内容…" />
        {query ? (
          <button type="button" onClick={() => setQuery('')}>
            <X size={12} />
          </button>
        ) : null}
      </div>

      <div className="memory-list">
        {filtered.map((memory) => (
          <div className={cn('memory-card', memory.pinned && 'is-pinned')} key={memory.id}>
            <div className="memory-card-head">
              <Badge
                tone={memory.kind === 'summary' ? 'violet' : memory.kind === 'thread' ? 'warn' : memory.kind === 'pinned' ? 'accent' : 'neutral'}
              >
                {MEMORY_KIND_LABELS[memory.kind]}
              </Badge>
              <span className="memory-importance" title={`重要性 ${memory.importance}/5`}>
                {Array.from({ length: 5 }).map((_, index) => (
                  <i key={index} className={cn(index < memory.importance && 'is-on')} />
                ))}
              </span>
              <span className="memory-turn">T{memory.turn}</span>
              <div className="memory-card-actions">
                <button type="button" title={memory.pinned ? '取消固定' : '固定'} onClick={() => void toggleMemoryPin(memory.id)}>
                  {memory.pinned ? <PinOff size={12} /> : <Pin size={12} />}
                </button>
                <button
                  type="button"
                  title="删除"
                  onClick={() =>
                    requestConfirm({
                      title: '删除这条记忆？',
                      message: truncate(memory.content, 90),
                      confirmLabel: '删除记忆',
                      danger: true,
                      action: () => deleteMemory(memory.id),
                    })
                  }
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
            <p className="memory-content" onClick={() => startEdit(memory)}>
              {memory.content}
            </p>
            <div className="memory-card-foot">
              <span>{formatRelative(memory.updatedAt)}</span>
              <button type="button" className="text-btn" onClick={() => startEdit(memory)}>
                编辑
              </button>
            </div>
          </div>
        ))}
        {!filtered.length ? (
          <div className="pane-empty is-inline">
            <Brain size={18} />
            <p>{memories.length ? '没有匹配的记忆。' : '还没有长期记忆。开启自动记忆，或点击「AI 更新」。'}</p>
          </div>
        ) : null}
      </div>
      <p className="pane-footer-note">
        <Sparkles size={12} /> 固定记忆与高重要性记忆优先注入；在提示词预览中可以看到实际选中的记忆。
      </p>
    </div>
  );
}
