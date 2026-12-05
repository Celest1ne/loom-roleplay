import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useStore } from '@/store/useStore';
import { useTheme } from '@/lib/theme';
import { motionDuration } from '@/lib/utils';
import { TitleBar } from '@/components/TitleBar';
import { TopBar } from '@/components/TopBar';
import { ChatView } from '@/components/ChatView';
import { LeftDrawer } from '@/components/LeftDrawer';
import { RightDrawer } from '@/components/RightDrawer';
import { CharacterEditor } from '@/components/CharacterEditor';
import { WorldbookModal } from '@/components/WorldbookModal';
import { PersonaModal } from '@/components/PersonaModal';
import { SettingsModal } from '@/components/SettingsModal';
import { BranchModal } from '@/components/BranchModal';
import { Onboarding } from '@/components/Onboarding';
import { Tour } from '@/components/Tour';
import { Workshop } from '@/components/Workshop';
import { ConfirmDialog, Toasts } from '@/components/ui';
import { SplashScreen } from '@/components/SplashScreen';

function BootScreen({ error }: { error: string | null }) {
  const init = useStore((state) => state.init);
  return (
    <div className="boot-screen">
      <div className="boot-glow" />
      <span className="boot-mark">
        <svg viewBox="0 0 64 64" width="64" height="64">
          <path d="M32 5 59 32 32 59 5 32Z" fill="none" stroke="currentColor" strokeWidth="1" opacity=".45" />
          <path d="M32 14 50 32 32 50 14 32Z" fill="none" stroke="currentColor" strokeWidth="1" opacity=".8" />
          <path d="M9 32h46M32 9v46" stroke="currentColor" strokeWidth=".6" opacity=".4" />
          <circle cx="32" cy="32" r="3" fill="currentColor" />
        </svg>
      </span>
      <span className="boot-eyebrow">LOOM · LOCAL ROLEPLAY STUDIO</span>
      <h1>织梦</h1>
      {error ? (
        <div className="boot-error">
          <AlertTriangle size={16} />
          <p>{error}</p>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              useStore.setState({ booted: false, bootError: null });
              void init();
            }}
          >
            <RefreshCw size={13} /> 重试
          </button>
        </div>
      ) : (
        <>
          <p className="boot-lead">正在打开本地数据库、角色卡与时间线…</p>
          <span className="boot-loader">
            <i />
            <i />
            <i />
          </span>
        </>
      )}
      <span className="boot-foot">本地优先 · 数据不会离开这台电脑</span>
    </div>
  );
}

/**
 * 首次启动的强制路径：开屏动画放完 -> 自动弹出新手引导。
 * `ready` 由 SplashScreen 的退出回调给出，保证引导不会在开屏底下先闪一下。
 */
function FirstRunGate({ ready }: { ready: boolean }) {
  const settings = useStore((state) => state.settings);
  const booted = useStore((state) => state.booted);
  if (!ready || !booted || settings.uiMode || settings.onboardingDone) return null;
  return <Onboarding />;
}

export default function App() {
  useTheme();
  const booted = useStore((state) => state.booted);
  const bootError = useStore((state) => state.bootError);
  const init = useStore((state) => state.init);
  const animationMode = useStore((state) => state.settings.animationMode);
  const modal = useStore((state) => state.modal);
  const confirm = useStore((state) => state.confirm);
  const leftOpen = useStore((state) => state.leftOpen);
  const setLeftOpen = useStore((state) => state.setLeftOpen);
  const setRightOpen = useStore((state) => state.setRightOpen);
  const rightOpen = useStore((state) => state.rightOpen);
  const closeModal = useStore((state) => state.closeModal);
  const closeConfirm = useStore((state) => state.closeConfirm);
  const openModal = useStore((state) => state.openModal);
  const started = useRef(false);
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void init();
  }, [init]);

  useEffect(() => {
    document.documentElement.dataset.animation = animationMode;
  }, [animationMode]);

  // On narrow windows the right panel covers the composer, so it becomes
  // an explicitly opened drawer instead of a permanently docked column.
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1179px)');
    if (media.matches) setRightOpen(false);
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setRightOpen(false);
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [setRightOpen]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === ',') {
        event.preventDefault();
        openModal({ type: 'settings', tab: 'models' });
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        if (event.shiftKey) setRightOpen(!rightOpen);
        else setLeftOpen(!leftOpen);
        return;
      }
      if (event.key === 'Escape') {
        if (confirm) closeConfirm();
        else if (modal) closeModal();
        else if (leftOpen) setLeftOpen(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [confirm, modal, leftOpen, rightOpen, closeConfirm, closeModal, setLeftOpen, setRightOpen, openModal]);

  const style = {
    '--drawer-duration': `${motionDuration(animationMode, 0.24)}s`,
    '--message-duration': `${motionDuration(animationMode, 0.16)}s`,
    '--toast-duration': `${motionDuration(animationMode, 0.18)}s`,
  } as CSSProperties;

  const shell = !booted ? (
    <BootScreen error={bootError} />
  ) : (
    <div
      className={`app${rightOpen ? ' is-right-open' : ''}${leftOpen ? ' is-left-open' : ''}`}
      data-animation={animationMode}
      style={style}
    >
      <div className="app-grain" aria-hidden="true" />
      <TitleBar />
      <TopBar />
      <main className="workspace">
        <ChatView />
      </main>
      <LeftDrawer />
      <RightDrawer />
      <CharacterEditor />
      <WorldbookModal />
      <PersonaModal />
      <SettingsModal />
      <BranchModal />
      {modal?.type === 'workshop' ? <Workshop /> : null}
      <FirstRunGate ready={splashDone} />
      <Tour />
      <Toasts />
      <ConfirmDialog />
    </div>
  );

  return (
    <>
      {shell}
      {/* SplashScreen removes itself through AnimatePresence.onExitComplete. */}
      {splashDone ? null : <SplashScreen onDone={() => setSplashDone(true)} />}
    </>
  );
}

