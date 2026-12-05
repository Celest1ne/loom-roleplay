import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { BookOpen, Brain, ScrollText, Sparkles, UserRound, Wand2, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useStore, type RightTab } from '@/store/useStore';
import { Avatar } from './ui';
import { CharacterPane } from './CharacterPane';
import { WorldPane } from './WorldPane';
import { StatePanel } from './StatePanel';
import { MemoryPanel } from './MemoryPanel';
import { PromptPanel } from './PromptPanel';
import { SkillPanel } from './SkillPanel';
import { cn, motionDuration } from '@/lib/utils';

const TABS: Array<{ id: RightTab; label: string; icon: typeof UserRound }> = [
  { id: 'character', label: '角色', icon: UserRound },
  { id: 'world', label: '世界', icon: BookOpen },
  { id: 'state', label: '状态', icon: ScrollText },
  { id: 'memory', label: '记忆', icon: Brain },
  { id: 'skills', label: '行为', icon: Sparkles },
  { id: 'prompt', label: '提示词', icon: Wand2 },
];

export function RightDrawer() {
  const open = useStore((state) => state.rightOpen);
  const setOpen = useStore((state) => state.setRightOpen);
  const tab = useStore((state) => state.rightTab);
  const setTab = useStore((state) => state.setRightTab);
  const bundle = useStore((state) => state.bundle);
  const animationMode = useStore((state) => state.settings.animationMode);
  const reduced = useReducedMotion();
  const duration = reduced ? 0 : motionDuration(animationMode, 0.24);
  const motionOff = reduced || animationMode === 'off';
  const paneDuration = motionOff ? 0 : motionDuration(animationMode, 0.2);
  const paneOffset = motionOff ? 0 : 8;
  const bodyRef = useRef<HTMLDivElement>(null);
  const memories = bundle?.memories.length ?? 0;

  // Panels differ wildly in height; start each one from the top.
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [tab]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.aside
          className="drawer drawer-right"
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ duration, ease: [0.16, 1, 0.3, 1] }}
          aria-label="角色与提示词面板"
        >
          <div className="right-head">
            <div className="right-head-character">
              {bundle ? (
                <>
                  <Avatar name={bundle.character.name} path={bundle.character.avatarPath} size={32} />
                  <div>
                    <strong>{bundle.character.name}</strong>
                    <span>{bundle.chat.title}</span>
                  </div>
                </>
              ) : (
                <>
                  <span className="right-head-placeholder">
                    <Sparkles size={15} />
                  </span>
                  <div>
                    <strong>尚未打开会话</strong>
                    <span>从左侧工作台开始</span>
                  </div>
                </>
              )}
            </div>
            <button type="button" className="icon-btn" onClick={() => setOpen(false)} title="收起右侧栏">
              <X size={15} />
            </button>
          </div>

          <nav className="right-tabs" aria-label="面板">
            {TABS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={cn('right-tab', tab === item.id && 'is-active')}
                  onClick={() => setTab(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  aria-pressed={tab === item.id}
                >
                  <Icon size={22} />
                  {item.id === 'memory' && memories > 0 ? <em>{memories}</em> : null}
                </button>
              );
            })}
          </nav>

          <div className="right-body" ref={bodyRef}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={tab}
                className="right-pane"
                initial={{ opacity: 0, y: paneOffset }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -paneOffset }}
                transition={{ duration: paneDuration, ease: 'easeOut' }}
              >
                {tab === 'character' ? <CharacterPane /> : null}
                {tab === 'world' ? <WorldPane /> : null}
                {tab === 'state' ? <StatePanel /> : null}
                {tab === 'memory' ? <MemoryPanel /> : null}
                {tab === 'skills' ? <SkillPanel /> : null}
                {tab === 'prompt' ? <PromptPanel /> : null}
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
}
