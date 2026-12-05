import { BookOpen, Globe2, Pencil, Plus, Sparkles, Upload } from 'lucide-react';
import { useEffect } from 'react';
import { useStore } from '@/store/useStore';
import { POSITION_LABELS } from '@shared/constants';
import { Avatar, Badge, Switch } from './ui';
import { Select } from './Select';
import { cn, stringifyKeywords } from '@/lib/utils';

export function WorldPane() {
  const bundle = useStore((state) => state.bundle);
  const worldbooks = useStore((state) => state.worldbooks);
  const worldbooksFull = useStore((state) => state.worldbooksFull);
  const loadWorldbook = useStore((state) => state.loadWorldbook);
  const bindWorldbook = useStore((state) => state.bindWorldbook);
  const saveWorldbookEntry = useStore((state) => state.saveWorldbookEntry);
  const openModal = useStore((state) => state.openModal);
  const importWorldbook = useStore((state) => state.importWorldbook);
  const saveWorldbook = useStore((state) => state.saveWorldbook);

  const bookId = bundle?.character.worldbookId ?? null;
  const book = bookId ? worldbooksFull[bookId] : null;

  useEffect(() => {
    if (bookId) void loadWorldbook(bookId);
  }, [bookId, loadWorldbook]);

  if (!bundle) return <div className="pane-empty">选择一个会话后，这里会显示角色绑定的世界书。</div>;

  return (
    <div className="pane world-pane">
      <div className="pane-title-row">
        <div>
          <span className="pane-eyebrow">LOREBOOK</span>
          <h3>世界书</h3>
        </div>
        <div className="pane-title-actions">
          <button type="button" className="text-btn" onClick={() => void importWorldbook()}>
            <Upload size={12} /> 导入
          </button>
          <button
            type="button"
            className="text-btn"
            onClick={async () => {
              const created = await saveWorldbook({ name: '新世界书', description: '' });
              if (created) {
                await bindWorldbook(bundle.character.id, created.id);
                openModal({ type: 'worldbook', worldbookId: created.id });
              }
            }}
          >
            <Plus size={12} /> 新建
          </button>
        </div>
      </div>

      <div className="world-select-row">
        <span>绑定到当前角色</span>
        <Select
          size="sm"
          value={bookId ?? ''}
          onChange={(value) => void bindWorldbook(bundle.character.id, value || null)}
          options={[
            { value: '', label: '不绑定世界书' },
            ...worldbooks.map((item) => ({
              value: item.id,
              label: `${item.name}（${item.entryCount} 条）`,
            })),
          ]}
        />
      </div>

      {book ? (
        <>
          <div className="world-summary">
            <span className="world-summary-icon">
              <Globe2 size={20} />
            </span>
            <div>
              <h4>{book.name}</h4>
              <p>{book.description || '没有描述。世界书条目只在关键词命中时注入。'}</p>
              <div className="world-summary-meta">
                <Badge tone="violet">{book.entries.length} 条目</Badge>
                <Badge tone="neutral">{book.entries.filter((entry) => entry.enabled).length} 启用</Badge>
                <Badge tone="neutral">{book.entries.filter((entry) => entry.constant).length} 常驻</Badge>
                {book.source === 'sillytavern' ? <Badge tone="ok">SillyTavern</Badge> : null}
              </div>
            </div>
          </div>
          <div className="pane-action-row">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => openModal({ type: 'worldbook', worldbookId: book.id })}>
              <Pencil size={12} /> 管理条目
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => openModal({ type: 'worldbook', worldbookId: book.id })}
            >
              <Plus size={12} /> 添加条目
            </button>
          </div>

          <div className="world-entry-list">
            {book.entries.map((entry) => (
              <div className={cn('world-entry', !entry.enabled && 'is-disabled')} key={entry.id}>
                <div className="world-entry-head">
                  <span className="world-entry-keywords">{entry.keywords.length ? stringifyKeywords(entry.keywords) : '无关键词'}</span>
                  <div className="world-entry-flags">
                    {entry.constant ? <Badge tone="ok">常驻</Badge> : null}
                    <Badge tone="neutral">P{entry.priority}</Badge>
                    <Switch
                      checked={entry.enabled}
                      label="启用条目"
                      onChange={(value) =>
                        void saveWorldbookEntry(book.id, {
                          id: entry.id,
                          keywords: entry.keywords,
                          secondaryKeywords: entry.secondaryKeywords,
                          priority: entry.priority,
                          position: entry.position,
                          constant: entry.constant,
                          content: entry.content,
                          enabled: value,
                          order: entry.order,
                          caseSensitive: entry.caseSensitive,
                        })
                      }
                    />
                  </div>
                </div>
                <p className="world-entry-content">{entry.content}</p>
                <div className="world-entry-foot">
                  <span>{POSITION_LABELS[entry.position] ?? entry.position}</span>
                  <button type="button" className="text-btn" onClick={() => openModal({ type: 'worldbook', worldbookId: book.id })}>
                    编辑
                  </button>
                </div>
              </div>
            ))}
            {!book.entries.length ? (
              <div className="pane-empty is-inline">
                <BookOpen size={18} />
                <p>世界书还没有条目。</p>
              </div>
            ) : null}
          </div>
          <p className="pane-footer-note">
            <Sparkles size={12} /> 每次请求只注入命中的前 {bundle.preset?.maxWorldEntries ?? 5} 条，可在提示词预览中高亮检查。
          </p>
        </>
      ) : (
        <div className="world-empty-card">
          <BookOpen size={26} />
          <h4>还没有绑定世界书</h4>
          <p>世界书用于保存地点、组织、历史等设定。只有关键词命中的条目会进入本次提示词，避免上下文被稀释。</p>
          <div className="pane-action-row">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void importWorldbook()}>
              <Upload size={12} /> 导入 ST 世界书
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={async () => {
                const created = await saveWorldbook({ name: '新世界书', description: '' });
                if (created) {
                  await bindWorldbook(bundle.character.id, created.id);
                  openModal({ type: 'worldbook', worldbookId: created.id });
                }
              }}
            >
              <Plus size={12} /> 新建
            </button>
          </div>
        </div>
      )}

      <div className="pane-persona-mini">
        <Avatar name={bundle.persona?.name ?? '用户'} size={26} />
        <div>
          <strong>{bundle.persona?.name ?? '未设置用户人设'}</strong>
          <span>{bundle.persona?.identity || '在用户人设中填写你的身份与关系'}</span>
        </div>
      </div>
    </div>
  );
}
