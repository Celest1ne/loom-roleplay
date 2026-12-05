import {
  ArrowUp,
  CircleSlash2,
  Drama,
  GitBranch,
  Loader2,
  RefreshCw,
  Sparkles,
  Square,
  UserRound,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useStore } from '@/store/useStore';
import { estimateTokens } from '../../electron/tokens';
import { cn } from '@/lib/utils';
import { Badge } from './ui';

export function Composer() {
  const bundle = useStore((state) => state.bundle);
  const composer = useStore((state) => state.composer);
  const setComposer = useStore((state) => state.setComposer);
  const settings = useStore((state) => state.settings);
  const isStreaming = useStore((state) => state.isStreaming);
  const isSending = useStore((state) => state.isSending);
  const send = useStore((state) => state.send);
  const stop = useStore((state) => state.stop);
  const continueChat = useStore((state) => state.continueChat);
  const regenerate = useStore((state) => state.regenerate);
  const openModal = useStore((state) => state.openModal);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const messages = bundle?.messages ?? [];
  const lastAssistant = [...messages].reverse().find((message) => message.role === 'assistant');
  const busy = isStreaming || isSending;
  const disabled = !bundle || busy;
  const tokens = estimateTokens(composer.content);

  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = '0px';
    element.style.height = `${Math.min(220, Math.max(58, element.scrollHeight))}px`;
  }, [composer.content]);

  useEffect(() => {
    const focus = () => textareaRef.current?.focus();
    window.addEventListener('loom:focus-composer', focus);
    return () => window.removeEventListener('loom:focus-composer', focus);
  }, []);

  const doSend = () => {
    if (disabled || !composer.content.trim()) return;
    void send();
  };

  return (
    <div className="composer-wrap">
      <div className="composer-quick">
        <button
          type="button"
          className="quick-persona"
          onClick={() => openModal({ type: 'persona' })}
          title="编辑用户人设"
        >
          <UserRound size={12} />
          <span>{bundle?.persona?.name || settings.userDisplayName || '用户人设'}</span>
          {bundle?.persona ? <span className="quick-persona-role">{bundle.persona.identity?.slice(0, 16)}</span> : null}
        </button>
        <div className="quick-spacer" />
        {isStreaming ? (
          <span className="quick-status">
            <Loader2 size={12} className="spin" /> 正在生成
          </span>
        ) : null}
        {lastAssistant && !busy ? (
          <button type="button" className="quick-action" onClick={() => void continueChat()} title="从最后一条回复继续">
            <Sparkles size={12} /> 继续
          </button>
        ) : null}
        {lastAssistant && !busy ? (
          <button type="button" className="quick-action" onClick={() => void regenerate(lastAssistant.id)} title="重新生成最后一条回复">
            <RefreshCw size={12} /> 重写
          </button>
        ) : null}
        {bundle ? (
          <button
            type="button"
            className="quick-action"
            onClick={() => openModal({ type: 'branches', chatId: bundle.chat.id, messageId: lastAssistant?.id })}
            title="查看分支树"
          >
            <GitBranch size={12} /> 分支
          </button>
        ) : null}
      </div>

      <div className={cn('composer', composer.ooc && 'is-ooc', busy && 'is-busy')}>
        {composer.ooc ? (
          <div className="ooc-strip">
            <Drama size={13} />
            <span>
              已暂停角色扮演（OOC）。这一轮会以助手身份回答，不进入长期剧情。<b>[IC]</b> 或普通输入可恢复。
            </span>
            <button type="button" onClick={() => setComposer({ ooc: false })}>
              <X size={12} />
            </button>
          </div>
        ) : null}

        {composer.showTemp ? (
          <div className="temp-instruction-panel">
            <div className="temp-head">
              <span>
                <Wand2 size={12} /> 本轮临时指令
              </span>
              <button type="button" onClick={() => setComposer({ showTemp: false })}>
                <X size={12} />
              </button>
            </div>
            <textarea
              value={composer.tempInstruction}
              onChange={(event) => setComposer({ tempInstruction: event.target.value })}
              placeholder="例如：这一轮让艾拉更警惕，不要提到钟楼。只影响本次请求，不写入长期历史。"
              rows={2}
            />
          </div>
        ) : null}

        <textarea
          ref={textareaRef}
          className="composer-input"
          value={composer.content}
          disabled={!bundle}
          onChange={(event) => setComposer({ content: event.target.value })}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            const sendByEnter = settings.sendOnEnter;
            const withModifier = event.ctrlKey || event.metaKey;
            if ((sendByEnter && !event.shiftKey) || withModifier) {
              event.preventDefault();
              doSend();
            }
          }}
          placeholder={
            !bundle
              ? '先选择一个角色开始故事…'
              : composer.ooc
                ? '以助手身份说话。可以讨论设定、检查提示词，或让角色暂停扮演…'
                : `对${bundle.character.name}说些什么。动作、对白与环境描写都可以…`
          }
          rows={2}
          spellCheck={false}
        />

        <div className="composer-bar">
          <div className="composer-tools">
            <button
              type="button"
              className={cn('tool-btn', composer.ooc && 'is-active')}
              onClick={() => setComposer({ ooc: !composer.ooc })}
              title="暂停角色扮演（OOC）"
            >
              <CircleSlash2 size={15} />
              OOC
            </button>
            <button
              type="button"
              className={cn('tool-btn', composer.showTemp && 'is-active')}
              onClick={() => setComposer({ showTemp: !composer.showTemp })}
              title="本轮临时指令"
            >
              <Wand2 size={15} />
              临时指令
            </button>
            {composer.tempInstruction.trim() && !composer.showTemp ? (
              <Badge tone="violet" className="temp-chip">
                <Wand2 size={10} /> 已附加临时指令
              </Badge>
            ) : null}
          </div>
          <div className="composer-send">
            <span className="composer-tokens">
              {composer.content.length ? `${composer.content.length} 字 · ~${tokens} tok` : 'Enter 发送 · Shift+Enter 换行'}
            </span>
            {busy ? (
              <button type="button" className="send-btn stop" onClick={() => void stop()} title="停止生成">
                <Square size={13} fill="currentColor" />
              </button>
            ) : (
              <button type="button" className="send-btn" onClick={doSend} disabled={!composer.content.trim()} title="发送">
                <ArrowUp size={20} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
