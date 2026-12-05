import {
  BookOpen,
  Check,
  ChevronLeft,
  Copy,
  ImagePlus,
  MessageSquareQuote,
  Save,
  Sparkles,
  Trash2,
  UserRound,
  Wand2,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CharacterDraft } from '@shared/types';
import { useStore } from '@/store/useStore';
import { estimateTokens } from '../../electron/tokens';
import { Avatar, Badge, ModalShell } from './ui';
import { Select } from './Select';
import { cn, motionDuration, splitKeywords } from '@/lib/utils';

const SECTIONS = [
  { id: 'basic', label: '基础', icon: UserRound },
  { id: 'persona', label: '人设', icon: Sparkles },
  { id: 'story', label: '剧情', icon: BookOpen },
  { id: 'dialogue', label: '对话', icon: MessageSquareQuote },
  { id: 'advanced', label: '高级', icon: Wand2 },
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];

function blankDraft(): CharacterDraft {
  return {
    name: '',
    age: '',
    identity: '',
    appearance: '',
    personality: '',
    speechStyle: '',
    background: '',
    scenario: '',
    currentGoal: '',
    secret: '',
    taboos: '',
    relation: '',
    examples: '',
    greeting: '',
    altGreetings: [],
    systemPrompt: '',
    creatorNotes: '',
    tags: [],
    defaultState: null,
    worldbookId: null,
    defaultModelId: null,
    sourceFormat: 'native',
  };
}

export function CharacterEditor() {
  const modal = useStore((state) => state.modal);
  const closeModal = useStore((state) => state.closeModal);
  const characters = useStore((state) => state.characters);
  const worldbooks = useStore((state) => state.worldbooks);
  const models = useStore((state) => state.models);
  const saveCharacter = useStore((state) => state.saveCharacter);
  const deleteCharacter = useStore((state) => state.deleteCharacter);
  const duplicateCharacter = useStore((state) => state.duplicateCharacter);
  const setCharacterAvatar = useStore((state) => state.setCharacterAvatar);
  const requestConfirm = useStore((state) => state.requestConfirm);
  const toast = useStore((state) => state.toast);
  const animationMode = useStore((state) => state.settings.animationMode);
  const prefersReduced = useReducedMotion();
  const motionOff = prefersReduced || animationMode === 'off';
  const paneDuration = motionOff ? 0 : motionDuration(animationMode, 0.2);
  const paneOffset = motionOff ? 0 : 8;
  const formRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<CharacterDraft>(blankDraft);
  const [section, setSection] = useState<SectionId>('basic');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // Each section is a different length; never inherit the previous scroll offset.
  useEffect(() => {
    formRef.current?.scrollTo({ top: 0 });
  }, [section]);

  const open = modal?.type === 'character';
  const characterId = modal?.type === 'character' ? modal.characterId : undefined;
  // Distillation hands over an unsaved card; the editor is the review step, so
  // nothing reaches SQLite until the user presses 保存.
  const seed = modal?.type === 'character' ? modal.draft : undefined;
  const meta = modal?.type === 'character' ? modal : null;
  const existing = characters.find((item) => item.id === characterId);

  useEffect(() => {
    if (!open) return;
    const current = characterId ? characters.find((item) => item.id === characterId) : null;
    if (current) {
      setDraft({
        id: current.id,
        name: current.name,
        age: current.age,
        identity: current.identity,
        appearance: current.appearance,
        personality: current.personality,
        speechStyle: current.speechStyle,
        background: current.background,
        scenario: current.scenario,
        currentGoal: current.currentGoal,
        secret: current.secret,
        taboos: current.taboos,
        relation: current.relation,
        examples: current.examples,
        greeting: current.greeting,
        altGreetings: [...current.altGreetings],
        systemPrompt: current.systemPrompt,
        creatorNotes: current.creatorNotes,
        tags: [...current.tags],
        defaultState: current.defaultState,
        worldbookId: current.worldbookId,
        defaultModelId: current.defaultModelId,
        avatarPath: current.avatarPath,
        sourceFormat: current.sourceFormat,
      });
    } else {
      setDraft(
        seed
          ? {
              ...seed,
              altGreetings: [...(seed.altGreetings ?? [])],
              tags: [...(seed.tags ?? [])],
            }
          : blankDraft(),
      );
    }
    setSection('basic');
    setDirty(Boolean(seed));
    // Only reset when the editor is opened for a different card / seed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, characterId, meta]);

  const patch = (value: Partial<CharacterDraft>) => {
    setDraft((current) => ({ ...current, ...value }));
    setDirty(true);
  };

  const requestClose = () => {
    if (!dirty) {
      closeModal();
      return;
    }
    requestConfirm({
      title: '放弃未保存的修改？',
      message: '角色卡的修改还没有保存，关闭后会丢失。',
      confirmLabel: '放弃修改',
      danger: true,
      action: closeModal,
    });
  };

  const save = async () => {
    if (!draft.name.trim()) {
      toast('请填写角色名', 'error');
      setSection('basic');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveCharacter({ ...draft, name: draft.name.trim() });
      if (saved) setDirty(false);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });

  const tokenCount = useMemo(() => {
    const text = [
      draft.name,
      draft.identity,
      draft.appearance,
      draft.personality,
      draft.speechStyle,
      draft.background,
      draft.scenario,
      draft.currentGoal,
      draft.secret,
      draft.taboos,
      draft.relation,
      draft.examples,
      draft.systemPrompt,
    ].join('\n');
    return estimateTokens(text);
  }, [draft]);

  const applyAvatar = async () => {
    if (!draft.id) {
      toast('请先保存角色，再设置头像', 'info');
      return;
    }
    await setCharacterAvatar(draft.id);
    const updated = useStore.getState().characters.find((item) => item.id === draft.id);
    if (updated) setDraft((current) => ({ ...current, avatarPath: updated.avatarPath }));
  };

  return (
    <ModalShell open={open} onClose={requestClose} fullscreen className="character-editor">
      <header className="editor-head">
        <div className="editor-head-left">
          <button type="button" className="icon-btn" onClick={requestClose} title="返回">
            <ChevronLeft size={18} />
          </button>
          <div>
            <span className="modal-eyebrow">CHARACTER CARD</span>
            <h2>{existing ? `编辑 · ${existing.name}` : seed ? '审核蒸馏结果' : '创建角色卡'}</h2>
          </div>
          {dirty ? <Badge tone="warn">未保存</Badge> : <Badge tone="ok">已同步</Badge>}
          {seed && !characterId ? <Badge tone="violet">蒸馏结果</Badge> : null}
          {existing && existing.sourceFormat !== 'native' ? <Badge tone="violet">SillyTavern</Badge> : null}
        </div>
        <div className="editor-head-actions">
          {existing ? (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void duplicateCharacter(existing.id)}>
                <Copy size={13} /> 复制
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm danger-text"
                onClick={() =>
                  requestConfirm({
                    title: `删除角色「${existing.name}」？`,
                    message: '该角色的会话、消息、状态和记忆会一并删除。此操作无法撤销。',
                    confirmLabel: '删除角色',
                    danger: true,
                    action: () => deleteCharacter(existing.id),
                  })
                }
              >
                <Trash2 size={13} /> 删除
              </button>
            </>
          ) : null}
          <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={saving}>
            {saving ? <LoaderDot /> : <Save size={14} />} 保存角色
          </button>
        </div>
      </header>

      <div className="editor-body">
        <aside className="editor-nav">
          <div className="editor-nav-card">
            <Avatar name={draft.name || '新角色'} path={draft.avatarPath} size={54} square />
            <strong>{draft.name || '未命名角色'}</strong>
            <span>{draft.identity || '身份未设定'}</span>
            <button type="button" className="text-btn" onClick={() => void applyAvatar()}>
              <ImagePlus size={12} /> 更换头像
            </button>
          </div>
          <nav>
            {SECTIONS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={cn('editor-nav-item', section === item.id && 'is-active')}
                  onClick={() => setSection(item.id)}
                >
                  <Icon size={15} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="editor-nav-foot">
            <span>{tokenCount} tok 估算</span>
            <span>卡片字段会分层注入</span>
          </div>
        </aside>

        <div className="editor-form" ref={formRef}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={section}
              className="editor-pane"
              initial={{ opacity: 0, y: paneOffset }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -paneOffset }}
              transition={{ duration: paneDuration, ease: 'easeOut' }}
            >
          {section === 'basic' ? (
            <>
              <EditorSection title="身份" hint="这些字段会优先进入角色设定层。">
                <div className="form-grid two">
                  <Field label="角色名" required>
                    <input value={draft.name} onChange={(event) => patch({ name: event.target.value })} placeholder="例如：艾拉·维斯珀" autoFocus />
                  </Field>
                  <Field label="年龄 / 外观年龄">
                    <input value={draft.age} onChange={(event) => patch({ age: event.target.value })} placeholder="27 岁" />
                  </Field>
                </div>
                <Field label="身份 / 职业">
                  <input value={draft.identity} onChange={(event) => patch({ identity: event.target.value })} placeholder="旧城区档案管理员 / 前调查记者" />
                </Field>
                <Field label="标签" hint="用逗号分隔">
                  <input
                    value={draft.tags.join(', ')}
                    onChange={(event) => patch({ tags: splitKeywords(event.target.value) })}
                    placeholder="悬疑, 慢热, 都市"
                  />
                </Field>
              </EditorSection>
              <EditorSection title="角色来源">
                <div className="source-row">
                  <Badge tone={draft.sourceFormat === 'native' ? 'neutral' : 'violet'}>
                    {draft.sourceFormat === 'native' ? 'Loom 原生' : `SillyTavern ${draft.sourceFormat.replace('sillytavern-', '')}`}
                  </Badge>
                  <span>导入的卡片会保留原始 JSON 与头像，便于再次导出。</span>
                </div>
              </EditorSection>
            </>
          ) : null}

          {section === 'persona' ? (
            <>
              <EditorSection title="外貌" hint="用于场景描写与一致性。">
                <textarea value={draft.appearance} onChange={(event) => patch({ appearance: event.target.value })} rows={4} placeholder="深色长发，总穿着旧羊毛大衣；左手戴一枚磨损的银戒。" />
              </EditorSection>
              <EditorSection title="性格">
                <textarea value={draft.personality} onChange={(event) => patch({ personality: event.target.value })} rows={5} placeholder="克制、敏锐、不轻易信任；对细节有近乎偏执的记忆力。" />
              </EditorSection>
              <EditorSection title="说话风格" hint="口癖、语气、称呼方式。">
                <textarea value={draft.speechStyle} onChange={(event) => patch({ speechStyle: event.target.value })} rows={4} placeholder="句子短，少用感叹号；紧张时会用指尖敲桌面。" />
              </EditorSection>
              <EditorSection title="与用户的关系">
                <textarea value={draft.relation} onChange={(event) => patch({ relation: event.target.value })} rows={3} placeholder="多年未见的旧识；对你既戒备又依赖。" />
              </EditorSection>
            </>
          ) : null}

          {section === 'story' ? (
            <>
              <EditorSection title="背景">
                <textarea value={draft.background} onChange={(event) => patch({ background: event.target.value })} rows={5} placeholder="灰港市旧城区……" />
              </EditorSection>
              <EditorSection title="当前场景 / 开场设定">
                <textarea value={draft.scenario} onChange={(event) => patch({ scenario: event.target.value })} rows={4} placeholder="雨夜，档案室停电，你们被同一份失踪案卷引到这里。" />
              </EditorSection>
              <div className="form-grid two">
                <EditorSection title="当前目标">
                  <textarea value={draft.currentGoal} onChange={(event) => patch({ currentGoal: event.target.value })} rows={3} placeholder="找到 1998 年失踪案卷的最后一页。" />
                </EditorSection>
                <EditorSection title="秘密">
                  <textarea value={draft.secret} onChange={(event) => patch({ secret: event.target.value })} rows={3} placeholder="她其实见过那份案卷。" />
                </EditorSection>
              </div>
              <EditorSection title="禁忌 / 边界">
                <textarea value={draft.taboos} onChange={(event) => patch({ taboos: event.target.value })} rows={3} placeholder="不主动伤害你；不讨论她的妹妹。" />
              </EditorSection>
            </>
          ) : null}

          {section === 'dialogue' ? (
            <>
              <EditorSection title="主开场白" hint="新会话默认使用这段。">
                <textarea value={draft.greeting} onChange={(event) => patch({ greeting: event.target.value })} rows={6} placeholder="雨声压住了整条街。她抬起头……" />
              </EditorSection>
              <EditorSection title="备选开场白">
                <div className="alt-greeting-editor">
                  {draft.altGreetings.map((greeting, index) => (
                    <div className="alt-greeting-item" key={index}>
                      <span>#{index + 2}</span>
                      <textarea
                        value={greeting}
                        onChange={(event) => {
                          const next = [...draft.altGreetings];
                          next[index] = event.target.value;
                          patch({ altGreetings: next });
                        }}
                        rows={4}
                      />
                      <button type="button" className="row-delete" onClick={() => patch({ altGreetings: draft.altGreetings.filter((_, i) => i !== index) })}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => patch({ altGreetings: [...draft.altGreetings, ''] })}>
                    <Sparkles size={12} /> 添加备选开场
                  </button>
                </div>
              </EditorSection>
              <EditorSection title="示例对话" hint="用 {{user}} / {{char}} 占位，帮助模型学习语气。">
                <textarea
                  value={draft.examples}
                  onChange={(event) => patch({ examples: event.target.value })}
                  rows={7}
                  placeholder={'{{user}}: 你相信这份档案吗？\n{{char}}: 我相信纸，不相信写纸的人。'}
                />
              </EditorSection>
            </>
          ) : null}

          {section === 'advanced' ? (
            <>
              <EditorSection title="角色专属系统提示" hint="会追加到全局角色层之后。">
                <textarea value={draft.systemPrompt} onChange={(event) => patch({ systemPrompt: event.target.value })} rows={5} placeholder="始终保持悬疑氛围；不要替用户决定行动。" />
              </EditorSection>
              <div className="form-grid two">
                <EditorSection title="绑定世界书">
                  <Select
                    value={draft.worldbookId ?? ''}
                    onChange={(value) => patch({ worldbookId: value || null })}
                    options={[
                      { value: '', label: '不绑定' },
                      ...worldbooks.map((book) => ({
                        value: book.id,
                        label: `${book.name}（${book.entryCount} 条）`,
                      })),
                    ]}
                  />
                </EditorSection>
                <EditorSection title="默认模型">
                  <Select
                    value={draft.defaultModelId ?? ''}
                    onChange={(value) => patch({ defaultModelId: value || null })}
                    options={[
                      { value: '', label: '跟随全局' },
                      ...models.map((model) => ({ value: model.id, label: model.name })),
                    ]}
                  />
                </EditorSection>
              </div>
              <EditorSection title="作者备注">
                <textarea value={draft.creatorNotes} onChange={(event) => patch({ creatorNotes: event.target.value })} rows={4} placeholder="给自己看的备注，不会注入提示词。" />
              </EditorSection>
              <EditorSection title="导入信息">
                <p className="editor-note">
                  头像文件保存在本地应用数据目录。导出时会生成 SillyTavern v2 JSON；PNG 角色卡中的世界书会作为独立世界书导入。
                </p>
              </EditorSection>
            </>
          ) : null}
            </motion.div>
          </AnimatePresence>
        </div>

        <aside className="editor-preview">
          <span className="preview-label">LIVE CARD</span>
          <div className="character-preview-card">
            <div className="character-preview-cover" />
            <Avatar name={draft.name || '新角色'} path={draft.avatarPath} size={92} square className="preview-avatar" />
            <h3>{draft.name || '未命名角色'}</h3>
            <p className="preview-identity">{draft.identity || '身份未设定'}</p>
            <div className="preview-tags">
              {draft.tags.length ? draft.tags.slice(0, 5).map((tag) => <Badge key={tag} tone="neutral">{tag}</Badge>) : <Badge tone="neutral">未添加标签</Badge>}
            </div>
            <p className="preview-scene">{draft.scenario || '还没有设置场景。'}</p>
            <div className="preview-greeting">
              <span>开场白预览</span>
              <p>{draft.greeting || '还没有写开场白。'}</p>
            </div>
            <div className="preview-card-foot">
              <span>{draft.altGreetings.length + 1} 个开场</span>
              <span>{tokenCount} tok</span>
            </div>
          </div>
          <div className="preview-tips">
            <Check size={12} />
            <p>角色卡字段会按预设顺序注入。具体内容可在右侧「提示词」中逐层核对。</p>
          </div>
          {existing ? (
            <div className="preview-source">
              <span>来源</span>
              <strong>{existing.sourceFormat}</strong>
              <span>创建于</span>
              <strong>{new Date(existing.createdAt).toLocaleDateString()}</strong>
            </div>
          ) : null}
          <button type="button" className="btn btn-primary preview-save" onClick={() => void save()} disabled={saving}>
            <Save size={14} /> 保存并关闭
          </button>
          <p className="preview-shortcut">Ctrl / Cmd + S 保存</p>
        </aside>
      </div>
    </ModalShell>
  );
}

function EditorSection({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="editor-section">
      <div className="editor-section-head">
        <h3>{title}</h3>
        {hint ? <span>{hint}</span> : null}
      </div>
      {children}
    </section>
  );
}

function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span className="field-label">
        <span>
          {label} {required ? <b className="field-required">*</b> : null}
        </span>
        {hint ? <span className="field-hint">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

function LoaderDot() {
  return <span className="loader-dot" />;
}
