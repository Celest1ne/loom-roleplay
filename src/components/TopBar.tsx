import {
  Check,
  Cpu,
  Monitor,
  Moon,
  PanelLeft,
  PanelRight,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  TestTube2,
  Wand2,
} from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useStore } from '@/store/useStore';
import { CONTENT_MODE_META, PROVIDER_META, THEME_PALETTES } from '@shared/constants';
import type { ContentMode } from '@shared/types';
import { useTheme } from '@/lib/theme';
import { Avatar, Spinner } from './ui';
import { AnchoredPopover } from './AnchoredPopover';
import { cn } from '@/lib/utils';

type MenuId = 'model' | 'content' | 'theme' | null;

function StatusDot({ state }: { state: string }) {
  return <span className={cn('status-dot', `status-${state}`)} aria-hidden="true" />;
}

function MenuShell({
  title,
  meta,
  children,
  footer,
}: {
  title: string;
  meta?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="top-menu">
      <header className="top-menu-head">
        <h3>{title}</h3>
        {meta ? <span className="top-menu-meta">{meta}</span> : null}
      </header>
      <div className="top-menu-body">{children}</div>
      {footer ? <footer className="top-menu-foot">{footer}</footer> : null}
    </div>
  );
}

function ModelMenu({ onClose }: { onClose: () => void }) {
  const models = useStore((state) => state.models);
  const settings = useStore((state) => state.settings);
  const statuses = useStore((state) => state.modelStatus);
  const usage = useStore((state) => state.contextUsage);
  const setActiveModel = useStore((state) => state.setActiveModel);
  const testModel = useStore((state) => state.testModel);
  const openModal = useStore((state) => state.openModal);
  const status = statuses[settings.activeModelId ?? ''] ?? { state: 'idle' as const };
  const contextLabel = usage ? `${usage.percent}% 上下文` : '上下文未知';

  return (
    <MenuShell
      title="模型"
      meta={contextLabel}
      footer={
        <>
          <span className="top-menu-status">
            <StatusDot state={status.state} />
            {status.state === 'testing'
              ? '测试中…'
              : status.state === 'ok'
                ? '连接正常'
                : status.state === 'error'
                  ? '连接异常'
                  : '尚未测试'}
          </span>
          <div className="top-menu-actions">
            <button
              type="button"
              className="text-btn"
              disabled={!settings.activeModelId || status.state === 'testing'}
              onClick={() => {
                if (settings.activeModelId) void testModel(settings.activeModelId);
              }}
            >
              {status.state === 'testing' ? <Spinner size={14} /> : <TestTube2 size={14} />} 测试
            </button>
            <button
              type="button"
              className="text-btn"
              onClick={() => {
                openModal({ type: 'settings', tab: 'models' });
                onClose();
              }}
            >
              <Settings2 size={14} /> 管理
            </button>
          </div>
        </>
      }
    >
      {models.map((model) => {
        const modelState = statuses[model.id] ?? { state: 'idle' as const };
        const active = settings.activeModelId === model.id;
        return (
          <button
            key={model.id}
            type="button"
            className={cn('top-menu-row', active && 'is-active')}
            onClick={() => {
              void setActiveModel(model.id);
              onClose();
            }}
          >
            <StatusDot
              state={
                model.provider === 'ollama' && modelState.state === 'idle'
                  ? 'local'
                  : modelState.state
              }
            />
            <span className="top-menu-row-main">
              <span className="top-menu-row-title">{model.name}</span>
              <span className="top-menu-row-sub">
                {PROVIDER_META[model.provider].label} · {model.model}
              </span>
            </span>
            <span className="top-menu-row-tail">
              {Math.round((model.provider === 'ollama' ? model.numCtx : model.contextLength) / 1024)}K
            </span>
            {active ? <Check size={16} className="top-menu-check" /> : null}
          </button>
        );
      })}
      {!models.length ? (
        <button
          type="button"
          className="top-menu-empty"
          onClick={() => {
            openModal({ type: 'settings', tab: 'models' });
            onClose();
          }}
        >
          还没有模型配置，点击添加
        </button>
      ) : null}
      {status.message ? (
        <p className={cn('top-menu-note', status.state === 'error' && 'is-error')}>{status.message}</p>
      ) : null}
    </MenuShell>
  );
}

function ContentMenu({ onClose }: { onClose: () => void }) {
  const mode = useStore((state) => state.settings.contentMode);
  const setContentMode = useStore((state) => state.setContentMode);
  return (
    <MenuShell title="内容模式" meta="影响系统提示词">
      {(Object.keys(CONTENT_MODE_META) as ContentMode[]).map((key) => (
        <button
          key={key}
          type="button"
          className={cn('top-menu-row is-stacked', mode === key && 'is-active')}
          onClick={() => {
            void setContentMode(key);
            onClose();
          }}
        >
          <span className={cn('mode-dot', `mode-${key}`)} />
          <span className="top-menu-row-main">
            <span className="top-menu-row-title">{CONTENT_MODE_META[key].label}</span>
            <span className="top-menu-row-sub">{CONTENT_MODE_META[key].description}</span>
          </span>
          {mode === key ? <Check size={16} className="top-menu-check" /> : null}
        </button>
      ))}
      <p className="top-menu-note">切换后立即反映在提示词预览中。默认全年龄。</p>
    </MenuShell>
  );
}

function ThemeMenu({ onClose }: { onClose: () => void }) {
  const mode = useStore((state) => state.settings.theme ?? 'deepSpace');
  const updateSettings = useStore((state) => state.updateSettings);
  const { palette } = useTheme();

  return (
    <MenuShell title="外观" meta="5 套色板">
      <div className="theme-grid">
        {THEME_PALETTES.map((item) => {
          const active = palette === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={cn('theme-card', active && 'is-active')}
              onClick={() => {
                void updateSettings({ theme: item.id });
                onClose();
              }}
              title={item.hint}
            >
              <span className="theme-swatches" aria-hidden="true">
                {item.swatches.map((color, index) => (
                  <i key={index} style={{ background: color }} />
                ))}
              </span>
              <span className="theme-card-body">
                <strong>{item.label}</strong>
                <small>{item.tone === 'light' ? '浅色' : '深色'} · {item.hint}</small>
              </span>
              {active ? <Check size={15} className="top-menu-check" /> : null}
            </button>
          );
        })}
      </div>
      <div className="theme-mode-row">
        <button
          type="button"
          className={cn('theme-mode-btn', mode === 'system' && 'is-active')}
          onClick={() => {
            void updateSettings({ theme: 'system' });
            onClose();
          }}
        >
          {mode === 'system' ? <Check size={13} /> : <Monitor size={13} />} 跟随系统
        </button>
        <button
          type="button"
          className="theme-mode-btn"
          onClick={() => {
            void updateSettings({ theme: palette === 'deepSpace' ? 'paper' : 'deepSpace' });
            onClose();
          }}
        >
          {palette === 'paper' || palette === 'celadon' ? <Moon size={13} /> : <Sun size={13} />} 快速明暗
        </button>
      </div>
      <p className="top-menu-note">色板只改颜色，不改字号与布局；跟随系统时会自动选用深/浅各一套。</p>
    </MenuShell>
  );
}

export function TopBar() {
  const bundle = useStore((state) => state.bundle);
  const models = useStore((state) => state.models);
  const settings = useStore((state) => state.settings);
  const leftOpen = useStore((state) => state.leftOpen);
  const rightOpen = useStore((state) => state.rightOpen);
  const setLeftOpen = useStore((state) => state.setLeftOpen);
  const setRightOpen = useStore((state) => state.setRightOpen);
  const setRightTab = useStore((state) => state.setRightTab);
  const openModal = useStore((state) => state.openModal);
  const setUiMode = useStore((state) => state.setUiMode);
  const modelState = useStore((state) => state.modelStatus[settings.activeModelId ?? '']?.state ?? 'idle');
  const { isLight } = useTheme();
  const [menu, setMenu] = useState<MenuId>(null);
  const modelAnchor = useRef<HTMLButtonElement>(null);
  const contentAnchor = useRef<HTMLButtonElement>(null);
  const themeAnchor = useRef<HTMLButtonElement>(null);

  const activeModel = models.find((model) => model.id === settings.activeModelId) ?? bundle?.model ?? null;
  const content = CONTENT_MODE_META[settings.contentMode];
  const close = () => setMenu(null);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className={cn('topbar-icon', leftOpen && 'is-active')}
          aria-label={leftOpen ? '收起工作台' : '打开工作台'}
          title={leftOpen ? '收起工作台' : '打开工作台'}
          onClick={() => setLeftOpen(!leftOpen)}
        >
          <PanelLeft size={24} />
        </button>

        {bundle ? (
          <button
            type="button"
            className="character-chip"
            title={`${bundle.character.name} · ${bundle.character.identity || '角色'}`}
            onClick={() => {
              setRightTab('character');
              setRightOpen(true);
            }}
          >
            <Avatar name={bundle.character.name} path={bundle.character.avatarPath} size={36} />
            <span className="character-chip-name">{bundle.character.name}</span>
          </button>
        ) : (
          <div className="topbar-empty">
            <Sparkles size={20} />
            <span>选择角色开始故事</span>
          </div>
        )}

        <button
          type="button"
          className="topbar-workshop"
          title="工坊：找角色、生成起点、导入角色卡"
          onClick={() => openModal({ type: 'workshop' })}
        >
          <Sparkles size={14} />
          工坊
        </button>
      </div>

      <div className="topbar-right">
        <div className="ui-mode-switch" role="group" aria-label="界面密度" data-tour="mode">
          <button
            type="button"
            className={cn(settings.uiMode !== 'detailed' && 'is-active')}
            title="简洁：只显示预设与白话滑杆"
            onClick={() => void setUiMode('simple')}
          >
            简洁
          </button>
          <button
            type="button"
            className={cn(settings.uiMode === 'detailed' && 'is-active')}
            title="详细：显示全部原始参数"
            onClick={() => void setUiMode('detailed')}
          >
            详细
          </button>
        </div>

        <button
          ref={modelAnchor}
          type="button"
          data-tour="model"
          className={cn(
            'topbar-icon has-status',
            modelState === 'ok' && 'is-ok',
            modelState === 'error' && 'is-error',
          )}
          aria-label="模型"
          title={activeModel ? `模型：${activeModel.name}` : '配置模型'}
          onClick={() => setMenu(menu === 'model' ? null : 'model')}
        >
          <Cpu size={24} />
          <StatusDot
            state={
              activeModel?.provider === 'ollama' && modelState === 'idle' ? 'local' : modelState
            }
          />
        </button>

        <button
          ref={contentAnchor}
          type="button"
          className="topbar-icon"
          aria-label="内容模式"
          title={`内容模式：${content.label}`}
          onClick={() => setMenu(menu === 'content' ? null : 'content')}
        >
          <SlidersHorizontal size={24} />
          <span className={cn('topbar-mode-dot', `mode-${settings.contentMode}`)} />
        </button>

        <button
          ref={themeAnchor}
          type="button"
          className="topbar-icon"
          aria-label="切换主题"
          title={isLight ? '切换到深色主题' : '切换到浅色主题'}
          onClick={() => setMenu(menu === 'theme' ? null : 'theme')}
        >
          {isLight ? <Moon size={24} /> : <Sun size={24} />}
        </button>

        <button
          type="button"
          className="topbar-icon prompt-action"
          aria-label="提示词面板"
          title="提示词面板"
          onClick={() => {
            setRightTab('prompt');
            setRightOpen(true);
          }}
        >
          <Wand2 size={24} />
        </button>

        <button
          type="button"
          className="topbar-icon"
          aria-label="设置"
          title="设置"
          onClick={() => openModal({ type: 'settings', tab: 'models' })}
        >
          <Settings2 size={24} />
        </button>

        <button
          type="button"
          className={cn('topbar-icon', rightOpen && 'is-active')}
          aria-label={rightOpen ? '收起右侧栏' : '展开右侧栏'}
          title={rightOpen ? '收起右侧栏' : '展开右侧栏'}
          onClick={() => setRightOpen(!rightOpen)}
        >
          <PanelRight size={24} />
        </button>
      </div>

      <AnchoredPopover open={menu === 'model'} onClose={close} anchorRef={modelAnchor} width={372}>
        <ModelMenu onClose={close} />
      </AnchoredPopover>
      <AnchoredPopover open={menu === 'content'} onClose={close} anchorRef={contentAnchor} width={340}>
        <ContentMenu onClose={close} />
      </AnchoredPopover>
      <AnchoredPopover open={menu === 'theme'} onClose={close} anchorRef={themeAnchor} width={316}>
        <ThemeMenu onClose={close} />
      </AnchoredPopover>
    </header>
  );
}
