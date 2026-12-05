import { Maximize2, Minus, Square, X } from 'lucide-react';
import { useStore } from '@/store/useStore';
import { api, isElectron } from '@/lib/bridge';
import { cn } from '@/lib/utils';

export function TitleBar() {
  const isMaximized = useStore((state) => state.isMaximized);
  const setMaximized = useStore((state) => state.setMaximized);

  return (
    <header
      className="titlebar"
      onDoubleClick={() => {
        if (!isElectron) return;
        void api.window.toggleMaximize().then(setMaximized);
      }}
    >
      <div className="titlebar-brand">
        <span className="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18">
            <path d="M12 2.8 21.2 12 12 21.2 2.8 12Z" fill="none" stroke="currentColor" strokeWidth="1.2" />
            <path d="M12 6.6 17.4 12 12 17.4 6.6 12Z" fill="currentColor" opacity=".18" />
            <path d="M4.6 12h14.8M12 4.6v14.8" stroke="currentColor" strokeWidth=".8" opacity=".7" />
          </svg>
        </span>
        <span className="brand-name">LOOM</span>
        <span className="brand-cn">织梦</span>
      </div>
      <div className="titlebar-drag" />
      <div className="titlebar-actions">
        {!isElectron ? <span className="web-preview-badge">WEB PREVIEW</span> : null}
        <button
          type="button"
          className="window-btn"
          title="最小化"
          onClick={() => void api.window.minimize()}
        >
          <Minus size={14} />
        </button>
        <button
          type="button"
          className="window-btn"
          title={isMaximized ? '还原' : '最大化'}
          onClick={() => void api.window.toggleMaximize().then(setMaximized)}
        >
          {isMaximized ? <Square size={11} /> : <Maximize2 size={12} />}
        </button>
        <button
          type="button"
          className={cn('window-btn', 'window-close')}
          title="关闭"
          onClick={() => void api.window.close()}
        >
          <X size={14} />
        </button>
      </div>
    </header>
  );
}
