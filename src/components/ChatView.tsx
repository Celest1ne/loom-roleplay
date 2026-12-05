import { useVirtualizer } from '@tanstack/react-virtual';
import { AlertTriangle, ChevronDown, RotateCcw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useStore } from '@/store/useStore';
import { ChatMessage } from './ChatMessage';
import { Composer } from './Composer';
import { EmptyState } from './EmptyState';
import { cn, formatDateDivider } from '@/lib/utils';

function ChatSkeleton() {
  return (
    <div className="chat-skeleton">
      {[0, 1, 2].map((index) => (
        <div className={cn('skeleton-message', index % 2 === 1 && 'is-user')} key={index}>
          <span className="skeleton-avatar" />
          <div className="skeleton-lines">
            <span style={{ width: `${36 + index * 7}%` }} />
            <span style={{ width: `${78 - index * 8}%` }} />
            <span style={{ width: `${58 + index * 5}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ChatView() {
  const bundle = useStore((state) => state.bundle);
  const loadingChat = useStore((state) => state.loadingChat);
  const newMessageIds = useStore((state) => state.newMessageIds);
  const streamingMessageId = useStore((state) => state.streamingMessageId);
  const streamError = useStore((state) => state.streamError);
  const clearStreamError = useStore((state) => state.clearStreamError);
  const regenerate = useStore((state) => state.regenerate);
  const activeChatId = useStore((state) => state.activeChatId);
  const messages = bundle?.messages ?? [];
  const scrollRef = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const lastCountRef = useRef(0);

  const virtualizer = useVirtualizer({
    count: messages.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => (messages[index]?.role === 'user' ? 108 : 196),
    overscan: 6,
    getItemKey: (index) => messages[index]?.id ?? index,
    measureElement: (element) => element.getBoundingClientRect().height,
  });

  const scrollToBottom = (behavior: ScrollBehavior = 'auto') => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTo({ top: element.scrollHeight, behavior });
    setAtBottom(true);
  };

  useEffect(() => {
    lastCountRef.current = 0;
    setAtBottom(true);
    const timer = setTimeout(() => scrollToBottom(), 80);
    return () => clearTimeout(timer);
  }, [activeChatId]);

  useEffect(() => {
    if (!messages.length) return;
    const increased = messages.length > lastCountRef.current;
    lastCountRef.current = messages.length;
    if (increased || (atBottom && streamingMessageId)) {
      requestAnimationFrame(() => scrollToBottom());
    }
  }, [messages.length, activeChatId, atBottom, streamingMessageId]);

  useEffect(() => {
    if (!atBottom || !streamingMessageId) return;
    const timer = setTimeout(() => {
      const element = scrollRef.current;
      if (element) element.scrollTop = element.scrollHeight;
    }, 40);
    return () => clearTimeout(timer);
  }, [messages, atBottom, streamingMessageId]);

  const lastAssistant = [...messages].reverse().find((message) => message.role === 'assistant');
  const hasMessages = messages.length > 0;

  return (
    <section className="chat-column">
      <div className="chat-scroll-wrap">
        <div
          className="chat-scroll"
          ref={scrollRef}
          onScroll={(event) => {
            const element = event.currentTarget;
            const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
            setAtBottom(distance < 130);
          }}
        >
          {loadingChat ? (
            <ChatSkeleton />
          ) : hasMessages ? (
            <div className="chat-virtual-inner" style={{ height: virtualizer.getTotalSize() }}>
              {virtualizer.getVirtualItems().map((row) => {
                const message = messages[row.index];
                if (!message) return null;
                const previous = messages[row.index - 1];
                const showDay =
                  !previous ||
                  new Date(previous.createdAt).toDateString() !== new Date(message.createdAt).toDateString();
                return (
                  <div
                    key={message.id}
                    data-index={row.index}
                    ref={virtualizer.measureElement}
                    className="virtual-row"
                    style={{ transform: `translateY(${row.start}px)` }}
                  >
                    <ChatMessage
                      message={message}
                      character={bundle!.character}
                      persona={bundle!.persona}
                      isNew={newMessageIds.includes(message.id)}
                      isStreaming={streamingMessageId === message.id}
                      showDay={showDay}
                      dayLabel={formatDateDivider(message.createdAt)}
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState />
          )}
        </div>

        {!atBottom && hasMessages ? (
          <button type="button" className="scroll-bottom-btn" onClick={() => scrollToBottom('smooth')} title="回到最新">
            <ChevronDown size={20} />
          </button>
        ) : null}
      </div>

      {streamError ? (
        <div className="stream-error-banner">
          <AlertTriangle size={14} />
          <span>{streamError}</span>
          <div className="stream-error-actions">
            {lastAssistant ? (
              <button type="button" className="text-btn" onClick={() => void regenerate(lastAssistant.id)}>
                <RotateCcw size={12} /> 重试
              </button>
            ) : null}
            <button type="button" className="text-btn" onClick={clearStreamError}>
              <X size={12} /> 关闭
            </button>
          </div>
        </div>
      ) : null}

      {bundle ? <Composer /> : null}
    </section>
  );
}
