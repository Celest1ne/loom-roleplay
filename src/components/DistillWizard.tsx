import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { Transition } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Download,
  FileText,
  Layers,
  Loader2,
  Play,
  Quote,
  ScrollText,
  Sparkles,
  Square,
  Upload,
  Users,
} from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { CharacterDistillStage, CharacterDistillTask, CharacterDraft, DistilledRole } from '@shared/types';
import { api } from '@/lib/bridge';
import { useStore } from '@/store/useStore';
import { cn, motionDuration } from '@/lib/utils';
import { CustomSelect } from './CustomSelect';

/**
 * 蒸馏工坊 · 仪表盘
 *
 * 一页三态，共用同一套视觉语言：
 *   config  单列窄卡：文件 + 提炼模型 + 翻译模型 + 术语表
 *   run     顶部状态栏 + 四节点管线 + 左日志/右卡片墙
 *   result  同一条仪表盘，卡片转为可勾选，底部出现批量操作
 *
 * 所有模型调用都在主进程，这里只负责把选择项传给任务队列。
 */

type WizardStep = 'config' | 'run' | 'result';
type DashTab = 'log' | 'text' | 'chunks';

/** Sentinel for「当前全局模型」; the backend maps null to settings.activeModelId. */
const GLOBAL_MODEL = '__global__';

const PROVIDER_LABEL: Record<string, string> = {
  ollama: '本地 Ollama',
  openai: 'OpenAI 兼容',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
};

const PIPELINE: Array<{ id: 'preprocess' | 'translate' | 'extract' | 'cards'; label: string }> = [
  { id: 'preprocess', label: '预处理' },
  { id: 'translate', label: '翻译' },
  { id: 'extract', label: '角色提炼' },
  { id: 'cards', label: '生成卡片' },
];

function stageIndex(stage: CharacterDistillStage): number {
  if (stage === 'preprocess') return 0;
  if (stage === 'translate') return 1;
  if (stage === 'extract') return 2;
  if (stage === 'cards') return 3;
  if (stage === 'done') return 4;
  return -1;
}

function progressOf(task: CharacterDistillTask): number {
  if (task.stage === 'done') return 100;
  if (task.stage === 'failed' || task.stage === 'cancelled') return 0;
  if (!task.chunkTotal) return 3;
  const translateWeight = task.translate ? 33 : 0;
  const extractWeight = task.translate ? 34 : 67;
  const cardWeight = 28;
  const chunkRatio = Math.min(1, task.chunkDone / task.chunkTotal);
  const translateRatio = task.translate ? Math.min(1, task.translatedChunks / task.chunkTotal) : 1;
  const ready = task.roles.filter((role) => role.status === 'ready').length;
  const cardRatio = task.roles.length ? ready / task.roles.length : 0;
  const reached = stageIndex(task.stage);
  const base = 5;
  const total =
    base +
    translateWeight * (reached >= 2 ? 1 : translateRatio) +
    extractWeight * (reached >= 3 ? 1 : chunkRatio) +
    cardWeight * (reached >= 3 ? cardRatio : 0);
  return Math.min(99, Math.max(3, Math.round(total)));
}

function fileLabel(filePath: string): string {
  return filePath.split(/[\\/]/).pop() ?? filePath;
}

function timeLabel(at: number): string {
  return new Date(at).toLocaleTimeString('zh-CN', { hour12: false });
}

function roleSubtitle(role: DistilledRole): string {
  if (role.status === 'failed') return '生成失败';
  if (role.status === 'ready') return `出现 ${role.mentions} 次`;
  if (role.status === 'building') return '正在写卡片…';
  return '等待生成';
}

/** 顶部进度环：一条渐变描边，只动 stroke-dashoffset。 */
function ProgressRing({ value }: { value: number }) {
  const radius = 17;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="dw-ring" role="img" aria-label={`进度 ${value}%`}>
      <svg width="44" height="44" viewBox="0 0 44 44">
        <circle cx="22" cy="22" r={radius} fill="none" stroke="rgba(255,255,255,.10)" strokeWidth="3" />
        <motion.circle
          cx="22"
          cy="22"
          r={radius}
          fill="none"
          stroke="url(#dw-ring-gradient)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={false}
          animate={{ strokeDashoffset: circumference - (circumference * value) / 100 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          style={{ transform: 'rotate(-90deg)', transformOrigin: '50% 50%' }}
        />
        <defs>
          <linearGradient id="dw-ring-gradient" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--accent-color)" />
            <stop offset="100%" stopColor="var(--violet)" />
          </linearGradient>
        </defs>
      </svg>
      <span>{value}%</span>
    </div>
  );
}

/** 四节点管线：完成的节点之间，连线会流动。 */
function PipelineStrip({ task }: { task: CharacterDistillTask }) {
  const reached = stageIndex(task.stage);
  const finished = task.stage === 'done';
  return (
    <div className="dw-pipe">
      {PIPELINE.map((node, index) => {
        const skipped = node.id === 'translate' && !task.translate;
        const done = !skipped && (finished || reached > index);
        const active = !skipped && !finished && reached === index;
        let sub = '等待';
        if (skipped) sub = '已跳过';
        else if (done) sub = '完成';
        else if (active) {
          if (node.id === 'preprocess') sub = '切块中';
          else if (node.id === 'translate') sub = `${task.translatedChunks}/${task.chunkTotal} 块`;
          else if (node.id === 'extract') sub = `${task.chunkDone}/${task.chunkTotal} 块`;
          else sub = `${task.roles.filter((role) => role.status === 'ready').length}/${task.roles.length} 张`;
        }
        return (
          <Fragment key={node.id}>
            {index > 0 ? <span className={cn('dw-wire', (done || active) && 'is-flow')} aria-hidden="true" /> : null}
            <div className={cn('dw-node', done && 'is-done', active && 'is-active', skipped && 'is-skipped')}>
              <span className="dw-node-dot">
                {done ? <Check size={10} /> : active ? <Loader2 size={10} className="dw-spin" /> : index + 1}
              </span>
              <span className="dw-node-text">
                <b>{node.label}</b>
                <small>{sub}</small>
              </span>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}

function RoleCard({
  role,
  index,
  selectable,
  selected,
  onToggle,
}: {
  role: DistilledRole;
  index: number;
  selectable: boolean;
  selected: boolean;
  onToggle: () => void;
}) {
  const ready = role.status === 'ready';
  return (
    <motion.button
      type="button"
      layout
      className={cn('dw-card', ready && 'is-ready', selected && 'is-selected', role.status === 'failed' && 'is-failed')}
      initial={{ scale: 0.94, opacity: 0, y: 10 }}
      animate={{ scale: 1, opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 340, damping: 26, delay: Math.min(index * 0.04, 0.3) }}
      onClick={selectable ? onToggle : undefined}
      disabled={!selectable}
      title={selectable ? (selected ? '取消选择' : '选择这张卡') : '卡片还在生成'}
    >
      <span className="dw-card-who">
        <span className="dw-card-avatar">{ready ? role.name.slice(0, 1) : <Loader2 size={11} className="dw-spin" />}</span>
        <span className="dw-card-name">
          <b>{role.name}</b>
          {role.aliases.length ? <small>{role.aliases.slice(0, 2).join(' / ')}</small> : null}
        </span>
        {ready ? <span className={cn('dw-card-check', selected && 'is-on')}>{selected ? <Check size={10} /> : null}</span> : null}
      </span>
      <span className="dw-card-summary">{role.summary || (ready ? '（描述为空，可进编辑器补写）' : '正在从原文里整理这个人…')}</span>
      {role.quote ? (
        <span className="dw-card-quote">
          <Quote size={10} /> {role.quote}
        </span>
      ) : null}
      <span className="dw-card-foot">
        <span className={cn('dw-card-state', role.status === 'failed' && 'is-failed')}>{roleSubtitle(role)}</span>
        {role.error ? <span className="dw-card-err">{role.error}</span> : null}
      </span>
    </motion.button>
  );
}

export function DistillWizard() {
  const models = useStore((state) => state.models);
  const settings = useStore((state) => state.settings);
  const tasks = useStore((state) => state.characterDistillTasks);
  const startDistill = useStore((state) => state.startCharacterDistill);
  const cancelDistill = useStore((state) => state.cancelCharacterDistill);
  const refreshTasks = useStore((state) => state.refreshCharacterDistillTasks);
  const saveDistillCards = useStore((state) => state.saveDistillCards);
  const exportDistillCards = useStore((state) => state.exportDistillCards);
  const toast = useStore((state) => state.toast);
  const reduced = useReducedMotion();
  const duration = reduced ? 0 : motionDuration(settings.animationMode, 0.28);

  const [step, setStep] = useState<WizardStep>('config');
  const [direction, setDirection] = useState(1);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [sourcePath, setSourcePath] = useState<string | null>(null);
  const [sourceChars, setSourceChars] = useState<number | null>(null);
  const [translate, setTranslate] = useState(false);
  const [translateModelId, setTranslateModelId] = useState(GLOBAL_MODEL);
  const [distillModelId, setDistillModelId] = useState(GLOBAL_MODEL);
  const [glossary, setGlossary] = useState('');
  const [starting, setStarting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<DashTab>('log');

  const logRef = useRef<HTMLDivElement>(null);
  const lastStage = useRef<string | null>(null);

  const task = useMemo(() => tasks.find((item) => item.id === taskId) ?? null, [tasks, taskId]);

  useEffect(() => {
    void refreshTasks();
  }, [refreshTasks]);

  // Adopt a task that is still running (e.g. the workshop was closed and reopened).
  useEffect(() => {
    if (taskId) return;
    const live = tasks.find((item) => item.status !== 'finished');
    if (live) {
      setTaskId(live.id);
      setStep('run');
      setDirection(1);
    }
  }, [tasks, taskId]);

  // Follow the pipeline: when the card stage lands, switch to the result layout.
  useEffect(() => {
    if (!task) return;
    if (task.stage === 'done' && lastStage.current !== 'done') {
      setDirection(1);
      setStep('result');
      setSelected(new Set(task.roles.filter((role) => role.card).map((role) => role.id)));
      setTab('log');
    }
    lastStage.current = task.stage;
  }, [task]);

  useEffect(() => {
    const node = logRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [task?.logs.length, tab]);

  const modelOptions = useMemo(() => {
    const global = models.find((model) => model.id === settings.activeModelId) ?? models[0];
    return [
      {
        value: GLOBAL_MODEL,
        label: `当前全局模型${global ? ` · ${global.name}` : '（尚未设置）'}`,
        description: global ? `${PROVIDER_LABEL[global.provider] ?? global.provider} · ${global.model}` : undefined,
      },
      ...models.map((model) => ({
        value: model.id,
        label: model.name,
        description: `${PROVIDER_LABEL[model.provider] ?? model.provider} · ${model.model}`,
      })),
    ];
  }, [models, settings.activeModelId]);

  const running = task ? task.status !== 'finished' : false;
  const pct = task ? progressOf(task) : 0;
  const readyRoles = task?.roles.filter((role) => role.card) ?? [];
  const selectableCards = readyRoles.filter((role) => selected.has(role.id));
  const allSelected = readyRoles.length > 0 && selected.size === readyRoles.length;
  const preview = task?.preview ?? '';
  const logs = (task?.logs ?? []).slice(-90);
  const chunkStats = useMemo(() => {
    const chunks = task?.chunks ?? [];
    return {
      done: chunks.filter((chunk) => chunk.status === 'done').length,
      translated: chunks.filter((chunk) => chunk.status === 'translated').length,
      failed: chunks.filter((chunk) => chunk.status === 'failed').length,
      pending: chunks.filter((chunk) => chunk.status === 'pending').length,
    };
  }, [task?.chunks]);

  const pickSource = async () => {
    const file = await api.app.pickTextFile();
    if (!file) return;
    setSourcePath(file);
    try {
      const info = await api.app.skillSourceInfo(file, 'skill');
      setSourceChars(info.length);
    } catch {
      setSourceChars(null);
    }
  };

  const start = async () => {
    if (!sourcePath) {
      toast('先选择一个 .txt / .md 文本', 'info');
      return;
    }
    if (!models.length) {
      toast('还没有可用的模型：先到 设置 → 模型 里配置一个', 'info');
      return;
    }
    const before = useStore.getState().characterDistillTasks.map((item) => item.id);
    setStarting(true);
    try {
      await startDistill({
        sourcePath,
        translate,
        translateModelId: translateModelId === GLOBAL_MODEL ? null : translateModelId,
        distillModelId: distillModelId === GLOBAL_MODEL ? null : distillModelId,
        glossary: translate ? glossary : '',
      });
      const created = useStore.getState().characterDistillTasks.find((item) => !before.includes(item.id));
      if (created) {
        lastStage.current = null;
        setTaskId(created.id);
        setDirection(1);
        setStep('run');
        setTab('log');
      }
    } finally {
      setStarting(false);
    }
  };

  const reset = () => {
    setTaskId(null);
    setDirection(-1);
    setStep('config');
    setSourcePath(null);
    setSourceChars(null);
    setSelected(new Set());
    lastStage.current = null;
  };

  const toggleRole = (roleId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(roleId)) next.delete(roleId);
      else next.add(roleId);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected(allSelected ? new Set() : new Set(readyRoles.map((role) => role.id)));
  };

  const selectedDrafts = (): CharacterDraft[] =>
    selectableCards.map((role) => role.card).filter((card): card is CharacterDraft => Boolean(card));

  const saveSelected = async () => {
    const drafts = selectedDrafts();
    if (!drafts.length || busy) return;
    setBusy(true);
    try {
      await saveDistillCards(drafts);
    } finally {
      setBusy(false);
    }
  };

  const exportSelected = async () => {
    const drafts = selectedDrafts();
    if (!drafts.length || busy) return;
    setBusy(true);
    try {
      await exportDistillCards(drafts);
    } finally {
      setBusy(false);
    }
  };

  const paneMotion = {
    initial: { opacity: 0, x: reduced ? 0 : direction * 40 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: reduced ? 0 : direction * -40 },
    transition: { duration, ease: [0.16, 1, 0.3, 1] } as Transition,
  };

  const showDash = step !== 'config' && task;
  const runNote = (() => {
    if (!task) return '';
    if (task.stage === 'failed') return task.error ?? '蒸馏失败';
    if (task.stage === 'cancelled') return '已取消';
    if (task.stage === 'done') return `识别出 ${task.roles.length} 个角色，${readyRoles.length} 张卡已就绪`;
    if (task.stage === 'extract') return `正在提炼第 ${task.chunkDone}/${task.chunkTotal} 块`;
    if (task.stage === 'translate') return `正在翻译第 ${task.translatedChunks}/${task.chunkTotal} 块`;
    if (task.stage === 'cards') return `正在生成卡片 ${readyRoles.length}/${task.roles.length}`;
    return '正在切块与预览…';
  })();

  if (!showDash) {
    return (
      <section className="dw">
        <motion.div key="config" className="dw-setup" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration, ease: [0.16, 1, 0.3, 1] }}>
          <header className="dw-hero">
            <span className="dw-eyebrow">
              <Sparkles size={12} /> 蒸馏工坊
            </span>
            <h3>把一部小说，炼成能对话的角色</h3>
            <p>
              全文蒸馏，按所选模型的上下文自动切块，不需要手动选段。跑完之后每张卡都能进编辑器逐项改写，
              也可以直接批量入库或导出。
            </p>
          </header>

          <div className="dw-setup-card">
            <div className="dw-field">
              <span className="dw-label">源文本</span>
              <button type="button" className={cn('dw-file', sourcePath && 'is-picked')} onClick={() => void pickSource()}>
                <FileText size={15} />
                <span className="dw-name">{sourcePath ? fileLabel(sourcePath) : '选择 .txt / .md 文件'}</span>
                <span className="dw-pick">
                  <Upload size={12} /> 浏览
                </span>
              </button>
              <small className="dw-meta">
                {sourceChars
                  ? `共 ${sourceChars.toLocaleString()} 字 · 全文蒸馏，按模型上下文自动切块`
                  : '剧本、小说、翻译稿都行；400 字以上才会开始提炼。'}
              </small>
            </div>

            <div className="dw-grid">
              <div className="dw-field">
                <span className="dw-label">提炼模型</span>
                <CustomSelect
                  value={distillModelId}
                  options={modelOptions}
                  onChange={setDistillModelId}
                  ariaLabel="提炼模型"
                  menuWidth={320}
                />
                <small className="dw-meta">负责读原文、抽角色、写卡片。</small>
              </div>
              <div className="dw-field">
                <span className="dw-label">翻译模型</span>
                <CustomSelect
                  value={translateModelId}
                  options={modelOptions}
                  onChange={setTranslateModelId}
                  ariaLabel="翻译模型"
                  disabled={!translate}
                  menuWidth={320}
                />
                <small className="dw-meta">日文 / 英文原文才需要；中文稿可以直接跳过。</small>
              </div>
            </div>

            <div className="dw-toggle">
              <button
                type="button"
                className={cn('dw-switch', translate && 'is-on')}
                onClick={() => setTranslate((prev) => !prev)}
                aria-pressed={translate}
                aria-label="启用翻译"
              >
                <span className="dw-switch-thumb" />
              </button>
              <div>
                <b>先翻译再提炼</b>
                <small>关掉的话，原文直接进提炼；译文只用于阅读，不改动源文件。</small>
              </div>
            </div>

            <AnimatePresence initial={false}>
              {translate ? (
                <motion.div
                  key="glossary"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: duration * 0.8 }}
                  className="dw-glossary"
                >
                  <span className="dw-label">术语表（可选）</span>
                  <textarea
                    value={glossary}
                    onChange={(event) => setGlossary(event.target.value)}
                    placeholder={'每行一条，例如：\n羽入 = 羽入\n雏见泽 = 雏见泽村'}
                    rows={4}
                  />
                  <small className="dw-meta">翻译时随每一块一起下发，专有名词按这里的写法保留。</small>
                </motion.div>
              ) : null}
            </AnimatePresence>

            <footer className="dw-setup-foot">
              <small className="dw-meta">全部走你已配置的模型，不经过任何第三方服务。</small>
              <button type="button" className="dw-btn" onClick={() => void start()} disabled={starting || !sourcePath}>
                {starting ? <Loader2 size={13} className="dw-spin" /> : <Play size={13} />}
                开始蒸馏
              </button>
            </footer>
          </div>
        </motion.div>
      </section>
    );
  }

  const dash = task as CharacterDistillTask;

  return (
    <section className="dw">
      <AnimatePresence mode="wait" custom={direction} initial={false}>
        <motion.div key="dash" className="dw-dash" {...paneMotion}>
          <header className="dw-bar">
            <button type="button" className="dw-back" onClick={reset} aria-label="回到配置">
              <ArrowLeft size={14} />
            </button>
            <span className={cn('dw-live', running && 'is-live')} aria-hidden="true" />
            <div className="dw-bar-title">
              <b>{dash.sourceName}</b>
              <small>
                {dash.sourceChars.toLocaleString()} 字 · {dash.chunkTotal} 块 · {dash.distillModelName}
                {dash.translate ? ` ⇄ ${dash.translateModelName}` : ''}
              </small>
            </div>
            <span className={cn('dw-tag', dash.stage === 'done' && 'is-done', (dash.stage === 'failed' || dash.stage === 'cancelled') && 'is-bad')}>
              {dash.stage === 'done' ? '已完成' : dash.stage === 'failed' ? '失败' : dash.stage === 'cancelled' ? '已取消' : '提炼中'}
            </span>
            <ProgressRing value={pct} />
          </header>

          <PipelineStrip task={dash} />

          {dash.error && (dash.stage === 'failed' || dash.stage === 'cancelled') ? (
            <div className="dw-error">
              <AlertTriangle size={13} /> {dash.error}
            </div>
          ) : null}

          <div className="dw-split">
            <section className="dw-left">
              <div className="dw-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={tab === 'log'} className={cn('dw-tab', tab === 'log' && 'is-on')} onClick={() => setTab('log')}>
                  <ScrollText size={12} /> 实时日志
                </button>
                <button type="button" role="tab" aria-selected={tab === 'text'} className={cn('dw-tab', tab === 'text' && 'is-on')} onClick={() => setTab('text')}>
                  <FileText size={12} /> 原文
                </button>
                <button type="button" role="tab" aria-selected={tab === 'chunks'} className={cn('dw-tab', tab === 'chunks' && 'is-on')} onClick={() => setTab('chunks')}>
                  <Layers size={12} /> 分块 {chunkStats.done + chunkStats.failed}/{dash.chunkTotal}
                </button>
              </div>

              {tab === 'log' ? (
                <div className="dw-term" ref={logRef}>
                  {logs.map((entry) => (
                    <motion.div
                      key={entry.seq}
                      className={cn('dw-line', `is-${entry.kind}`)}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: reduced ? 0 : 0.18 }}
                    >
                      <span className="dw-line-t">{timeLabel(entry.at)}</span>
                      <span className="dw-line-x">{entry.text}</span>
                    </motion.div>
                  ))}
                  {!logs.length ? <div className="dw-line is-info">等待第一块…</div> : null}
                </div>
              ) : null}

              {tab === 'text' ? (
                <div className="dw-preview">
                  <div className="dw-preview-body">{preview}</div>
                  <motion.span
                    className="dw-scan"
                    aria-hidden="true"
                    animate={reduced ? {} : { y: ['-40%', '140%'] }}
                    transition={{ duration: 3.4, repeat: Infinity, ease: 'linear' }}
                  />
                  <span className="dw-preview-tag">原文前 {preview.length} 字</span>
                </div>
              ) : null}

              {tab === 'chunks' ? (
                <div className="dw-chunks">
                  <div className="dw-chunks-meta">
                    完成 {chunkStats.done} · 待提炼 {chunkStats.translated} · 未处理 {chunkStats.pending}
                    {chunkStats.failed ? ` · 失败 ${chunkStats.failed}` : ''}
                  </div>
                  <div className="dw-chunk-grid">
                    {dash.chunks.map((chunk, index) => (
                      <motion.span
                        key={chunk.index}
                        className={cn('dw-chunk', `is-${chunk.status}`)}
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: Math.min(index * 0.008, 0.2), duration: reduced ? 0 : 0.18 }}
                        title={`第 ${chunk.index + 1} 块 · ${chunk.status}`}
                      >
                        {chunk.index + 1}
                      </motion.span>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>

            <section className="dw-right">
              <div className="dw-right-head">
                <b>角色卡</b>
                <span>
                  {readyRoles.length} / {dash.roles.length || '—'} 张就绪
                </span>
              </div>
              <div className="dw-wall">
                {dash.roles.map((role, index) => (
                  <RoleCard
                    key={role.id}
                    role={role}
                    index={index}
                    selectable={step === 'result' && Boolean(role.card)}
                    selected={selected.has(role.id)}
                    onToggle={() => toggleRole(role.id)}
                  />
                ))}
                {dash.stage === 'cards' && dash.roles.length === 0 ? <div className="dw-card is-ghost">正在确定角色名单…</div> : null}
                {!dash.roles.length && dash.stage !== 'cards' ? <div className="dw-card is-ghost">还没识别出角色，日志里会有每一块的进度。</div> : null}
              </div>
            </section>
          </div>

          <footer className="dw-actionbar">
            {step === 'result' ? (
              <>
                <button type="button" className="dw-btn is-ghost" onClick={toggleAll} disabled={!readyRoles.length}>
                  {allSelected ? '清空选择' : '全选'}
                </button>
                <span className="dw-count">
                  <b>{selected.size}</b> / {readyRoles.length} 张已选
                </span>
                <span className="dw-spacer" />
                <button type="button" className="dw-btn is-ghost" onClick={reset}>
                  再来一篇
                </button>
                <button type="button" className="dw-btn is-ghost" onClick={() => void exportSelected()} disabled={!selectableCards.length || busy}>
                  <Download size={13} /> 批量导出
                </button>
                <button type="button" className="dw-btn" onClick={() => void saveSelected()} disabled={!selectableCards.length || busy}>
                  {busy ? <Loader2 size={13} className="dw-spin" /> : <Users size={13} />}
                  批量存入角色库
                </button>
              </>
            ) : (
              <>
                <span className="dw-count">{runNote}</span>
                <span className="dw-spacer" />
                <button type="button" className="dw-btn is-ghost" onClick={() => taskId && void cancelDistill(taskId)} disabled={!running}>
                  <Square size={12} /> 取消任务
                </button>
              </>
            )}
          </footer>
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
