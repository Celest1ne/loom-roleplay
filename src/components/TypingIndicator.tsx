import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useStore } from '@/store/useStore';
import { cn } from '@/lib/utils';

interface TypingIndicatorProps {
  /** Main status line. */
  label?: string;
  /** Optional second line, joined after 2.2s so a slow local model still feels alive. */
  detail?: string;
  className?: string;
}

/**
 * Energy gathering around a magic circle — 魔法阵 / 六芒星.
 *
 * Everything is drawn in code (one inline SVG plus five dots), so there is no
 * icon-font or image dependency:
 *
 * - outer sigil: dashed gear ring + hexagram + inner seal, one linear 3s turn
 * - core: five motes pulsing `scale 0.5 -> 1` with staggered delays, which reads
 *   as energy condensing toward the centre
 * - label: a gradient sweep breathing behind the text
 *
 * Motion honours `prefers-reduced-motion`: with it on, the circle is static and
 * only the copy is rendered.
 */
const CORE_DOTS = Array.from({ length: 5 }, (_, index) => {
  const angle = (-90 + index * 72) * (Math.PI / 180);
  const radius = 6.4;
  return {
    left: `calc(50% + ${(Math.cos(angle) * radius).toFixed(2)}px)`,
    top: `calc(50% + ${(Math.sin(angle) * radius).toFixed(2)}px)`,
    delay: index * 0.19,
  };
});

export function TypingIndicator({
  label = '倾吐中…',
  detail,
  className,
}: TypingIndicatorProps) {
  const [visible, setVisible] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const prefersReduced = useReducedMotion();
  // The app-level "动画：关闭" switch must win over the endless loop too.
  const animationMode = useStore((state) => state.settings.animationMode);
  const reduced = prefersReduced || animationMode === 'off';

  useEffect(() => {
    const appear = setTimeout(() => setVisible(true), 300);
    return () => clearTimeout(appear);
  }, []);

  useEffect(() => {
    if (!visible || !detail) return;
    const slow = setTimeout(() => setShowDetail(true), 2200);
    return () => clearTimeout(slow);
  }, [visible, detail]);

  if (!visible) {
    // Reserve the row height so the bubble does not jump when it appears.
    return <span className="typing-placeholder" aria-hidden="true" />;
  }

  return (
    <motion.div
      className={cn('typing-indicator', className)}
      role="status"
      aria-live="polite"
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : 0.2, ease: 'easeOut' }}
    >
      <span className="magic-circle" aria-hidden="true">
        <motion.svg
          className="magic-ring"
          viewBox="0 0 40 40"
          fill="none"
          animate={reduced ? undefined : { rotate: 360 }}
          transition={
            reduced ? undefined : { duration: 3, ease: 'linear', repeat: Infinity }
          }
        >
          {/* Gear-ish outer rim: a dashed ring reads as ticking teeth. */}
          <circle className="magic-ring-teeth" cx="20" cy="20" r="18.4" strokeDasharray="1.6 3.4" />
          {/* Hexagram: two interlocked triangles. */}
          <path className="magic-ring-line" d="M20 3.6 34.2 28.2H5.8Z" />
          <path className="magic-ring-line" d="M20 36.4 5.8 11.8h28.4Z" />
          {/* Inner seal. */}
          <circle className="magic-ring-seal" cx="20" cy="20" r="9.6" strokeDasharray="2.4 2" />
          <circle className="magic-ring-eye" cx="20" cy="20" r="6.2" />
        </motion.svg>

        <span className="magic-core">
          {CORE_DOTS.map((dot, index) => (
            <motion.span
              key={index}
              className="magic-dot"
              style={{ left: dot.left, top: dot.top }}
              animate={
                reduced
                  ? { opacity: 0.85 }
                  : { scale: [0.5, 1, 0.5], opacity: [0.2, 1, 0.2] }
              }
              transition={
                reduced
                  ? undefined
                  : {
                      duration: 1.9,
                      ease: 'easeInOut',
                      repeat: Infinity,
                      delay: dot.delay,
                    }
              }
            />
          ))}
        </span>
      </span>

      <motion.span
        className="typing-label magic-label"
        animate={
          reduced
            ? undefined
            : {
                backgroundPosition: ['0% 50%', '100% 50%', '0% 50%'],
                opacity: [0.72, 1, 0.72],
              }
        }
        transition={
          reduced
            ? undefined
            : { duration: 3.2, ease: 'easeInOut', repeat: Infinity }
        }
      >
        {label}
      </motion.span>

      <AnimatePresence>
        {showDetail ? (
          <motion.span
            className="typing-detail"
            initial={{ opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.2, ease: 'easeOut' }}
          >
            {detail}
          </motion.span>
        ) : null}
      </AnimatePresence>
    </motion.div>
  );
}
