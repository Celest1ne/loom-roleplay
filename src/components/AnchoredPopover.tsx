import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

interface AnchoredPopoverProps {
  open: boolean;
  onClose: () => void;
  anchorRef: RefObject<HTMLElement | null>;
  children: ReactNode;
  width?: number;
  align?: 'start' | 'end';
  className?: string;
  /** Extra space between trigger and panel. */
  offset?: number;
}

interface Box {
  left: number;
  top?: number;
  bottom?: number;
  width: number;
  maxHeight: number;
  placement: 'top' | 'bottom';
}

/**
 * Portal popover for top-bar menus.
 *
 * Lives on document.body so it can never be clipped by the bar, a drawer or
 * `overflow: hidden`, and sits at `--z-popover` above every drawer.
 */
export function AnchoredPopover({
  open,
  onClose,
  anchorRef,
  children,
  width = 360,
  align = 'end',
  className,
  offset = 10,
}: AnchoredPopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const reduced = useReducedMotion();

  const measure = () => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const viewportW = window.visualViewport?.width ?? window.innerWidth;
    const viewportH = window.visualViewport?.height ?? window.innerHeight;
    const panelWidth = Math.min(width, viewportW - 20);
    const rawLeft = align === 'end' ? rect.right - panelWidth : rect.left;
    const left = Math.min(Math.max(10, rawLeft), Math.max(10, viewportW - panelWidth - 10));
    const spaceBelow = viewportH - rect.bottom - offset - 12;
    const spaceAbove = rect.top - offset - 12;
    const placement: 'top' | 'bottom' = spaceBelow < 240 && spaceAbove > spaceBelow ? 'top' : 'bottom';
    setBox({
      left: Math.round(left),
      width: panelWidth,
      top: placement === 'bottom' ? Math.round(rect.bottom + offset) : undefined,
      bottom: placement === 'top' ? Math.round(viewportH - rect.top + offset) : undefined,
      maxHeight: Math.max(180, placement === 'top' ? spaceAbove : spaceBelow),
      placement,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    measure();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, width, align, offset]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (anchorRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const onResize = () => measure();
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, onClose, anchorRef]);

  return createPortal(
    <AnimatePresence>
      {open && box ? (
        <motion.div
          ref={panelRef}
          className={cn('anchored-popover glass-popover', className)}
          style={{
            left: box.left,
            width: box.width,
            top: box.top,
            bottom: box.bottom,
            maxHeight: box.maxHeight,
            transformOrigin: box.placement === 'top' ? 'bottom center' : 'top center',
          }}
          initial={{ opacity: 0, scale: 0.97, y: box.placement === 'top' ? 6 : -6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: box.placement === 'top' ? 6 : -6 }}
          transition={{ duration: reduced ? 0 : 0.16, ease: [0.16, 1, 0.3, 1] }}
          role="dialog"
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
