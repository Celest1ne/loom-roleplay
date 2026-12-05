import {
  AlertTriangle,
  Check,
  Download,
  FileText,
  History,
  Pause,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/bridge';
import { useStore } from '@/store/useStore';
import type { Skill, SkillDraft, SkillVersion } from '@shared/types';
import { cn } from '@/lib/utils';

type View = { kind: 'list' } | { kind: 'edit'; skill: Skill | null } | { kind: 'versions'; skill: Skill };

const EMPTY_FORM = {
  name: '',
  description: '',
  whenToUse: '',
  tags: '',
  body: '',
};

export function SkillPanel() {
  const bundle = useStore((state) => state.bundle);
  const skills = useStore((state) => state.skills);
  const drafts = useStore((state) => state.skillDrafts);
  const tasks = useStore((state) => state.skillTasks);
  const settings = useStore((state) => state.settings);
  const loadSkills = useStore((state) => state.loadSkills);
  const loadSkillDrafts = useStore((state) => state.loadSkillDrafts);
  const refreshSkillTasks = useStore((state) => state.refreshSkillTasks);
  const saveSkill = useStore((state) => state.saveSkill);
  const removeSkill = useStore((state) => state.removeSkill);
  const toggleSkill = useStore((state) => state.toggleSkill);
  const bindSkill = useStore((state) => state.bindSkill);
  const unbindSkill = useStore((state) => state.unbindSkill);
  const approveSkillDraft = useStore((state) => state.approveSkillDraft);
  const rejectSkillDraft = useStore((state) => state.rejectSkillDraft);
  const startDistill = useStore((state) => state.startDistill);
  const pauseDistill = useStore((state) => state.pauseDistill);
  const resumeDistill = useStore((state) => state.resumeDistill);
  const cancelDistill = useStore((state) => state.cancelDistill);
  const rollbackSkillVersion = useStore((state) => state.rollbackSkillVersion);
  const toast = useStore((state) => state.toast);

  const characterId = bundle?.character.id ?? null;
  const [view, setView] = useState<View>({ kind: 'list' });
  const [form, setForm] = useState(EMPTY_FORM);
  const [versions, setVersions] = useState<SkillVersion[]>([]);
  const [draftPreview, setDraftPreview] = useState<SkillDraft | null>(null);
  const [distillOpen, setDistillOpen] = useState(false);
  const [distillMode, setDistillMode] = useState<'skill' | 'galgame'>('skill');
  const [distillPath, setDistillPath] = useState<string | null>(null);
  const [sourceInfo, setSourceInfo] = useState<{ length: number; cap: number; segments: number } | null>(
    null,
  );
  const [segment, setSegment] = useState(1);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadSkills(characterId);
    void loadSkillDrafts(characterId);
    void refreshSkillTasks();
  }, [characterId, loadSkills, loadSkillDrafts, refreshSkillTasks]);

  const bound = useMemo(
    () => new Set((skills?.bindings ?? []).filter((item) => item.enabled).map((item) => item.skillId)),
    [skills],
  );
  const pendingDrafts = drafts.filter((draft) => draft.status === 'pending');
  const activeTasks = tasks.filter((task) => task.status !== 'finished');
  const recentTasks = tasks.filter((task) => task.status === 'finished').slice(0, 3);
  const failedTask = recentTasks.find((task) => task.stage === 'failed');

  const openEditor = (skill: Skill | null) => {
    setForm(
      skill
        ? {
            name: skill.name,
            description: skill.description,
            whenToUse: skill.whenToUse,
            tags: skill.tags.join('、'),
            body: skill.body,
          }
        : EMPTY_FORM,
    );
    setView({ kind: 'edit', skill });
  };

  const submitForm = async () => {
    if (!form.name.trim() || !form.body.trim()) {
      toast('名称和正文都不能为空', 'info');
      return;
    }
    const current = view.kind === 'edit' ? view.skill : null;
    setBusy(true);
    const saved = await saveSkill({
      id: current?.id,
      characterId: current?.characterId ?? characterId,
      name: form.name.trim(),
      description: form.description.trim(),
      whenToUse: form.whenToUse.trim(),
      body: form.body,
      tags: form.tags
        .split(/[,，、\s]+/)
        .map((tag) => tag.trim())
        .filter(Boolean),
    });
    setBusy(false);
    if (saved) setView({ kind: 'list' });
  };

  const openVersions = async (skill: Skill) => {
    setView({ kind: 'versions', skill });
    try {
      setVersions(await api.skills.versions(skill.id));
    } catch {
      setVersions([]);
    }
  };

  const pickFile = async () => {
    const file = await api.app.pickTextFile();
    if (!file) return;
    setDistillPath(file);
    setSegment(1);
    try {
      setSourceInfo(await api.app.skillSourceInfo(file, distillMode));
    } catch {
      setSourceInfo(null);
    }
  };

  const changeMode = async (next: 'skill' | 'galgame') => {
    setDistillMode(next);
    setSegment(1);
    if (!distillPath) return;
    try {
      setSourceInfo(await api.app.skillSourceInfo(distillPath, next));
    } catch {
      setSourceInfo(null);
    }
  };

  const runDistill = async () => {
    if (!distillPath) {
      toast('先选择一个文本文件', 'info');
      return;
    }
    setBusy(true);
    // Over-cap sources are distilled段 by 段 — the whole file is never sent,
    // so a 60 万字 剧本 cannot silently blow the context budget.
    const oversize = sourceInfo && sourceInfo.length > sourceInfo.cap;
    const range = oversize
      ? {
          start: (segment - 1) * sourceInfo.cap,
          end: Math.min(segment * sourceInfo.cap, sourceInfo.length),
        }
      : null;
    await startDistill({
      sourcePath: distillPath,
      characterId,
      mode: distillMode,
      modelId: settings.activeModelId,
      range,
    });
    setBusy(false);
    setDistillOpen(false);
    setDistillPath(null);
    setSourceInfo(null);
  };

  return (
    <div className="skill-panel">
      <header className="skill-head">
        <div>
          <h3>行为模块</h3>
          <p>
            {skills
              ? `${skills.globalSkills.length + skills.skills.length} 个模块 · 本角色绑定 ${bound.size} 个`
              : '加载中'}
          </p>
          <label className="switch-row skill-master">
            <input
              type="checkbox"
              checked={settings.skillsInPrompt !== false}
              onChange={(event) =>
                void useStore.getState().updateSettings({ skillsInPrompt: event.target.checked })
              }
            />
            {settings.skillsInPrompt !== false ? '已进入提示词（固定层）' : '未进入提示词'}
          </label>
        </div>
        <div className="skill-head-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setDistillOpen((value) => !value)}>
            <Sparkles size={13} /> 蒸馏
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEditor(null)}>
            <Plus size={13} /> 新建
          </button>
        </div>
      </header>

      {!settings.skillTourDone ? (
        <section className="skill-tour">
          <Sparkles size={14} />
          <div>
            <strong>这是行为模块</strong>
            <p>
              它描述角色“怎么做”，比如情绪怎么递进、场景怎么写。和角色卡分开保存，可以给不同角色绑定不同的模块。
              关掉这条提示后不会再出现。
            </p>
          </div>
          <button
            type="button"
            className="text-btn"
            onClick={() => void useStore.getState().updateSettings({ skillTourDone: true })}
          >
            知道了
          </button>
        </section>
      ) : null}

      {distillOpen ? (
        <section className="distill-box">
          <div className="distill-row">
            <button type="button" className="distill-file" onClick={() => void pickFile()}>
              <FileText size={14} />
              <span>{distillPath ? distillPath.split(/[\\/]/).pop() : '选择 .txt / .md 文件'}</span>
            </button>
            <select
              value={distillMode}
              onChange={(event) => void changeMode(event.target.value as 'skill' | 'galgame')}
            >
              <option value="skill">角色设定蒸馏（40 万字内）</option>
              <option value="galgame">Galgame 剧本蒸馏（20 万字内）</option>
            </select>
          </div>
          {sourceInfo && sourceInfo.length > sourceInfo.cap ? (
            <div className="distill-range">
              <span>
                全文 {sourceInfo.length.toLocaleString()} 字，超过单次上限{' '}
                {sourceInfo.cap.toLocaleString()} 字 —— 不会整篇送进去，请选一段：
              </span>
              <select value={segment} onChange={(event) => setSegment(Number(event.target.value))}>
                {Array.from({ length: sourceInfo.segments }, (_, index) => index + 1).map((index) => {
                  const start = (index - 1) * sourceInfo.cap;
                  const end = Math.min(index * sourceInfo.cap, sourceInfo.length);
                  return (
                    <option key={index} value={index}>
                      第 {index} 段 · {(start + 1).toLocaleString()}–{end.toLocaleString()} 字
                    </option>
                  );
                })}
              </select>
            </div>
          ) : null}
          <p className="distill-note">
            分块提炼后合并成一个 SKILL.md，结果先进「待审草稿」，不会直接覆盖在用的模块。
          </p>
          <div className="distill-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy || !distillPath}
              onClick={() => void runDistill()}
            >
              开始蒸馏
            </button>
            <button type="button" className="text-btn" onClick={() => setDistillOpen(false)}>
              收起
            </button>
          </div>
        </section>
      ) : null}

      {activeTasks.length ? (
        <section className="task-list">
          {activeTasks.map((task) => {
            const percent = task.chunkTotal ? Math.round((task.chunkDone / task.chunkTotal) * 100) : 0;
            return (
              <div key={task.id} className="task-card">
                <div className="task-head">
                  <strong>{task.sourceName}</strong>
                  <span className="task-stage">
                    {task.stage === 'stage1' ? '提炼规则' : task.stage === 'stage2' ? '合并成文' : task.stage}
                  </span>
                </div>
                <div className="task-bar">
                  <span style={{ width: `${percent}%` }} />
                </div>
                <div className="task-foot">
                  <small>
                    {task.chunkDone}/{task.chunkTotal} 块 · {percent}%
                  </small>
                  <div className="task-actions">
                    {task.status === 'paused' ? (
                      <button
                        type="button"
                        className="icon-btn"
                        title="继续"
                        onClick={() => void resumeDistill(task.id)}
                      >
                        <Play size={13} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="icon-btn"
                        title="暂停"
                        onClick={() => void pauseDistill(task.id)}
                      >
                        <Pause size={13} />
                      </button>
                    )}
                    <button type="button" className="icon-btn" title="取消" onClick={() => void cancelDistill(task.id)}>
                      <X size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      ) : null}

      {failedTask ? (
        <div className="skill-warn">
          <AlertTriangle size={13} />
          {failedTask.error ?? '上一次蒸馏失败了'}
        </div>
      ) : null}

      {pendingDrafts.length ? (
        <section className="draft-inbox">
          <h4>
            <Sparkles size={13} /> 待审草稿 · {pendingDrafts.length}
          </h4>
          {pendingDrafts.map((draft) => (
            <div key={draft.id} className="draft-row">
              <div>
                <strong>{draft.name}</strong>
                <small>{draft.description || draft.whenToUse || '无说明'}</small>
              </div>
              <div className="draft-actions">
                <button type="button" className="text-btn" onClick={() => setDraftPreview(draft)}>
                  预览
                </button>
                <button
                  type="button"
                  className="icon-btn ok"
                  title="批准"
                  onClick={() => void approveSkillDraft(draft.id)}
                >
                  <Check size={13} />
                </button>
                <button type="button" className="icon-btn" title="驳回" onClick={() => void rejectSkillDraft(draft.id)}>
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </section>
      ) : null}

      {view.kind === 'list' ? (
        <div className="skill-list">
          {[...(skills?.skills ?? []), ...(skills?.globalSkills ?? [])].map((skill) => {
            const isBound = bound.has(skill.id) || skill.characterId === characterId;
            return (
              <article key={skill.id} className={cn('skill-card', !skill.enabled && 'is-off')}>
                <div className="skill-card-head">
                  <strong>{skill.name}</strong>
                  <span className="skill-version">v{skill.currentVersion}</span>
                  <button type="button" className="icon-btn" title="编辑" onClick={() => openEditor(skill)}>
                    <FileText size={13} />
                  </button>
                  <button type="button" className="icon-btn" title="版本历史" onClick={() => void openVersions(skill)}>
                    <History size={13} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="删除"
                    onClick={() => {
                      if (window.confirm(`删除「${skill.name}」？版本历史会一起删除。`)) void removeSkill(skill.id);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <p className="skill-desc">{skill.description || skill.whenToUse || '（没有写说明）'}</p>
                <div className="skill-tags">
                  {skill.tags.map((tag) => (
                    <span key={tag} className="tag">
                      {tag}
                    </span>
                  ))}
                  {!skill.characterId ? <span className="tag ghost">全局</span> : null}
                </div>
                <div className="skill-card-foot">
                  <label className="switch-row">
                    <input
                      type="checkbox"
                      checked={skill.enabled}
                      onChange={(event) => void toggleSkill(skill.id, event.target.checked)}
                    />
                    <span>启用</span>
                  </label>
                  <label className="switch-row">
                    <input
                      type="checkbox"
                      checked={isBound}
                      onChange={(event) =>
                        event.target.checked ? void bindSkill(skill.id) : void unbindSkill(skill.id)
                      }
                    />
                    <span>用于当前角色</span>
                  </label>
                  <button type="button" className="text-btn" onClick={() => void api.skills.exportSkillMd(skill.id)}>
                    <Upload size={12} /> 导出
                  </button>
                </div>
              </article>
            );
          })}
          {!skills || (!skills.skills.length && !skills.globalSkills.length) ? (
            <p className="skill-empty">还没有行为模块。可以从示例「情绪递进」开始改写，或者导入一份 SKILL.md。</p>
          ) : null}
        </div>
      ) : null}

      {view.kind === 'edit' ? (
        <section className="skill-editor">
          <div className="skill-editor-head">
            <strong>{view.skill ? '编辑行为模块' : '新建行为模块'}</strong>
            <button type="button" className="icon-btn" onClick={() => setView({ kind: 'list' })}>
              <X size={14} />
            </button>
          </div>
          <label className="field">
            <span>名称</span>
            <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </label>
          <label className="field">
            <span>一句话说明</span>
            <input
              value={form.description}
              placeholder="这个模块让模型多做什么"
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </label>
          <label className="field">
            <span>适用场景</span>
            <input
              value={form.whenToUse}
              placeholder="冲突、告白、揭露真相（用顿号分隔，用于自动预选）"
              onChange={(event) => setForm({ ...form, whenToUse: event.target.value })}
            />
          </label>
          <label className="field">
            <span>标签</span>
            <input
              value={form.tags}
              placeholder="表演、节奏"
              onChange={(event) => setForm({ ...form, tags: event.target.value })}
            />
          </label>
          <label className="field">
            <span>正文（Markdown）</span>
            <textarea rows={10} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} />
          </label>
          <div className="skill-editor-actions">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void submitForm()}>
              保存
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setView({ kind: 'list' })}>
              取消
            </button>
            <button
              type="button"
              className="text-btn"
              onClick={async () => {
                const file = await api.skills.importSkillMd(characterId);
                if (file) {
                  setView({ kind: 'list' });
                  void loadSkills(characterId);
                }
              }}
            >
              <Download size={12} /> 从文件导入
            </button>
          </div>
        </section>
      ) : null}

      {view.kind === 'versions' ? (
        <section className="skill-editor">
          <div className="skill-editor-head">
            <strong>{view.skill.name} · 版本历史</strong>
            <button type="button" className="icon-btn" onClick={() => setView({ kind: 'list' })}>
              <X size={14} />
            </button>
          </div>
          {versions.length ? (
            <ul className="version-list">
              {versions.map((version) => (
                <li key={version.id}>
                  <div>
                    <strong>v{version.version}</strong>
                    <small>{version.note || new Date(version.createdAt).toLocaleString()}</small>
                  </div>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => {
                      void rollbackSkillVersion(view.skill.id, version.version);
                      setView({ kind: 'list' });
                    }}
                  >
                    回滚
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="skill-empty">还没有历史版本。</p>
          )}
        </section>
      ) : null}

      {draftPreview ? (
        <div className="draft-preview" role="dialog" aria-label="草稿预览">
          <div className="draft-preview-card">
            <header>
              <strong>{draftPreview.name}</strong>
              <button type="button" className="icon-btn" onClick={() => setDraftPreview(null)}>
                <X size={14} />
              </button>
            </header>
            <p className="draft-preview-meta">{draftPreview.whenToUse || '未写适用场景'}</p>
            <pre>{draftPreview.body}</pre>
            <footer>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  void approveSkillDraft(draftPreview.id);
                  setDraftPreview(null);
                }}
              >
                批准并启用
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  void rejectSkillDraft(draftPreview.id);
                  setDraftPreview(null);
                }}
              >
                驳回
              </button>
            </footer>
          </div>
        </div>
      ) : null}
    </div>
  );
}
