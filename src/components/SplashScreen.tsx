import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';

type Phase = 'enter' | 'hold' | 'exit';

interface SplashScreenProps {
  /** Called only after the mask has finished sliding out and left the DOM. */
  onDone?: () => void;
}

const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];
const EASE_IN_OUT: [number, number, number, number] = [0.65, 0, 0.35, 1];

/**
 * Launch splash.
 *
 * Timeline (motion only, transform/opacity):
 *   0ms    logo scale .8 -> 1 + fade in          600ms
 *   600ms  hold, logo 1 -> 1.02 -> 1             800ms
 *   1400ms logo scale 1 -> 1.1 + fade out        300ms
 *   1700ms mask y 0 -> -100%                     500ms
 *   2200ms onDone() -> parent unmounts the layer
 *
 * The layer is removed from the DOM by the parent only after
 * AnimatePresence's onExitComplete, so the exit frames are never skipped.
 */
export function SplashScreen({ onDone }: SplashScreenProps) {
  const [phase, setPhase] = useState<Phase>('enter');
  const [mounted, setMounted] = useState(true);
  const reduced = useReducedMotion();
  const finishedRef = useRef(false);

  const finish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onDone?.();
  };

  useEffect(() => {
    if (!reduced) return;
    // Reduced motion: no splash at all.
    setMounted(false);
    finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  useEffect(() => {
    if (phase === 'hold') {
      const timer = setTimeout(() => setPhase('exit'), 800);
      return () => clearTimeout(timer);
    }
    if (phase === 'exit') {
      // Let the logo finish its own 300ms fade before the mask slides away.
      const timer = setTimeout(() => setMounted(false), 300);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [phase]);

  return (
    <AnimatePresence onExitComplete={finish}>
      {mounted ? (
        <motion.div
          className="splash-layer"
          initial={{ y: 0 }}
          exit={{ y: '-100%' }}
          transition={{ duration: reduced ? 0 : 0.5, ease: EASE_IN_OUT }}
          role="status"
          aria-label="正在启动织梦"
        >
          <motion.div
            className="splash-mark"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={
              phase === 'exit'
                ? { opacity: 0, scale: 1.1 }
                : phase === 'hold'
                  ? { opacity: 1, scale: [1, 1.02, 1] }
                  : { opacity: 1, scale: 1 }
            }
            transition={
              phase === 'exit'
                ? { duration: 0.3, ease: 'easeOut' }
                : phase === 'hold'
                  ? { duration: 0.8, times: [0, 0.5, 1], ease: 'easeInOut' }
                  : { duration: 0.6, ease: EASE_OUT }
            }
            onAnimationComplete={() => {
              if (phase === 'enter') setPhase('hold');
            }}
          >
            <svg viewBox="0 0 64 64" width="54" height="54" aria-hidden="true">
              <path d="M32 5 59 32 32 59 5 32Z" fill="none" stroke="currentColor" strokeWidth="1" opacity=".42" />
              <path d="M32 14 50 32 32 50 14 32Z" fill="none" stroke="currentColor" strokeWidth="1" opacity=".82" />
              <path d="M9 32h46M32 9v46" stroke="currentColor" strokeWidth=".6" opacity=".38" />
              <circle cx="32" cy="32" r="3" fill="currentColor" />
            </svg>
          </motion.div>

          <motion.h1
            className="splash-word"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.16, duration: 0.46, ease: EASE_OUT }}
          >
            织梦
          </motion.h1>
          <motion.span
            className="splash-eyebrow"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.34, duration: 0.4 }}
          >
            LOOM · LOCAL ROLEPLAY STUDIO
          </motion.span>
          <motion.span
            className="splash-hairline"
            initial={{ opacity: 0, scaleX: 0.4 }}
            animate={{ opacity: 1, scaleX: 1 }}
            transition={{ delay: 0.42, duration: 0.4, ease: EASE_OUT }}
          />
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
