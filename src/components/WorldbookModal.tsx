import {
  BookOpen,
  Check,
  Download,
  Globe2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Worldbook, WorldbookEntry, WorldbookEntryDraft } from '@shared/types';
import { POSITION_LABELS } from '@shared/constants';
import { useStore } from '@/store/useStore';
import { estimateTokens } from '../../electron/tokens';
import { Badge, IconButton, ModalShell, Switch } from './ui';
import { Select } from './Select';
import { cn, splitKeywords, stringifyKeywords, truncate } from '@/lib/utils';

function entryToDraft(entry: WorldbookEntry): WorldbookEntryDraft {
  return {
    id: entry.id,
    keywords: [...entry.keywords],
    secondaryKeywords: [...entry.secondaryKeywords],
    priority: entry.priority,
    position: entry.position,
    constant: entry.constant,
    content: entry.content,
    enabled: entry.enabled,
    order: entry.order,
    caseSensitive: entry.caseSensitive,
  };
}

function newEntry(order: number): WorldbookEntryDraft {
  return {
    keywords: [],
    secondaryKeywords: [],
    priority: 50,
    position: 'before_char',
    constant: false,
    content: '',
    enabled: true,
    order,
    caseSensitive: false,
  };
}

export function WorldbookModal() {
  const modal = useStore((state) => state.modal);
  const closeModal = useStore((state) => state.closeModal);
  const worldbooksFull = useStore((state) => state.worldbooksFull);
  const loadWorldbook = useStore((state) => state.loadWorldbook);
  const saveWorldbook = useStore((state) => state.saveWorldbook);
  const saveWorldbookEntry = useStore((state) => state.saveWorldbookEntry);
  const deleteWorldbookEntry = useStore((state) => state.deleteWorldbookEntry);
  const exportWorldbook = useStore((state) => state.exportWorldbook);
  const requestConfirm = useStore((state) => state.requestConfirm);
  const toast = useStore((state) => state.toast);
  const [bookName, setBookName] = useState('');
  const [bookDescription, setBookDescription] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<WorldbookEntryDraft | null>(null);
  const [search, setSearch] = useState('');
  const [dirty, setDirty] = useState(false);
  const [bookDirty, setBookDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const open = modal?.type === 'worldbook';
  const bookId = modal?.type === 'worldbook' ? modal.worldbookId : undefined;
  const book: Worldbook | null = bookId ? worldbooksFull[bookId] ?? null : null;

  useEffect(() => {
    if (open && bookId) void loadWorldbook(bookId);
  }, [open, bookId, loadWorldbook]);

  useEffect(() => {
    if (!book) return;
    setBookName(book.name);
    setBookDescription(book.description);
    const first = book.entries[0] ?? null;
    setSelectedId(first?.id ?? null);
    setDraft(first ? entryToDraft(first) : null);
    setDirty(false);
    setBookDirty(false);
    // Reset only when switching books.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book?.id]);

  const filteredEntries = useMemo(() => {
    if (!book) return [];
    const query = search.trim().toLowerCase();
    return book.entries
      .filter((entry) => {
        if (!query) return true;
        return `${entry.keywords.join(' ')} ${entry.content}`.toLowerCase().includes(query);
      })
      .sort((a, b) => a.order - b.order || b.priority - a.priority);
  }, [book, search]);

  const tokens = draft ? estimateTokens(draft.content) : 0;

  const selectEntry = (entry: WorldbookEntry) => {
    if (dirty) {
      requestConfirm({
        title: '放弃当前条目的修改？',
        message: '当前条目有未保存的修改，切换后会丢失。',
        confirmLabel: '放弃修改',
        danger: true,
        action: () => {
          setSelectedId(entry.id);
          setDraft(entryToDraft(entry));
          setDirty(false);
        },
      });
      return;
    }
    setSelectedId(entry.id);
    setDraft(entryToDraft(entry));
  };

  const startNew = () => {
    if (dirty) {
      requestConfirm({
        title: '放弃当前条目的修改？',
        message: '当前条目有未保存的修改，新建后会丢失。',
        confirmLabel: '放弃修改',
        danger: true,
        action: () => {
          setSelectedId(null);
          setDraft(newEntry((book?.entries.length ?? 0) * 10 + 100));
          setDirty(false);
        },
      });
      return;
    }
    setSelectedId(null);
    setDraft(newEntry((book?.entries.length ?? 0) * 10 + 100));
  };

  const requestClose = () => {
    if (!dirty && !bookDirty) {
      closeModal();
      return;
    }
    requestConfirm({
      title: '放弃未保存的修改？',
      message: '世界书或条目的修改还没有保存。',
      confirmLabel: '放弃修改',
      danger: true,
      action: closeModal,
    });
  };

  const patch = (value: Partial<WorldbookEntryDraft>) => {
    setDraft((current) => (current ? { ...current, ...value } : current));
    setDirty(true);
  };

  const saveBookMeta = async () => {
    if (!book) return;
    await saveWorldbook({ id: book.id, name: bookName.trim() || '未命名世界书', description: bookDescription });
    setBookDirty(false);
  };

  const saveEntry = async () => {
    if (!book || !draft) return;
    if (!draft.content.trim()) {
      toast('条目内容不能为空', 'error');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveWorldbookEntry(book.id, draft);
      if (saved) {
        setSelectedId(saved.id);
        setDraft(entryToDraft(saved));
        setDirty(false);
        toast('条目已保存', 'success');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell open={open} onClose={requestClose} width={1120} className="worldbook-modal">
      {book ? (
        <>
          <header className="modal-head worldbook-head">
            <div className="worldbook-title-block">
              <span className="modal-eyebrow">LOREBOOK EDITOR</span>
              <div className="worldbook-title-row">
                <span className="worldbook-icon">
                  <Globe2 size={18} />
                </span>
                <input
                  className="worldbook-title-input"
                  value={bookName}
                  onChange={(event) => {
                    setBookName(event.target.value);
                    setBookDirty(true);
                  }}
                />
                {book.source === 'sillytavern' ? <Badge tone="violet">SillyTavern</Badge> : null}
              </div>
              <input
                className="worldbook-desc-input"
                value={bookDescription}
                onChange={(event) => {
                  setBookDescription(event.target.value);
                  setBookDirty(true);
                }}
                placeholder="一句话描述这个世界书…"
              />
            </div>
            <div className="worldbook-head-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void exportWorldbook(book.id)}>
                <Download size={13} /> 导出
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => void saveBookMeta()}>
                <Check size={13} /> 保存书名
              </button>
              <IconButton label="关闭" onClick={requestClose}>
                <X size={17} />
              </IconButton>
            </div>
          </header>

          <div className="worldbook-body">
            <aside className="worldbook-list">
              <div className="worldbook-list-head">
                <span>{book.entries.length} 个条目</span>
                <button type="button" className="text-btn" onClick={startNew}>
                  <Plus size={12} /> 新建
                </button>
              </div>
              <div className="drawer-search">
                <Search size={13} />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索关键词或内容…" />
                {search ? (
                  <button type="button" onClick={() => setSearch('')}>
                    <X size={12} />
                  </button>
                ) : null}
              </div>
              <div className="worldbook-list-scroll">
                {filteredEntries.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    className={cn('worldbook-list-item', selectedId === entry.id && 'is-active', !entry.enabled && 'is-disabled')}
                    onClick={() => selectEntry(entry)}
                  >
                    <div className="worldbook-list-title">
                      <span>{entry.keywords.length ? stringifyKeywords(entry.keywords) : entry.constant ? '常驻条目' : '无关键词'}</span>
                      {entry.constant ? <Badge tone="ok">常驻</Badge> : null}
                    </div>
                    <p>{truncate(entry.content.replace(/\s+/g, ' '), 64)}</p>
                    <div className="worldbook-list-meta">
                      <span>P{entry.priority}</span>
                      <span>{POSITION_LABELS[entry.position]}</span>
                      {!entry.enabled ? <span className="is-off">已关闭</span> : null}
                    </div>
                  </button>
                ))}
                {!filteredEntries.length ? <p className="drawer-empty">没有匹配条目。</p> : null}
              </div>
              <div className="worldbook-list-foot">
                <span>条目按 order 排序</span>
                <span>{book.entries.filter((entry) => entry.enabled).length} 启用</span>
              </div>
            </aside>

            <div className="worldbook-editor">
              {draft ? (
                <>
                  <div className="worldbook-editor-head">
                    <div>
                      <span className="pane-eyebrow">{selectedId ? 'EDIT ENTRY' : 'NEW ENTRY'}</span>
                      <h3>{selectedId ? '编辑条目' : '新建条目'}</h3>
                    </div>
                    <div className="worldbook-editor-actions">
                      {selectedId ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm danger-text"
                          onClick={() =>
                            requestConfirm({
                              title: '删除这个条目？',
                              message: truncate(draft.content, 90),
                              confirmLabel: '删除条目',
                              danger: true,
                              action: async () => {
                                await deleteWorldbookEntry(book.id, selectedId);
                                const refreshed = useStore.getState().worldbooksFull[book.id];
                                const next = refreshed?.entries[0] ?? null;
                                setSelectedId(next?.id ?? null);
                                setDraft(next ? entryToDraft(next) : null);
                                setDirty(false);
                              },
                            })
                          }
                        >
                          <Trash2 size={13} /> 删除
                        </button>
                      ) : null}
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => void saveEntry()} disabled={saving}>
                        <Check size={13} /> 保存条目
                      </button>
                    </div>
                  </div>

                  <div className="worldbook-editor-scroll">
                    <div className="entry-toggle-row">
                      <div>
                        <span>启用条目</span>
                        <small>关闭后不会参与命中</small>
                      </div>
                      <Switch checked={draft.enabled} label="启用条目" onChange={(value) => patch({ enabled: value })} />
                      <div className="entry-toggle-divider" />
                      <div>
                        <span>常驻注入</span>
                        <small>不依赖关键词，每次都注入</small>
                      </div>
                      <Switch checked={draft.constant} label="常驻注入" onChange={(value) => patch({ constant: value })} />
                    </div>

                    <div className="form-grid two">
                      <label className="field">
                        <span className="field-label">主关键词 <span className="field-hint">逗号分隔，任一命中</span></span>
                        <input
                          value={stringifyKeywords(draft.keywords)}
                          onChange={(event) => patch({ keywords: splitKeywords(event.target.value) })}
                          placeholder="档案室, 失踪案, 1998"
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">次关键词 <span className="field-hint">选填，需同时命中</span></span>
                        <input
                          value={stringifyKeywords(draft.secondaryKeywords)}
                          onChange={(event) => patch({ secondaryKeywords: splitKeywords(event.target.value) })}
                          placeholder="可选"
                        />
                      </label>
                    </div>

                    <label className="field">
                      <span className="field-label">
                        条目内容
                        <span className="field-hint">{tokens} tok</span>
                      </span>
                      <textarea
                        value={draft.content}
                        onChange={(event) => patch({ content: event.target.value })}
                        rows={10}
                        placeholder="只写模型需要知道的事实。用短段落，避免空泛形容。"
                      />
                    </label>

                    <div className="form-grid three">
                      <div className="field">
                        <span className="field-label">注入位置</span>
                        <Select
                          value={draft.position}
                          onChange={(position) => patch({ position })}
                          options={Object.entries(POSITION_LABELS).map(([value, label]) => ({
                            value: value as WorldbookEntryDraft['position'],
                            label: String(label),
                          }))}
                        />
                      </div>
                      <label className="field">
                        <span className="field-label">优先级 <span className="field-hint">0–100</span></span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={draft.priority}
                          onChange={(event) => patch({ priority: Math.max(0, Math.min(100, Number(event.target.value) || 0)) })}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">排序</span>
                        <input
                          type="number"
                          value={draft.order}
                          onChange={(event) => patch({ order: Number(event.target.value) || 0 })}
                        />
                      </label>
                    </div>

                    <label className="inline-check">
                      <input
                        type="checkbox"
                        checked={draft.caseSensitive}
                        onChange={(event) => patch({ caseSensitive: event.target.checked })}
                      />
                      关键词区分大小写
                    </label>

                    <div className="entry-tips">
                      <BookOpen size={13} />
                      <p>
                        每次请求最多注入预设中的条目数量上限。优先级高的条目先入选；在「提示词」面板可以查看本次命中的具体条目。
                      </p>
                    </div>
                  </div>
                </>
              ) : (
                <div className="worldbook-editor-empty">
                  <BookOpen size={30} />
                  <h3>选择一个条目</h3>
                  <p>或者新建条目，为这个世界添加地点、组织、历史或规则。</p>
                  <button type="button" className="btn btn-primary btn-sm" onClick={startNew}>
                    <Plus size={12} /> 新建条目
                  </button>
                </div>
              )}
            </div>
          </div>
          <footer className="worldbook-foot">
            <span>
              <Upload size={12} /> 导入 SillyTavern 世界书时会保留 position、priority 与关键词。
            </span>
            <span>{dirty || bookDirty ? '有未保存修改' : '所有修改已保存'}</span>
          </footer>
        </>
      ) : (
        <div className="modal-loading">
          <span className="loader-dot" /> 正在加载世界书…
        </div>
      )}
    </ModalShell>
  );
}
