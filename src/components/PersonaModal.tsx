import { Check, Plus, Trash2, UserRound, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Persona, PersonaDraft } from '@shared/types';
import { useStore } from '@/store/useStore';
import { Avatar, Badge, ModalShell } from './ui';
import { cn, truncate } from '@/lib/utils';

function blankPersona(): PersonaDraft {
  return {
    name: '',
    identity: '',
    appearance: '',
    relation: '',
    knownInfo: '',
    taboos: '',
    isDefault: false,
  };
}

export function PersonaModal() {
  const modal = useStore((state) => state.modal);
  const closeModal = useStore((state) => state.closeModal);
  const personas = useStore((state) => state.personas);
  const bundle = useStore((state) => state.bundle);
  const settings = useStore((state) => state.settings);
  const savePersona = useStore((state) => state.savePersona);
  const deletePersona = useStore((state) => state.deletePersona);
  const setPersonaForChat = useStore((state) => state.setPersonaForChat);
  const requestConfirm = useStore((state) => state.requestConfirm);
  const [draft, setDraft] = useState<PersonaDraft>(blankPersona);
  const [isNew, setIsNew] = useState(false);

  const open = modal?.type === 'persona';

  useEffect(() => {
    if (!open) return;
    const current =
      personas.find((persona) => persona.id === bundle?.persona?.id) ??
      personas.find((persona) => persona.id === settings.activePersonaId) ??
      personas.find((persona) => persona.isDefault) ??
      personas[0];
    if (current) {
      setDraft({ ...current, id: current.id });
      setIsNew(false);
    } else {
      setDraft(blankPersona());
      setIsNew(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const patch = (value: Partial<PersonaDraft>) => setDraft((current) => ({ ...current, ...value }));

  const save = async () => {
    if (!draft.name.trim()) return;
    const saved = await savePersona({ ...draft, name: draft.name.trim() });
    if (saved) {
      setDraft({ ...saved, id: saved.id });
      setIsNew(false);
    }
  };

  return (
    <ModalShell open={open} onClose={closeModal} width={920} className="persona-modal">
      <header className="modal-head">
        <div>
          <span className="modal-eyebrow">YOUR PERSONA</span>
          <h2>用户人设</h2>
          <p>决定 AI 眼中的「你」。每次请求会作为独立人设层注入。</p>
        </div>
        <button type="button" className="icon-btn" onClick={closeModal} aria-label="关闭">
          <X size={17} />
        </button>
      </header>

      <div className="persona-body">
        <aside className="persona-list">
          <div className="persona-list-head">
            <span>{personas.length} 个人设</span>
            <button
              type="button"
              className="text-btn"
              onClick={() => {
                setDraft(blankPersona());
                setIsNew(true);
              }}
            >
              <Plus size={12} /> 新建
            </button>
          </div>
          <div className="persona-list-scroll">
            {personas.map((persona: Persona) => (
              <button
                key={persona.id}
                type="button"
                className={cn('persona-row', draft.id === persona.id && !isNew && 'is-active')}
                onClick={() => {
                  setDraft({ ...persona, id: persona.id });
                  setIsNew(false);
                }}
              >
                <Avatar name={persona.name} size={30} />
                <div>
                  <strong>{persona.name}</strong>
                  <span>{truncate(persona.identity || '身份未填写', 26)}</span>
                </div>
                {persona.isDefault ? <Badge tone="accent">默认</Badge> : null}
              </button>
            ))}
            {!personas.length ? <p className="drawer-empty">还没有用户人设。</p> : null}
          </div>
          <p className="persona-list-note">用户人设只描述你，不会替代角色卡。</p>
        </aside>

        <div className="persona-form">
          <div className="persona-form-head">
            <div>
              <span className="pane-eyebrow">{isNew ? 'NEW PERSONA' : 'EDIT PERSONA'}</span>
              <h3>{isNew ? '创建身份' : draft.name || '未命名人设'}</h3>
            </div>
            {!isNew && draft.id ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm danger-text"
                onClick={() =>
                  requestConfirm({
                    title: `删除人设「${draft.name}」？`,
                    message: '使用这个人设的会话会自动回退到默认人设。',
                    confirmLabel: '删除人设',
                    danger: true,
                    action: async () => {
                      if (draft.id) await deletePersona(draft.id);
                      setDraft(blankPersona());
                      setIsNew(true);
                    },
                  })
                }
              >
                <Trash2 size={13} /> 删除
              </button>
            ) : null}
          </div>

          <div className="persona-form-scroll">
            <div className="form-grid two">
              <label className="field">
                <span className="field-label">名字 <b className="field-required">*</b></span>
                <input value={draft.name} onChange={(event) => patch({ name: event.target.value })} placeholder="旅人" autoFocus />
              </label>
              <label className="field">
                <span className="field-label">身份 / 职业</span>
                <input value={draft.identity} onChange={(event) => patch({ identity: event.target.value })} placeholder="自由调查员" />
              </label>
            </div>
            <label className="field">
              <span className="field-label">外貌</span>
              <textarea value={draft.appearance} onChange={(event) => patch({ appearance: event.target.value })} rows={3} placeholder="角色会如何看到你…" />
            </label>
            <label className="field">
              <span className="field-label">与角色的关系</span>
              <textarea value={draft.relation} onChange={(event) => patch({ relation: event.target.value })} rows={3} placeholder="旧识、委托人、陌生人…" />
            </label>
            <label className="field">
              <span className="field-label">角色已知的信息</span>
              <textarea value={draft.knownInfo} onChange={(event) => patch({ knownInfo: event.target.value })} rows={4} placeholder="角色已经知道关于你的事情，避免重复自我介绍。" />
            </label>
            <label className="field">
              <span className="field-label">边界 / 不希望发生的事</span>
              <textarea value={draft.taboos} onChange={(event) => patch({ taboos: event.target.value })} rows={3} placeholder="例如：不要让角色替我行动。" />
            </label>
            <label className="inline-check">
              <input type="checkbox" checked={draft.isDefault} onChange={(event) => patch({ isDefault: event.target.checked })} />
              设为默认用户人设
            </label>
            <div className="persona-apply-row">
              <span>{bundle?.persona?.id === draft.id ? '当前会话正在使用' : '仅保存不会切换当前会话'}</span>
              {draft.id ? (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={!bundle || bundle.persona?.id === draft.id}
                  onClick={() => void setPersonaForChat(draft.id ?? null)}
                >
                  <UserRound size={12} /> 应用到当前会话
                </button>
              ) : null}
            </div>
          </div>

          <footer className="persona-foot">
            <button type="button" className="btn btn-ghost btn-sm" onClick={closeModal}>
              关闭
            </button>
            <button type="button" className="btn btn-primary btn-sm" disabled={!draft.name.trim()} onClick={() => void save()}>
              <Check size={13} /> 保存人设
            </button>
          </footer>
        </div>
      </div>
    </ModalShell>
  );
}
