import { AlertCircle, Check, Code2, Plus, RefreshCw, Save, Sparkles, Trash2, Wand2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { GameState, Quest, StateItem, Thread } from '@shared/types';
import { useStore } from '@/store/useStore';
import { Badge, Segmented, Switch } from './ui';
import { Select } from './Select';
import { cn, uid } from '@/lib/utils';

const clone = (state: GameState): GameState => JSON.parse(JSON.stringify(state)) as GameState;

type Mode = 'form' | 'json';

export function StatePanel() {
  const bundle = useStore((state) => state.bundle);
  const saveState = useStore((state) => state.saveState);
  const updateStateWithAI = useStore((state) => state.updateStateWithAI);
  const settings = useStore((state) => state.settings);
  const updateSettings = useStore((state) => state.updateSettings);
  const toast = useStore((state) => state.toast);
  const [mode, setMode] = useState<Mode>('form');
  const [draft, setDraft] = useState<GameState | null>(bundle ? clone(bundle.state) : null);
  const [jsonText, setJsonText] = useState(bundle ? JSON.stringify(bundle.state, null, 2) : '');
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const lastChatRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    if (!bundle) return;
    if (lastChatRef.current !== bundle.chat.id) {
      lastChatRef.current = bundle.chat.id;
      setDraft(clone(bundle.state));
      setJsonText(JSON.stringify(bundle.state, null, 2));
      setDirty(false);
      return;
    }
    if (!dirtyRef.current) {
      setDraft(clone(bundle.state));
      setJsonText(JSON.stringify(bundle.state, null, 2));
    }
  }, [bundle?.chat.id, bundle?.state]);

  if (!bundle || !draft) return <div className="pane-empty">选择一个会话后，这里会显示固定游戏状态。</div>;

  const patch = (value: Partial<GameState>) => {
    setDraft((current) => (current ? { ...current, ...value } : current));
    setDirty(true);
  };

  const updateQuest = (id: string, value: Partial<Quest>) => {
    patch({ quests: draft.quests.map((quest) => (quest.id === id ? { ...quest, ...value } : quest)) });
  };
  const updateItem = (index: number, value: Partial<StateItem>) => {
    const items = [...draft.items];
    items[index] = { ...items[index], ...value };
    patch({ items });
  };
  const updateThread = (id: string, value: Partial<Thread>) => {
    patch({ threads: draft.threads.map((thread) => (thread.id === id ? { ...thread, ...value } : thread)) });
  };

  const applyJson = () => {
    try {
      const parsed = JSON.parse(jsonText) as GameState;
      if (typeof parsed !== 'object' || !Array.isArray(parsed.present) || !Array.isArray(parsed.quests)) {
        throw new Error('缺少 present / quests 等必要字段');
      }
      setDraft(parsed);
      setDirty(true);
      toast('JSON 已应用，记得保存', 'success');
    } catch (error) {
      toast(`JSON 格式错误：${error instanceof Error ? error.message : String(error)}`, 'error');
    }
  };

  const save = async () => {
    await saveState({ ...draft, present: draft.present.filter(Boolean) });
    setDirty(false);
  };

  const aiUpdate = async () => {
    setPending(true);
    try {
      setDirty(false);
      await updateStateWithAI();
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="pane state-pane">
      <div className="pane-title-row">
        <div>
          <span className="pane-eyebrow">GAME STATE</span>
          <h3>固定状态</h3>
        </div>
        <div className="pane-title-actions">
          <Segmented
            value={mode}
            options={[
              { value: 'form', label: '表单' },
              { value: 'json', label: 'JSON' },
            ]}
            onChange={(next) => {
              setMode(next);
              if (next === 'json') setJsonText(JSON.stringify(draft, null, 2));
            }}
          />
        </div>
      </div>

      <div className="state-toolbar">
        <div className="state-auto">
          <Switch
            checked={settings.autoState}
            label="自动更新状态"
            onChange={(value) => void updateSettings({ autoState: value })}
          />
          <span>
            每轮回复后独立请求更新
            {settings.autoState ? <em>已开启</em> : <em className="is-off">关闭</em>}
          </span>
        </div>
        <button type="button" className="btn btn-violet btn-sm" disabled={pending} onClick={() => void aiUpdate()}>
          {pending ? <RefreshCw size={12} className="spin" /> : <Wand2 size={12} />}
          AI 更新
        </button>
      </div>

      {mode === 'json' ? (
        <div className="state-json">
          <textarea value={jsonText} onChange={(event) => setJsonText(event.target.value)} spellCheck={false} />
          <div className="state-json-actions">
            <span>
              <Code2 size={12} /> 严格 JSON，保存前会由主进程规范化
            </span>
            <button type="button" className="btn btn-outline btn-sm" onClick={applyJson}>
              应用 JSON
            </button>
          </div>
        </div>
      ) : (
        <div className="state-form">
          <div className="state-card">
            <div className="state-card-head">
              <span>场景</span>
              <Badge tone="neutral">即时</Badge>
            </div>
            <div className="form-grid two">
              <label className="field">
                <span className="field-label">时间</span>
                <input value={draft.time} onChange={(event) => patch({ time: event.target.value })} placeholder="深夜 23:40" />
              </label>
              <label className="field">
                <span className="field-label">地点</span>
                <input value={draft.location} onChange={(event) => patch({ location: event.target.value })} placeholder="旧城区档案室" />
              </label>
            </div>
            <label className="field">
              <span className="field-label">在场角色 <span className="field-hint">用、或逗号分隔</span></span>
              <input
                value={draft.present.join('、')}
                onChange={(event) =>
                  patch({
                    present: event.target.value.split(/[、,，]/).map((value) => value.trim()),
                  })
                }
                placeholder="艾拉·维斯珀、旅人"
              />
            </label>
            <div className="affection-row">
              <span className="field-label">好感度</span>
              <input
                type="range"
                min={0}
                max={100}
                value={draft.affection}
                onChange={(event) => patch({ affection: Number(event.target.value) })}
              />
              <input
                className="affection-number"
                type="number"
                min={0}
                max={100}
                value={draft.affection}
                onChange={(event) => patch({ affection: Math.max(0, Math.min(100, Number(event.target.value) || 0)) })}
              />
            </div>
          </div>

          <div className="state-card">
            <div className="state-card-head">
              <span>任务</span>
              <button
                type="button"
                className="text-btn"
                onClick={() => patch({ quests: [...draft.quests, { id: uid('quest'), title: '新任务', status: 'active' }] })}
              >
                <Plus size={12} /> 添加
              </button>
            </div>
            {draft.quests.map((quest) => (
              <div className="state-list-row" key={quest.id}>
                <input
                  className="state-list-title"
                  value={quest.title}
                  onChange={(event) => updateQuest(quest.id, { title: event.target.value })}
                />
                <Select
                  className="state-status-select"
                  size="sm"
                  value={quest.status}
                  onChange={(status) => updateQuest(quest.id, { status })}
                  options={[
                    { value: 'active', label: '进行中' },
                    { value: 'done', label: '已完成' },
                    { value: 'failed', label: '失败' },
                  ]}
                />
                <button type="button" className="row-delete" onClick={() => patch({ quests: draft.quests.filter((item) => item.id !== quest.id) })}>
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
            {!draft.quests.length ? <p className="state-empty-line">没有进行中的任务。</p> : null}
          </div>

          <div className="state-card">
            <div className="state-card-head">
              <span>物品</span>
              <button
                type="button"
                className="text-btn"
                onClick={() => patch({ items: [...draft.items, { name: '新物品', quantity: 1 }] })}
              >
                <Plus size={12} /> 添加
              </button>
            </div>
            {draft.items.map((item, index) => (
              <div className="state-list-row" key={index}>
                <input className="state-list-title" value={item.name} onChange={(event) => updateItem(index, { name: event.target.value })} />
                <input
                  className="state-qty"
                  type="number"
                  value={item.quantity ?? 1}
                  onChange={(event) => updateItem(index, { quantity: Number(event.target.value) || 0 })}
                />
                <button type="button" className="row-delete" onClick={() => patch({ items: draft.items.filter((_, itemIndex) => itemIndex !== index) })}>
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
            {!draft.items.length ? <p className="state-empty-line">背包是空的。</p> : null}
          </div>

          <div className="state-card">
            <div className="state-card-head">
              <span>未解线索</span>
              <button
                type="button"
                className="text-btn"
                onClick={() => patch({ threads: [...draft.threads, { id: uid('thread'), title: '新线索', status: 'open' }] })}
              >
                <Plus size={12} /> 添加
              </button>
            </div>
            {draft.threads.map((thread) => (
              <div className="state-list-row" key={thread.id}>
                <input className="state-list-title" value={thread.title} onChange={(event) => updateThread(thread.id, { title: event.target.value })} />
                <Select
                  className="state-status-select"
                  size="sm"
                  value={thread.status}
                  onChange={(status) => updateThread(thread.id, { status })}
                  options={[
                    { value: 'open', label: '未解' },
                    { value: 'resolved', label: '已解' },
                  ]}
                />
                <button type="button" className="row-delete" onClick={() => patch({ threads: draft.threads.filter((item) => item.id !== thread.id) })}>
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
            {!draft.threads.length ? <p className="state-empty-line">没有未解线索。</p> : null}
          </div>

          <div className="state-card">
            <div className="state-card-head">
              <span>标记</span>
              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  const key = `flag_${Object.keys(draft.flags).length + 1}`;
                  patch({ flags: { ...draft.flags, [key]: '' } });
                }}
              >
                <Plus size={12} /> 添加
              </button>
            </div>
            {Object.entries(draft.flags).map(([key, value], flagIndex) => (
              <div className="state-list-row" key={flagIndex}>
                <input
                  className="state-list-title"
                  value={key}
                  onChange={(event) => {
                    const next = { ...draft.flags };
                    delete next[key];
                    next[event.target.value] = value;
                    patch({ flags: next });
                  }}
                />
                <input
                  className="state-flag-value"
                  value={String(value)}
                  onChange={(event) => patch({ flags: { ...draft.flags, [key]: event.target.value } })}
                />
                <button
                  type="button"
                  className="row-delete"
                  onClick={() => {
                    const next = { ...draft.flags };
                    delete next[key];
                    patch({ flags: next });
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
            {!Object.keys(draft.flags).length ? <p className="state-empty-line">没有标记。</p> : null}

          </div>
        </div>
      )}

      <div className={cn('state-save-bar', dirty && 'is-dirty')}>
        <span>
          {dirty ? (
            <>
              <AlertCircle size={12} /> 有未保存修改
            </>
          ) : (
            <>
              <Check size={12} /> 已与数据库同步
            </>
          )}
        </span>
        <button type="button" className="btn btn-primary btn-sm" disabled={!dirty} onClick={() => void save()}>
          <Save size={12} /> 保存状态
        </button>
      </div>
      <p className="pane-footer-note">
        <Sparkles size={12} /> 状态会以「固定状态」层注入每次提示词。自动更新使用独立请求，不会占用正文生成。
      </p>
    </div>
  );
}
