import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@/store/useStore';
import { cn } from '@/lib/utils';

/**
 * One-shot guided tour over the real interface.
 *
 * The mask is four plain blocks around a measured hole, so the highlighted
 * control keeps its own pointer events and cannot be covered by the overlay.
 * Everything is measured from live DOM rects (`data-tour` anchors), which keeps
 * the tour correct when the drawer is open, the window is resized or the sidebar
 * slides in with its own animation.
 */

const TOUR_KEY = 'loom:tour:main:v1';

interface TourStep {
  /** Every selector listed here is unioned into one highlight. */
  selectors: string[];
  eyebrow: string;
  title: string;
  body: string;
}

const STEPS: TourStep[] = [
  {
    selectors: ['[data-tour="mode"]', '[data-tour="model"]'],
    eyebrow: 'STEP 1 / 3',
    title: '模型与界面模式',
    body: '简洁 / 详细只改变露出的旋钮数量，数据和提示词是同一套；旁边的模型按钮可以随时换一个会说话的模型。',
  },
  {
    selectors: ['[data-tour="character-library"]'],
    eyebrow: 'STEP 2 / 3',
    title: '角色库在工作台里',
    body: '左侧工作台的「角色」页放着你导入和创建过的所有角色卡，点一张就能直接开始会话，也可以在这里搜索和编辑。',
  },
  {
    selectors: ['[data-tour="character-create"]'],
    eyebrow: 'STEP 3 / 3',
    title: '新建或导入一张卡',
    body: '从零写一张角色卡，或者导入 SillyTavern 的 PNG / JSON 卡。导入后角色卡与世界书都会留在这台电脑上。',
  },
];

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
  bottom: number;
  right: number;
}

const HOLE_PADDING = 6;
const BUBBLE_WIDTH = 328;
const GAP = 14;

function measure(selectors: string[]): Rect | null {
  const boxes = selectors
    .map((selector) => document.querySelector<HTMLElement>(selector))
    .filter((element): element is HTMLElement => Boolean(element))
    .map((element) => element.getBoundingClientRect())
    .filter((box) => box.width > 0 && box.height > 0);
  if (!boxes.length) return null;
  const top = Math.min(...boxes.map((box) => box.top)) - HOLE_PADDING;
  const left = Math.min(...boxes.map((box) => box.left)) - HOLE_PADDING;
  const right = Math.max(...boxes.map((box) => box.right)) + HOLE_PADDING;
  const bottom = Math.max(...boxes.map((box) => box.bottom)) + HOLE_PADDING;
  return { top, left, right, bottom, width: right - left, height: bottom - top };
}

export function Tour() {
  const prefersReduced = useReducedMotion();
  const animationMode = useStore((state) => state.settings.animationMode);
  const reduced = prefersReduced || animationMode === 'off';
  const booted = useStore((state) => state.booted);
  const onboardingDone = useStore((state) => state.settings.onboardingDone);
  const setLeftOpen = useStore((state) => state.setLeftOpen);
  const setLeftTab = useStore((state) => state.setLeftTab);

  const [active, setActive] = useState(false);
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const [bubbleHeight, setBubbleHeight] = useState(168);

  const stepMeta = STEPS[step];

  // First run only: after onboarding completes, point at the live interface.
  useEffect(() => {
    if (!booted || !onboardingDone) return;
    try {
      if (window.localStorage.getItem(TOUR_KEY)) return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => setActive(true), 700);
    return () => window.clearTimeout(timer);
  }, [booted, onboardingDone]);

  // Steps 2 and 3 live inside the left workspace drawer.
  const leftWasOpen = useRef<boolean | null>(null);
  useEffect(() => {
    if (!active || step < 1) return;
    if (leftWasOpen.current === null) leftWasOpen.current = useStore.getState().leftOpen;
    setLeftTab('characters');
    setLeftOpen(true);
  }, [active, step, setLeftTab, setLeftOpen]);

  const finish = useCallback(() => {
    try {
      window.localStorage.setItem(TOUR_KEY, '1');
    } catch {
      // Private mode / disabled storage: closing is still correct.
    }
    // Put the workspace back the way the tour found it.
    if (leftWasOpen.current === false) setLeftOpen(false);
    leftWasOpen.current = null;
    setActive(false);
    setStep(0);
    setRect(null);
  }, [setLeftOpen]);

  const next = useCallback(() => {
    if (step >= STEPS.length - 1) {
      finish();
      return;
    }
    setStep(step + 1);
  }, [finish, step]);

  // Re-measure while the drawer animates in, then keep tracking resize/scroll.
  useLayoutEffect(() => {
    if (!active) return;
    let frame = 0;
    let frames = 0;
    const tick = () => {
      setRect(measure(stepMeta.selectors));
      frames += 1;
      // ~1.1s of re-measuring covers the 0.24s drawer slide plus layout settling.
      if (frames < 80) frame = window.requestAnimationFrame(tick);
    };
    tick();
    const onResize = () => setRect(measure(stepMeta.selectors));
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [active, step, stepMeta.selectors]);

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        finish();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, finish]);

  useLayoutEffect(() => {
    if (!active) return;
    setBubbleHeight(bubbleRef.current?.offsetHeight ?? 168);
  }, [active, step, rect?.width]);

  const layout = useMemo(() => {
    if (!rect) return null;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const below = rect.bottom + GAP + bubbleHeight < viewportH - 12;
    const top = below ? rect.bottom + GAP : Math.max(12, rect.top - bubbleHeight - GAP);
    const left = Math.min(Math.max(12, rect.left), Math.max(12, viewportW - BUBBLE_WIDTH - 12));
    const arrowX = Math.min(Math.max(rect.left + rect.width / 2 - left, 24), BUBBLE_WIDTH - 24);
    return { top, left, below, arrowX, viewportW, viewportH };
  }, [rect, bubbleHeight]);

  return (
    <AnimatePresence>
      {active ? (
        <motion.div
          className="tour-layer"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.2 }}
        >
          {rect ? (
            <>
              {/* Four blocks leave a hole over the target while blocking the rest. */}
              <div className="tour-blocker" style={{ left: 0, top: 0, width: '100%', height: Math.max(0, rect.top) }} />
              <div
                className="tour-blocker"
                style={{ left: 0, top: rect.bottom, width: '100%', height: Math.max(0, window.innerHeight - rect.bottom) }}
              />
              <div
                className="tour-blocker"
                style={{ left: 0, top: rect.top, width: Math.max(0, rect.left), height: rect.height }}
              />
              <div
                className="tour-blocker"
                style={{
                  left: rect.right,
                  top: rect.top,
                  width: Math.max(0, window.innerWidth - rect.right),
                  height: rect.height,
                }}
              />

              <motion.div
                className="tour-hole"
                animate={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
                transition={{ duration: reduced ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
              />

              {layout ? (
                <motion.div
                  ref={bubbleRef}
                  key={step}
                  className="tour-bubble"
                  role="dialog"
                  aria-modal="true"
                  aria-label={stepMeta.title}
                  style={{ top: layout.top, left: layout.left, width: BUBBLE_WIDTH }}
                  initial={{ opacity: 0, scale: reduced ? 1 : 0.92, y: reduced ? 0 : layout.below ? -6 : 6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: reduced ? 1 : 0.96 }}
                  transition={
                    reduced
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 420, damping: 26, mass: 0.9 }
                  }
                >
                  <span
                    className={cn('tour-arrow', layout.below ? 'is-top' : 'is-bottom')}
                    style={{ left: layout.arrowX }}
                    aria-hidden="true"
                  />
                  <span className="tour-eyebrow">{stepMeta.eyebrow}</span>
                  <h4>{stepMeta.title}</h4>
                  <p>{stepMeta.body}</p>
                  <div className="tour-foot">
                    <span className="tour-dots" aria-hidden="true">
                      {STEPS.map((item, index) => (
                        <i key={item.title} className={cn('tour-dot', index === step && 'is-active')} />
                      ))}
                    </span>
                    <div className="tour-actions">
                      <button type="button" className="text-btn" onClick={finish}>
                        跳过
                      </button>
                      <button type="button" className="btn btn-primary btn-sm" onClick={next}>
                        {step >= STEPS.length - 1 ? (
                          <>
                            开始使用 <Check size={13} />
                          </>
                        ) : (
                          <>
                            下一步 <ArrowRight size={13} />
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </motion.div>
              ) : null}
            </>
          ) : (
            <div className="tour-blocker tour-blocker-full" />
          )}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
