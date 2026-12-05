import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  Copy,
  GitBranch,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { memo, useEffect, useRef, useState, type RefObject } from 'react';
import type { Character, ChatMessage as ChatMessageModel, Persona } from '@shared/types';
import { useStore } from '@/store/useStore';
import { api } from '@/lib/bridge';
import { Avatar } from './ui';
import { RichContent } from './RichContent';
import { TypingIndicator } from './TypingIndicator';
import { cn, formatTime, stripTags } from '@/lib/utils';

interface ChatMessageProps {
  message: ChatMessageModel;
  character: Character;
  persona: Persona | null;
  isNew: boolean;
  isStreaming: boolean;
  showDay: boolean;
  dayLabel: string;
}

/**
 * Text buffer for streaming output.
 *
 * Token deltas arrive from the main process already coalesced, but they still
 * land as React state updates. This second stage keeps the latest string in a
 * ref and flushes it to state at most once per `interval` ms, so a burst of
 * deltas causes one paint instead of dozens.
 */
function useStreamBuffer(content: string, streaming: boolean, interval = 80): string {
  const [display, setDisplay] = useState(content);
  const targetRef = useRef(content);
  const shownRef = useRef(content);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    targetRef.current = content;
    if (!streaming) {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      shownRef.current = content;
      setDisplay(content);
      return;
    }
    if (timerRef.current !== null) return;
    timerRef.current = window.setInterval(() => {
      const target = targetRef.current;
      if (target === shownRef.current) return;
      shownRef.current = target;
      setDisplay(target);
    }, interval);
  }, [content, streaming, interval]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    },
    [],
  );

  return streaming ? display : content;
}

/**
 * Split on blank lines while ignoring blank lines inside fenced code blocks,
 * so a growing ``` block is never broken into separate Markdown documents.
 */
function splitSegments(text: string): string[] {
  if (!text.trim()) return [];
  const blocks: string[] = [];
  let current: string[] = [];
  let fenced = false;
  for (const line of text.split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    if (!fenced && !line.trim()) {
      if (current.length) {
        blocks.push(current.join('\n'));
        current = [];
      }
      continue;
    }
    current.push(line);
  }
  if (current.length) blocks.push(current.join('\n'));
  return blocks;
}

function useOutsideClose(ref: RefObject<HTMLElement | null>, active: boolean, close: () => void) {
  useEffect(() => {
    if (!active) return;
    const handler = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) close();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [active, close, ref]);
}

function StreamBody({ text, streaming }: { text: string; streaming: boolean }) {
  const reduced = useReducedMotion();
  const segments = streaming ? splitSegments(text) : text ? [text] : [];

  return (
    <div className="stream-body">
      {segments.map((segment, index) => (
        <motion.div
          key={index}
          className="stream-segment"
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? 0 : 0.16, ease: 'easeOut' }}
        >
          <RichContent text={segment} streaming={streaming} />
        </motion.div>
      ))}
      <AnimatePresence>
        {streaming ? (
          <motion.span
            className="chat-caret"
            aria-hidden="true"
            initial={{ opacity: 0, scale: 1 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: 'easeOut' }}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/**
 * One chat bubble.
 *
 * Entrance uses transform/opacity only and a light spring; only newly inserted
 * bubbles animate (`isNew`), so scrolling a long virtualized timeline never
 * re-plays scale animations on the whole list.
 */
export const ChatMessage = memo(function ChatMessage({
  message,
  character,
  persona,
  isNew,
  isStreaming,
  showDay,
  dayLabel,
}: ChatMessageProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const isUser = message.role === 'user';
  const editMessage = useStore((state) => state.editMessage);
  const regenerate = useStore((state) => state.regenerate);
  const deleteMessage = useStore((state) => state.deleteMessage);
  const openModal = useStore((state) => state.openModal);
  const requestConfirm = useStore((state) => state.requestConfirm);
  const toast = useStore((state) => state.toast);
  const settings = useStore((state) => state.settings);
  const displayName = isUser ? persona?.name || settings.userDisplayName : character.name;

  const streamed = useStreamBuffer(message.content, isStreaming);
  const body = stripTags(streamed);
  const isError = Boolean(message.meta.error);
  const animateIn = useRef(isNew || isStreaming).current;

  useOutsideClose(menuRef, menuOpen, () => setMenuOpen(false));

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    if (editing) setDraft(message.content);
  }, [editing, message.content]);

  const copy = async () => {
    await api.app.copyText(body);
    setCopied(true);
  };

  const saveEdit = async () => {
    if (!draft.trim()) {
      toast('消息内容不能为空', 'error');
      return;
    }
    await editMessage(message.id, draft);
    setEditing(false);
  };

  const confirmDelete = () => {
    requestConfirm({
      title: '删除这条消息？',
      message: '只删除当前这一条，后续消息会重新接到它的上一条。若要连同之后的内容一起删除，请选择“删除到此消息”。',
      confirmLabel: '删除消息',
      danger: true,
      action: () => deleteMessage(message.id, false),
    });
    setMenuOpen(false);
  };

  const confirmDeleteTo = () => {
    requestConfirm({
      title: '删除到此消息？',
      message: '这条消息以及它之后的所有分支消息都会被永久删除。此操作无法撤销。',
      confirmLabel: '删除到此',
      danger: true,
      action: () => deleteMessage(message.id, true),
    });
    setMenuOpen(false);
  };

  return (
    <motion.article
      className={cn('message', isUser ? 'message-user' : 'message-ai')}
      initial={animateIn ? { opacity: 0, scale: 0.95, y: 10 } : false}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={
        reduced
          ? { duration: 0 }
          : { type: 'spring', stiffness: 380, damping: 32, mass: 0.8 }
      }
    >
      {showDay ? (
        <div className="day-divider">
          <span>{dayLabel}</span>
        </div>
      ) : null}
      <div className="message-inner">
        <div className="message-avatar">
          <Avatar
            name={displayName}
            path={isUser ? null : character.avatarPath}
            size={isUser ? 32 : 40}
          />
        </div>
        <div className="message-main">
          <div className="message-head">
            <span className="message-name">{displayName}</span>
            {message.meta.ooc ? <span className="message-flag is-ooc">OOC</span> : null}
            <span className="message-time">{formatTime(message.createdAt)}</span>
          </div>

          {editing ? (
            <div className="message-editor">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                autoFocus
                rows={Math.min(14, Math.max(4, draft.split('\n').length + 1))}
              />
              <div className="message-editor-actions">
                <span className="editor-hint">编辑不会自动重新生成后续回复</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>
                  取消
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void saveEdit()}>
                  <Check size={13} /> 保存
                </button>
              </div>
            </div>
          ) : (
            <div className={cn('message-bubble', isError && 'has-error', isStreaming && 'is-streaming')}>
              {body ? (
                <StreamBody text={body} streaming={isStreaming} />
              ) : isStreaming ? (
                <TypingIndicator />
              ) : null}
            </div>
          )}

          {isError && !isStreaming ? (
            <div className="message-error">
              <AlertTriangle size={13} />
              <span>{message.meta.error}</span>
              {!isUser ? (
                <button type="button" className="text-btn" onClick={() => void regenerate(message.id)}>
                  <RotateCcw size={12} /> 重试
                </button>
              ) : null}
            </div>
          ) : null}

          {!isUser && settings.showTokenCounts && message.meta.tokens && !isStreaming ? (
            <div className="message-foot">
              <span>{message.meta.model ?? character.name}</span>
              <span className="foot-dot">·</span>
              <span>{message.meta.tokens} tok</span>
            </div>
          ) : null}

          {!editing ? (
            <div className={cn('message-actions', isUser && 'is-user')} ref={menuRef}>
              <button type="button" title="复制" aria-label="复制" onClick={() => void copy()}>
                {copied ? <Check size={15} /> : <Copy size={15} />}
              </button>
              <button
                type="button"
                title="编辑"
                aria-label="编辑"
                onClick={() => {
                  setEditing(true);
                  setDraft(message.content);
                }}
              >
                <Pencil size={15} />
              </button>
              {!isUser ? (
                <button
                  type="button"
                  title="重新生成"
                  aria-label="重新生成"
                  disabled={isStreaming}
                  onClick={() => void regenerate(message.id)}
                >
                  <RefreshCw size={15} />
                </button>
              ) : null}
              <button
                type="button"
                title="分支"
                aria-label="分支"
                onClick={() => openModal({ type: 'branches', chatId: message.chatId, messageId: message.id })}
              >
                <GitBranch size={15} />
              </button>
              <button type="button" title="更多" aria-label="更多" onClick={() => setMenuOpen(!menuOpen)}>
                <MoreHorizontal size={16} />
              </button>
              {menuOpen ? (
                <div className="message-menu">
                  <button type="button" onClick={confirmDelete}>
                    <Trash2 size={13} /> 删除这条
                  </button>
                  <button type="button" className="is-danger" onClick={confirmDeleteTo}>
                    <X size={13} /> 删除到此消息
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </motion.article>
  );
});
