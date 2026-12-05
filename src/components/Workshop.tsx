import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ExternalLink,
  FlaskConical,
  Import,
  ShieldAlert,
  Sparkles,
  Users,
  Wand2,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { api } from '@/lib/bridge';
import { useStore, type WorkshopTab } from '@/store/useStore';
import { Avatar, ModalShell } from './ui';
import { DistillWizard } from './DistillWizard';
import { cn, motionDuration } from '@/lib/utils';

/**
 * Workshop = 发现入口, not a storefront. Everything here either opens an
 * external site in the system browser or hands a local template to the normal
 * character editor — no silent downloads, no scraping.
 *
 * 「蒸馏」独立成标签页：它是唯一会长时间占用模型的任务，不该混在「生成」里。
 */
const ROUTES: Array<{
  name: string;
  url: string;
  tag: string;
  note: string;
}> = [
  {
    name: 'Chub AI',
    url: 'https://chub.ai/characters',
    tag: '角色卡',
    note: '社区角色卡最大的聚集地，可直接下载 PNG 卡。需要用站内搜索确认内容分级。',
  },
  {
    name: 'SillyTavern 文档',
    url: 'https://docs.sillytavern.app/usage/core-concepts/characterdesign/',
    tag: '怎么写卡',
    note: '角色卡字段的权威说明。写卡之前读一遍 Description / First Message 的分工。',
  },
  {
    name: '酒馆 Discord 中文频道',
    url: 'https://discord.com/invite/sillytavern',
    tag: '交流',
    note: '找卡、问参数、看别人怎么拆提示词的地方；讨论质量参差，自行判断。',
  },
];

const STYLE_PRESETS = [
  { id: 'slowburn', label: '慢热', hint: '关系推进以月为单位，先建立日常' },
  { id: 'rival', label: '宿敌', hint: '对抗中产生理解，嘴上不饶人' },
  { id: 'mystery', label: '悬疑', hint: '每轮透露一条线索，角色隐瞒动机' },
  { id: 'daily', label: '日常', hint: '低冲突，重点在生活细节' },
] as const;

const TABS: Array<[WorkshopTab, string, ReactNode]> = [
  ['routes', '去处', <ExternalLink key="routes" size={13} />],
  ['characters', '精选', <Users key="characters" size={13} />],
  ['generate', '生成', <Wand2 key="generate" size={13} />],
  ['distill', '蒸馏', <FlaskConical key="distill" size={13} />],
  ['import', '导入', <Import key="import" size={13} />],
];

export function Workshop() {
  const modal = useStore((state) => state.modal);
  const closeModal = useStore((state) => state.closeModal);
  const openModal = useStore((state) => state.openModal);
  const characters = useStore((state) => state.characters);
  const saveCharacter = useStore((state) => state.saveCharacter);
  const importCharacter = useStore((state) => state.importCharacter);
  const toast = useStore((state) => state.toast);
  const settings = useStore((state) => state.settings);
  const reduced = useReducedMotion();
  const duration = reduced ? 0 : motionDuration(settings.animationMode, 0.2);

  const initialTab: WorkshopTab = modal?.type === 'workshop' ? modal.tab ?? 'routes' : 'routes';
  const [tab, setTab] = useState<WorkshopTab>(initialTab);
  const [idea, setIdea] = useState('');
  const [style, setStyle] = useState<(typeof STYLE_PRESETS)[number]['id']>('slowburn');
  const [busy, setBusy] = useState(false);

  const createFromTemplate = async () => {
    const trimmed = idea.trim();
    if (trimmed.length < 6) {
      toast('至少写一句话描述这个角色', 'info');
      return;
    }
    const preset = STYLE_PRESETS.find((item) => item.id === style) ?? STYLE_PRESETS[0];
    const name = trimmed.slice(0, 12).replace(/[，。,.！!？?\s].*$/, '') || '未命名角色';
    setBusy(true);
    try {
      const character = await saveCharacter({
        name,
        age: '',
        identity: preset.label,
        appearance: '',
        personality: `${preset.label}：${preset.hint}`,
        speechStyle: '',
        background: trimmed,
        scenario: `${trimmed}。故事从一个平静的傍晚开始。`,
        currentGoal: '',
        secret: '',
        taboos: '',
        relation: '初次见面',
        examples: '{{user}}：今天怎么样？\n{{char}}：（没有立刻回答，先把杯子推过来）「老样子。」',
        greeting: `（${name}放下手里的东西，看了你一眼。）\n\n「……你来啦。」`,
        altGreetings: [],
        systemPrompt: '',
        creatorNotes: '由工坊模板生成，欢迎改写。',
        tags: [preset.label],
        defaultState: null,
        worldbookId: null,
        defaultModelId: null,
        sourceFormat: 'native',
      });
      if (character) {
        closeModal();
        openModal({ type: 'character', characterId: character.id });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      open
      onClose={closeModal}
      width={880}
      className="workshop-modal"
      labelledBy="workshop-title"
    >
      <header className="modal-head">
        <div>
          <h2 id="workshop-title">工坊</h2>
          <p>找到角色、生成起点、把长文蒸馏成角色，或者把外面的卡带进来。</p>
        </div>
        <button type="button" className="icon-btn" onClick={closeModal} title="关闭">
          ×
        </button>
      </header>

      <nav className="workshop-tabs" role="tablist" aria-label="工坊分区">
        {TABS.map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={cn('workshop-tab', tab === id && 'is-active')}
            onClick={() => setTab(id)}
          >
            {icon}
            {label}
            {tab === id ? (
              <motion.span
                className="workshop-tab-underline"
                layoutId="workshop-tab-underline"
                transition={
                  reduced
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 520, damping: 38, mass: 0.7 }
                }
              />
            ) : null}
          </button>
        ))}
      </nav>

      <div className="modal-body workshop-body">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab}
            className="workshop-pane"
            role="tabpanel"
            initial={{ opacity: 0, y: reduced ? 0 : 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduced ? 0 : -8 }}
            transition={{ duration, ease: 'easeOut' }}
          >
            {tab === 'routes' ? (
              <section className="workshop-section">
                <p className="workshop-hint">
                  这些是外部站点，会在系统浏览器里打开。织梦不会替你下载任何文件，也不对站内内容分级负责。
                </p>
                <div className="route-grid">
                  {ROUTES.map((route) => (
                    <button
                      key={route.url}
                      type="button"
                      className="route-card"
                      onClick={() => void api.app.openExternal(route.url)}
                    >
                      <div className="route-card-head">
                        <strong>{route.name}</strong>
                        <span className="route-tag">{route.tag}</span>
                      </div>
                      <p>{route.note}</p>
                      <span className="route-open">
                        打开 <ExternalLink size={12} />
                      </span>
                    </button>
                  ))}
                </div>
                <p className="workshop-foot-note">
                  <ShieldAlert size={13} /> 下载的 PNG 卡请只导入你信任的来源；卡里可以内嵌世界书与提示词。
                </p>
              </section>
            ) : null}

            {tab === 'characters' ? (
              <section className="workshop-section">
                <p className="workshop-hint">你已经拥有的角色。点一下直接开始新会话。</p>
                <div className="workshop-character-grid">
                  {characters.map((character) => (
                    <button
                      key={character.id}
                      type="button"
                      className="workshop-character"
                      onClick={() => {
                        closeModal();
                        void useStore.getState().createChat(character.id);
                      }}
                    >
                      <Avatar name={character.name} path={character.avatarPath} size={52} square />
                      <strong>{character.name}</strong>
                      <small>{character.identity || '未设定'}</small>
                    </button>
                  ))}
                  {!characters.length ? (
                    <p className="workshop-empty">还没有角色，去「导入」标签带一张卡进来。</p>
                  ) : null}
                </div>
              </section>
            ) : null}

            {tab === 'generate' ? (
              <section className="workshop-section">
                <p className="workshop-hint">
                  用一句话起个头，织梦会按所选节奏生成一张可编辑的角色卡——不是黑盒产物，生成后直接进编辑器。
                </p>
                <label className="field">
                  <span>你想要的角色</span>
                  <textarea
                    rows={3}
                    value={idea}
                    placeholder="例：在旧书店打工的大学生，话很少，但记得每个客人上次买过什么。"
                    onChange={(event) => setIdea(event.target.value)}
                  />
                </label>
                <div className="style-chips">
                  {STYLE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={cn('chip', style === preset.id && 'is-active')}
                      onClick={() => setStyle(preset.id)}
                      title={preset.hint}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="workshop-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => void createFromTemplate()}
                  >
                    <Sparkles size={14} /> 生成角色卡
                  </button>
                  <span className="workshop-foot-note">只做模板拼装，不消耗模型额度。</span>
                </div>
              </section>
            ) : null}

            {tab === 'distill' ? (
              <section className="workshop-section">
                <DistillWizard />
              </section>
            ) : null}

            {tab === 'import' ? (
              <section className="workshop-section">
                <p className="workshop-hint">支持 SillyTavern v2 / v3 角色卡：PNG（内嵌 JSON）或 JSON。</p>
                <button type="button" className="import-drop" onClick={() => void importCharacter()}>
                  <Import size={22} />
                  <strong>选择角色卡文件</strong>
                  <small>PNG / JSON · 内嵌世界书会被一并导入</small>
                </button>
                <div className="import-notes">
                  <h4>导入前需要知道</h4>
                  <ul>
                    <li>同名角色不会被覆盖，会另存一份。</li>
                    <li>卡里的 system prompt 会保留，但默认不启用。</li>
                    <li>联网图片链接会被阻止，请在编辑器里换成本地头像。</li>
                  </ul>
                </div>
              </section>
            ) : null}
          </motion.div>
        </AnimatePresence>
      </div>
    </ModalShell>
  );
}
