import {
  Activity,
  ChevronRight,
  Cpu,
  Database,
  FolderOpen,
  Gauge,
  HardDrive,
  Info,
  Layers,
  Monitor,
  Moon,
  Palette,
  Save,
  ShieldCheck,
  Sparkles,
  Sun,
  Wand2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useStore } from '@/store/useStore';
import { api, isElectron } from '@/lib/bridge';
import { CONTENT_MODE_META, THEME_PALETTES } from '@shared/constants';
import type { AnimationMode, ContentMode } from '@shared/types';
import { Badge, ModalShell, Switch } from './ui';
import { ModelsSettings } from './ModelsSettings';
import { PromptSettings } from './PromptSettings';
import { cn, motionDuration } from '@/lib/utils';

type SettingsTab = 'models' | 'prompts' | 'general' | 'motion' | 'data' | 'about';

const TABS: Array<{ id: SettingsTab; label: string; icon: typeof Cpu; description: string }> = [
  { id: 'models', label: '模型', icon: Cpu, description: '连接 Ollama 或 OpenAI 兼容接口' },
  { id: 'prompts', label: '提示词', icon: Wand2, description: '编辑层、顺序与独立模板' },
  { id: 'general', label: '通用', icon: Gauge, description: '内容、自动更新与输入行为' },
  { id: 'motion', label: '动效', icon: Activity, description: '动画节奏与流式刷新' },
  { id: 'data', label: '数据', icon: Database, description: '本地数据库与导出' },
  { id: 'about', label: '关于', icon: Info, description: '版本与技术栈' },
];

export function SettingsModal() {
  const modal = useStore((state) => state.modal);
  const closeModal = useStore((state) => state.closeModal);
  const animationMode = useStore((state) => state.settings.animationMode);
  const [tab, setTab] = useState<SettingsTab>('models');
  const prefersReduced = useReducedMotion();
  const reduced = prefersReduced || animationMode === 'off';
  const paneDuration = reduced ? 0 : motionDuration(animationMode, 0.2);
  const offset = reduced ? 0 : 8;

  const open = modal?.type === 'settings';
  const requestedTab = modal?.type === 'settings' ? modal.tab : undefined;

  useEffect(() => {
    if (open && requestedTab) setTab(requestedTab);
  }, [open, requestedTab]);

  return (
    <ModalShell open={open} onClose={closeModal} width={1220} className="settings-modal">
      <div className="settings-layout">
        <aside className="settings-nav">
          <div className="settings-nav-head">
            <span className="brand-mark small">
              <svg viewBox="0 0 24 24" width="15" height="15">
                <path d="M12 2.8 21.2 12 12 21.2 2.8 12Z" fill="none" stroke="currentColor" strokeWidth="1.2" />
                <path d="M4.6 12h14.8M12 4.6v14.8" stroke="currentColor" strokeWidth=".8" opacity=".7" />
              </svg>
            </span>
            <div>
              <strong>设置</strong>
              <span>LOOM PREFERENCES</span>
            </div>
          </div>
          <nav>
            {TABS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={cn('settings-nav-item', tab === item.id && 'is-active')}
                  onClick={() => setTab(item.id)}
                >
                  <Icon size={16} />
                  <span>{item.label}</span>
                  <ChevronRight size={13} className="settings-nav-chevron" />
                </button>
              );
            })}
          </nav>
          <div className="settings-nav-foot">
            <ShieldCheck size={13} />
            <p>本地优先。API Key 加密存储，聊天数据不会上传。</p>
          </div>
        </aside>

        <div className="settings-main">
          <header className="settings-main-head">
            <div>
              <span className="modal-eyebrow">{tab.toUpperCase()}</span>
              <h2>{TABS.find((item) => item.id === tab)?.label}</h2>
              <p>{TABS.find((item) => item.id === tab)?.description}</p>
            </div>
            <button type="button" className="icon-btn" onClick={closeModal} aria-label="关闭设置">
              <X size={17} />
            </button>
          </header>
          <div className={cn('settings-content', (tab === 'models' || tab === 'prompts') && 'is-full')}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={tab}
                className="settings-pane"
                initial={{ opacity: 0, y: offset }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -offset }}
                transition={{ duration: paneDuration, ease: 'easeOut' }}
              >
                {tab === 'models' ? <ModelsSettings /> : null}
                {tab === 'prompts' ? <PromptSettings /> : null}
                {tab === 'general' ? <GeneralSettings onOpenData={() => setTab('data')} /> : null}
                {tab === 'motion' ? <MotionSettings /> : null}
                {tab === 'data' ? <DataSettings /> : null}
                {tab === 'about' ? <AboutSettings /> : null}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}

function GeneralSettings({ onOpenData }: { onOpenData: () => void }) {
  const settings = useStore((state) => state.settings);
  const updateSettings = useStore((state) => state.updateSettings);
  const [displayName, setDisplayName] = useState(settings.userDisplayName);
  const [every, setEvery] = useState(String(settings.autoSummaryEvery));

  useEffect(() => setDisplayName(settings.userDisplayName), [settings.userDisplayName]);
  useEffect(() => setEvery(String(settings.autoSummaryEvery)), [settings.autoSummaryEvery]);

  return (
    <div className="settings-page">
      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h3>色板</h3>
            <p>色板只改颜色，不改字号与布局。「跟随系统」会在深/浅两套里自动挑一套。</p>
          </div>
          <Palette size={18} />
        </div>
        <div className="settings-theme-grid">
          {THEME_PALETTES.map((palette) => {
            const active = (settings.theme ?? 'deepSpace') === palette.id;
            return (
              <button
                key={palette.id}
                type="button"
                className={cn('settings-theme-card', active && 'is-active')}
                onClick={() => void updateSettings({ theme: palette.id })}
                aria-pressed={active}
              >
                <span className="settings-theme-swatches">
                  {palette.swatches.map((color) => (
                    <i key={color} style={{ background: color }} />
                  ))}
                </span>
                <strong>{palette.label}</strong>
                <span>{palette.hint}</span>
              </button>
            );
          })}
          <button
            type="button"
            className={cn('settings-theme-card is-system', settings.theme === 'system' && 'is-active')}
            onClick={() => void updateSettings({ theme: 'system' })}
            aria-pressed={settings.theme === 'system'}
          >
            <span className="settings-theme-swatches">
              <i className="split" />
            </span>
            <strong>跟随系统</strong>
            <span>深色/浅色自动切换</span>
          </button>
        </div>
        <div className="settings-accent-row">
          <span className="field-label">强调色</span>
          <input
            type="color"
            value={settings.customAccent ?? '#7c9cff'}
            onChange={(event) => void updateSettings({ customAccent: event.target.value })}
            title="自定义强调色"
          />
          <div className="settings-accent-dots">
            {['#7c9cff', '#5b8def', '#e08a5b', '#8fbf8f', '#c98ab8', '#d9b45b'].map((color) => (
              <button
                key={color}
                type="button"
                style={{ background: color }}
                className={cn(settings.customAccent === color && 'is-active')}
                onClick={() => void updateSettings({ customAccent: color })}
                aria-label={`强调色 ${color}`}
              />
            ))}
          </div>
          <button
            type="button"
            className="text-btn"
            disabled={!settings.customAccent}
            onClick={() => void updateSettings({ customAccent: null })}
          >
            恢复色板默认
          </button>
        </div>
        <label className="field narrow">
          <span className="field-label">界面密度</span>
          <div className="segmented">
            {(
              [
                ['simple', '简洁'],
                ['detailed', '详细'],
              ] as Array<['simple' | 'detailed', string]>
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={cn('segmented-item', (settings.uiMode ?? 'simple') === value && 'is-active')}
                onClick={() => void updateSettings({ uiMode: value })}
              >
                {label}
              </button>
            ))}
          </div>
        </label>
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h3>内容模式</h3>
            <p>作为系统提示词的一层注入，影响角色回应的边界与描写尺度。</p>
          </div>
          <Palette size={16} />
        </div>
        <div className="content-mode-grid">
          {(Object.keys(CONTENT_MODE_META) as ContentMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              className={cn('content-mode-card', settings.contentMode === mode && 'is-active')}
              onClick={() => void updateSettings({ contentMode: mode })}
            >
              <span className={cn('mode-dot', `mode-${mode}`)} />
              <strong>{CONTENT_MODE_META[mode].label}</strong>
              <p>{CONTENT_MODE_META[mode].description}</p>
            </button>
          ))}
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h3>身份</h3>
            <p>未设置用户人设时，AI 会用这个名字称呼你。</p>
          </div>
        </div>
        <label className="field narrow">
          <span className="field-label">显示名称</span>
          <div className="inline-save-input">
            <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="旅人" />
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={displayName === settings.userDisplayName}
              onClick={() => void updateSettings({ userDisplayName: displayName.trim() || '旅人' })}
            >
              <Save size={12} /> 保存
            </button>
          </div>
        </label>
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h3>自动更新</h3>
            <p>正文流式结束后，使用独立请求维护状态与记忆，不阻塞对话。</p>
          </div>
          <Badge tone="violet">独立请求</Badge>
        </div>
        <SettingRow
          title="自动更新场景状态"
          description="每轮回复后更新地点、时间、好感度、任务与物品。"
          checked={settings.autoState}
          onChange={(value) => void updateSettings({ autoState: value })}
        />
        <SettingRow
          title="自动整理长期记忆"
          description="定期压缩剧情摘要，并提取值得长期保留的事实。"
          checked={settings.autoSummary}
          onChange={(value) => void updateSettings({ autoSummary: value })}
        />
        <div className="inline-setting">
          <div>
            <strong>整理间隔</strong>
            <span>每 N 轮助手回复触发一次自动记忆。</span>
          </div>
          <div className="inline-setting-control">
            <input
              type="number"
              min={4}
              max={80}
              value={every}
              onChange={(event) => setEvery(event.target.value)}
              onBlur={() => void updateSettings({ autoSummaryEvery: Math.max(4, Math.min(80, Number(every) || 12)) })}
            />
            <span>轮</span>
          </div>
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h3>输入与显示</h3>
            <p>只影响界面，不会改变提示词。</p>
          </div>
        </div>
        <SettingRow
          title="Enter 发送消息"
          description="关闭后使用 Ctrl / Cmd + Enter 发送，Enter 换行。"
          checked={settings.sendOnEnter}
          onChange={(value) => void updateSettings({ sendOnEnter: value })}
        />
        <SettingRow
          title="显示 token 计数"
          description="在消息底部显示模型名与估算 tokens。"
          checked={settings.showTokenCounts}
          onChange={(value) => void updateSettings({ showTokenCounts: value })}
        />
      </section>

      <button type="button" className="settings-data-link" onClick={onOpenData}>
        <HardDrive size={14} /> 查看数据目录与本地数据库 <ChevronRight size={13} />
      </button>
    </div>
  );
}

function MotionSettings() {
  const settings = useStore((state) => state.settings);
  const updateSettings = useStore((state) => state.updateSettings);
  const [previewKey, setPreviewKey] = useState(0);
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const modes: Array<{ id: AnimationMode; label: string; desc: string; time: string }> = [
    { id: 'smooth', label: '平滑', desc: '完整的抽屉与消息入场动画。', time: '240 / 160 / 180ms' },
    { id: 'standard', label: '标准', desc: '缩短动画时长，适合频繁操作。', time: '172 / 115 / 130ms' },
    { id: 'off', label: '关闭', desc: '仅保留必要的透明度切换。', time: '0ms' },
  ];

  return (
    <div className="settings-page">
      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h3>动画模式</h3>
            <p>所有 UI 动画只使用 transform 与 opacity，不触发布局。</p>
          </div>
          <Activity size={16} />
        </div>
        <div className="motion-mode-grid">
          {modes.map((mode) => (
            <button
              key={mode.id}
              type="button"
              className={cn('motion-mode-card', settings.animationMode === mode.id && 'is-active')}
              onClick={() => void updateSettings({ animationMode: mode.id })}
            >
              <span className="motion-swatch">
                <i />
                <i />
                <i />
              </span>
              <strong>{mode.label}</strong>
              <p>{mode.desc}</p>
              <small>{mode.time}</small>
            </button>
          ))}
        </div>
        {reduced ? (
          <p className="settings-inline-warning">
            <Monitor size={13} /> 系统偏好设置为“减少动态效果”，动画会自动降级。
          </p>
        ) : null}
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h3>动画预览</h3>
            <p>点击重放。抽屉 240ms ease-out，消息 160ms，提示 180ms。</p>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setPreviewKey((value) => value + 1)}>
            <Sparkles size={12} /> 重放
          </button>
        </div>
        <div className="motion-preview-stage">
          <div
            className="motion-preview-drawer"
            key={`drawer-${previewKey}`}
            style={{ animationDuration: `${motionDuration(settings.animationMode, 0.24)}s` }}
          >
            <span />
            <span />
            <span />
          </div>
          <div className="motion-preview-message" key={`message-${previewKey}`} style={{ animationDuration: `${motionDuration(settings.animationMode, 0.16)}s` }}>
            <span className="motion-preview-avatar" />
            <div>
              <i style={{ width: '42%' }} />
              <i style={{ width: '86%' }} />
              <i style={{ width: '64%' }} />
            </div>
          </div>
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h3>流式刷新</h3>
            <p>主进程每 55ms 推送一次增量，渲染层按此间隔批量合并，避免高频重渲染。</p>
          </div>
          <Badge tone="neutral">{settings.streamingIntervalMs} ms</Badge>
        </div>
        <div className="slider-field">
          <div className="slider-field-head">
            <span>渲染批量间隔</span>
            <strong>{settings.streamingIntervalMs} ms</strong>
          </div>
          <input
            type="range"
            min={60}
            max={200}
            step={10}
            value={settings.streamingIntervalMs}
            onChange={(event) => void updateSettings({ streamingIntervalMs: Number(event.target.value) })}
          />
          <p>默认 90ms。低配设备可调高以减少渲染压力。</p>
        </div>
      </section>
    </div>
  );
}

function DataSettings() {
  const dataDir = useStore((state) => state.dataDir);
  const platform = useStore((state) => state.platform);
  const characters = useStore((state) => state.characters);
  const chats = useStore((state) => state.chats);
  const worldbooks = useStore((state) => state.worldbooks);
  const models = useStore((state) => state.models);
  const presets = useStore((state) => state.presets);
  const bundle = useStore((state) => state.bundle);
  const toast = useStore((state) => state.toast);
  const dbPath = platform === 'win32' ? `${dataDir}\\loom.db` : `${dataDir}/loom.db`;

  return (
    <div className="settings-page">
      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h3>本地数据</h3>
            <p>所有数据仅存储在这台电脑。备份时复制整个数据目录即可。</p>
          </div>
          <HardDrive size={16} />
        </div>
        <div className="data-path-box">
          <FolderOpen size={15} />
          <code>{dataDir || '浏览器预览：数据保存在内存中'}</code>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              void api.app.copyText(dataDir);
              toast('数据目录已复制', 'success');
            }}
          >
            复制
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void api.app.openDataDir()}>
            打开目录
          </button>
        </div>
        <div className="data-grid">
          <div>
            <span>SQLite 数据库</span>
            <code>{dbPath}</code>
          </div>
          <div>
            <span>角色卡头像</span>
            <code>{platform === 'win32' ? `${dataDir}\\assets\\cards` : `${dataDir}/assets/cards`}</code>
          </div>
        </div>
        <div className="data-live-counts">
          <div>
            <strong>{characters.length}</strong>
            <span>角色</span>
          </div>
          <div>
            <strong>{chats.length}</strong>
            <span>会话</span>
          </div>
          <div>
            <strong>{worldbooks.length}</strong>
            <span>世界书</span>
          </div>
          <div>
            <strong>{models.length}</strong>
            <span>模型</span>
          </div>
          <div>
            <strong>{presets.length}</strong>
            <span>预设</span>
          </div>
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h3>导出</h3>
            <p>导出为 SillyTavern 兼容 JSON，便于迁移或备份。</p>
          </div>
        </div>
        <div className="data-export-row">
          <div>
            <strong>当前会话</strong>
            <span>{bundle?.chat.title ?? '尚未打开会话'}</span>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={!bundle}
            onClick={async () => {
              if (!bundle) return;
              const file = await api.chats.exportJson(bundle.chat.id);
              if (file) toast('会话已导出', 'success');
            }}
          >
            导出 JSON
          </button>
        </div>
        <div className="data-export-row">
          <div>
            <strong>角色卡</strong>
            <span>{bundle?.character.name ?? '尚未打开会话'}</span>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={!bundle}
            onClick={async () => {
              if (!bundle) return;
              const file = await api.characters.exportJson(bundle.character.id);
              if (file) toast('角色卡已导出', 'success');
            }}
          >
            导出 JSON
          </button>
        </div>
      </section>

      <section className="settings-card security-card">
        <div className="settings-card-head">
          <div>
            <h3>安全</h3>
            <p>渲染进程不接触 Node、文件系统与明文密钥。</p>
          </div>
          <ShieldCheck size={16} />
        </div>
        <ul className="security-list">
          <li>contextIsolation 开启，nodeIntegration 关闭，sandbox 开启。</li>
          <li>API Key 通过系统 safeStorage 加密，IPC 只返回 hasApiKey。</li>
          <li>角色图片通过自定义 loom-asset:// 协议读取，禁止目录穿越。</li>
          <li>所有网络请求由主进程发出，渲染层不持有 Base URL 之外的凭据。</li>
        </ul>
        {!isElectron ? <p className="settings-inline-warning">当前是浏览器预览，数据仅存在于内存。</p> : null}
      </section>
    </div>
  );
}

function AboutSettings() {
  const appVersion = useStore((state) => state.appVersion);
  const platform = useStore((state) => state.platform);
  return (
    <div className="settings-page about-page">
      <div className="about-hero">
        <span className="about-mark">
          <svg viewBox="0 0 64 64" width="48" height="48">
            <path d="M32 5 59 32 32 59 5 32Z" fill="none" stroke="currentColor" strokeWidth="1" opacity=".5" />
            <path d="M32 14 50 32 32 50 14 32Z" fill="none" stroke="currentColor" strokeWidth="1" opacity=".8" />
            <path d="M9 32h46M32 9v46" stroke="currentColor" strokeWidth=".6" opacity=".4" />
            <circle cx="32" cy="32" r="3" fill="currentColor" />
          </svg>
        </span>
        <div>
          <h1>Loom 织梦</h1>
          <p>本地优先的 AI 角色扮演与长篇叙事工作台。</p>
          <div className="about-badges">
            <Badge tone="accent">v{appVersion || '1.0.0'}</Badge>
            <Badge tone="neutral">{platform}</Badge>
            <Badge tone="violet">Electron</Badge>
            <Badge tone="neutral">React + TypeScript</Badge>
          </div>
        </div>
      </div>
      <div className="about-grid">
        <section className="settings-card">
          <h3>设计原则</h3>
          <ul className="about-list">
            <li><strong>本地优先</strong><span>角色卡、世界书、聊天与状态写入本机 SQLite。</span></li>
            <li><strong>可解释提示词</strong><span>每次请求都能逐层查看，预览与发送共用构建函数。</span></li>
            <li><strong>时间线而非单线</strong><span>所有消息以 parent_id 连接，随时从任意节点开分支。</span></li>
            <li><strong>独立的后台请求</strong><span>状态与记忆更新不阻塞正文，失败时保留旧数据。</span></li>
          </ul>
        </section>
        <section className="settings-card">
          <h3>技术栈</h3>
          <div className="stack-list">
            <span>Electron 33</span>
            <span>React 18</span>
            <span>TypeScript</span>
            <span>Vite</span>
            <span>Zustand</span>
            <span>Framer Motion</span>
            <span>TanStack Virtual</span>
            <span>better-sqlite3</span>
          </div>
          <div className="about-links">
            <button type="button" onClick={() => void api.app.openExternal('https://ollama.com')}>
              Ollama
            </button>
            <button type="button" onClick={() => void api.app.openExternal('https://api-docs.deepseek.com')}>
              DeepSeek API
            </button>
            <button type="button" onClick={() => void api.app.openExternal('https://github.com/SillyTavern/SillyTavern')}>
              SillyTavern
            </button>
          </div>
        </section>
      </div>
      <p className="about-foot">
        角色卡与聊天记录属于你。请只使用你有权使用的模型与素材，并遵守当地法律与模型服务条款。
      </p>
      <p className="about-build">Build {new Date().getFullYear()} · Windows first</p>
    </div>
  );
}

function SettingRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="setting-row">
      <div>
        <strong>{title}</strong>
        <span>{description}</span>
      </div>
      <Switch checked={checked} label={title} onChange={onChange} />
    </div>
  );
}
