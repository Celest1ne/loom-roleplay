import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, Check, Copy, Info, Loader2, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useEffect, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';
import { useStore, type Toast } from '@/store/useStore';
import { api } from '@/lib/bridge';
import { cn, initials, motionDuration } from '@/lib/utils';

export function IconButton({
  label,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; children: ReactNode }) {
  return (
    <button type="button" className={cn('icon-btn', className)} title={label} aria-label={label} {...props}>
      {children}
    </button>
  );
}

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' | 'violet';
  className?: string;
}) {
  return <span className={cn('badge', `badge-${tone}`, className)}>{children}</span>;
}

export function Avatar({
  name,
  path,
  size = 36,
  className,
  square = false,
}: {
  name: string;
  path?: string | null;
  size?: number;
  className?: string;
  square?: boolean;
}) {
  const hue = Array.from(name).reduce((sum, char) => sum + char.charCodeAt(0), 0) % 360;
  const style = {
    width: size,
    height: size,
    borderRadius: square ? Math.max(8, size * 0.24) : '50%',
    '--avatar-hue': `${hue}`,
  } as CSSProperties;
  const url = path ? api.app.assetUrl(path) : '';
  return (
    <span className={cn('avatar', className)} style={style}>
      {url ? (
        <img
          src={url}
          alt={name}
          draggable={false}
          onError={(event) => {
            (event.currentTarget as HTMLImageElement).style.display = 'none';
          }}
        />
      ) : null}
      <span className="avatar-fallback">{initials(name)}</span>
    </span>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={cn('switch', checked && 'is-on')}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-thumb" />
    </button>
  );
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('field', className)}>
      <span className="field-label">
        {label}
        {hint ? <span className="field-hint">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: Array<{ value: T; label: string; icon?: ReactNode }>;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div className={cn('segmented', className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={cn('segmented-item', value === option.value && 'is-active')}
          onClick={() => onChange(option.value)}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Spinner({ size = 14, className }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={cn('spin', className)} />;
}

export function ModalShell({
  open,
  onClose,
  children,
  width = 720,
  fullscreen = false,
  className,
  labelledBy,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  width?: number;
  fullscreen?: boolean;
  className?: string;
  labelledBy?: string;
}) {
  const mode = useStore((state) => state.settings.animationMode);
  const reduced = useReducedMotion();
  const duration = reduced ? 0 : motionDuration(mode, 0.2);

  // Escape closes, and the page behind must not scroll while a dialog owns the
  // screen — otherwise the chat keeps sliding under the backdrop.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          className="modal-layer"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration }}
        >
          <div className="modal-backdrop" onClick={onClose} aria-hidden="true" />
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-labelledby={labelledBy}
            className={cn('modal-card', fullscreen && 'is-fullscreen', className)}
            style={fullscreen ? undefined : { width }}
            initial={{ opacity: 0, y: 10, scale: 0.995 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.995 }}
            transition={{ duration, ease: [0.16, 1, 0.3, 1] }}
          >
            {children}
          </motion.section>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

export function Toasts() {
  const toasts = useStore((state) => state.toasts);
  const dismiss = useStore((state) => state.dismissToast);
  const reduced = useReducedMotion();
  return (
    <div className="toast-layer" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <ToastCard key={toast.id} toast={toast} reduced={reduced} onDismiss={() => dismiss(toast.id)} />
        ))}
      </AnimatePresence>
    </div>
  );
}

function ToastCard({
  toast,
  reduced,
  onDismiss,
}: {
  toast: Toast;
  reduced: boolean | null;
  onDismiss: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const hasDetail = Boolean(toast.detail);
  const isError = toast.kind === 'error';

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    const text = [toast.title, toast.message, toast.detail].filter(Boolean).join('\n\n');
    await api.app.copyText(text).catch(() => undefined);
    setCopied(true);
  };

  return (
    <motion.div
      className={cn('toast', `toast-${toast.kind}`, isError && 'is-sticky', expanded && 'is-expanded')}
      initial={{ opacity: 0, x: 18, scale: 0.98 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 12, scale: 0.98 }}
      transition={{ duration: reduced ? 0 : 0.18 }}
      role={isError ? 'alert' : 'status'}
    >
      <div className="toast-row">
        <span className="toast-icon">
          {toast.kind === 'success' ? <Check size={14} /> : null}
          {toast.kind === 'error' ? <AlertTriangle size={14} /> : null}
          {toast.kind === 'info' ? <Info size={14} /> : null}
        </span>
        <div className="toast-body">
          {toast.title ? <strong className="toast-title">{toast.title}</strong> : null}
          <span className="toast-message">{toast.message}</span>
        </div>
        <div className="toast-tools">
          {hasDetail ? (
            <button
              type="button"
              className="toast-tool"
              onClick={() => setExpanded((value) => !value)}
              aria-expanded={expanded}
            >
              {expanded ? '收起' : '查看详情'}
            </button>
          ) : null}
          <button type="button" className="toast-tool" onClick={() => void copy()} title="复制错误信息">
            {copied ? <Check size={12} /> : <Copy size={12} />}
          </button>
          <button type="button" className="toast-tool toast-dismiss" onClick={onDismiss} aria-label="关闭提示">
            <X size={13} />
          </button>
        </div>
      </div>
      {hasDetail && expanded ? (
        <pre className="toast-detail">{toast.detail}</pre>
      ) : null}
      {isError && !expanded && hasDetail ? (
        <span className="toast-foot-hint">错误提示不会自动消失，点「查看详情」可复制原始响应。</span>
      ) : null}
    </motion.div>
  );
}

export function ConfirmDialog() {
  const confirm = useStore((state) => state.confirm);
  const close = useStore((state) => state.closeConfirm);
  const reduced = useReducedMotion();
  return (
    <AnimatePresence>
      {confirm ? (
        <motion.div
          className="modal-layer confirm-layer"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.16 }}
        >
          <div className="modal-backdrop" onClick={close} />
          <motion.div
            className="confirm-card"
            role="alertdialog"
            aria-modal="true"
            initial={{ opacity: 0, y: 8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.99 }}
            transition={{ duration: reduced ? 0 : 0.18 }}
          >
            <div className="confirm-head">
              <span className={cn('confirm-mark', confirm.danger && 'is-danger')}>
                <AlertTriangle size={18} />
              </span>
              <div>
                <h3>{confirm.title}</h3>
                <p>{confirm.message}</p>
              </div>
            </div>
            <div className="confirm-actions">
              <button type="button" className="btn btn-ghost" onClick={close}>
                取消
              </button>
              <button
                type="button"
                className={cn('btn', confirm.danger ? 'btn-danger' : 'btn-primary')}
                onClick={async () => {
                  close();
                  await confirm.action();
                }}
              >
                {confirm.confirmLabel ?? '确认'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
