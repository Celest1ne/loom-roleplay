import { Check, Copy, GitBranch, GitFork, Loader2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChatMessage, ChatTree } from '@shared/types';
import { useStore } from '@/store/useStore';
import { api } from '@/lib/bridge';
import { Badge, ModalShell } from './ui';
import { cn, formatTime, truncate } from '@/lib/utils';

interface TreeRow {
  message: ChatMessage;
  depth: number;
  siblingIndex: number;
  siblingCount: number;
  childCount: number;
}

function flattenTree(messages: ChatMessage[]): { rows: TreeRow[]; branchPoints: number } {
  const byParent = new Map<string | null, ChatMessage[]>();
  const ids = new Set(messages.map((message) => message.id));
  messages.forEach((message) => {
    const parent = message.parentId && ids.has(message.parentId) ? message.parentId : null;
    const list = byParent.get(parent) ?? [];
    list.push(message);
    byParent.set(parent, list);
  });
  byParent.forEach((list) => list.sort((a, b) => a.createdAt - b.createdAt));
  const rows: TreeRow[] = [];
  let branchPoints = 0;
  const walk = (parent: string | null, depth: number) => {
    const children = byParent.get(parent) ?? [];
    if (children.length > 1) branchPoints += 1;
    children.forEach((message, index) => {
      const kids = byParent.get(message.id) ?? [];
      rows.push({
        message,
        depth,
        siblingIndex: index,
        siblingCount: children.length,
        childCount: kids.length,
      });
      walk(message.id, depth + 1);
    });
  };
  walk(null, 0);
  return { rows, branchPoints };
}

export function BranchModal() {
  const modal = useStore((state) => state.modal);
  const closeModal = useStore((state) => state.closeModal);
  const switchBranch = useStore((state) => state.switchBranch);
  const branchFromMessage = useStore((state) => state.branchFromMessage);
  const toast = useStore((state) => state.toast);
  const [tree, setTree] = useState<ChatTree | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const open = modal?.type === 'branches';
  const chatId = modal?.type === 'branches' ? modal.chatId : undefined;
  const focusMessageId = modal?.type === 'branches' ? modal.messageId : undefined;

  useEffect(() => {
    if (!open || !chatId) return;
    setLoading(true);
    setError(null);
    setSelectedId(focusMessageId ?? null);
    void api.chats
      .tree(chatId)
      .then((result) => setTree(result))
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
      .finally(() => setLoading(false));
  }, [open, chatId, focusMessageId]);

  const { rows, branchPoints } = useMemo(() => flattenTree(tree?.messages ?? []), [tree]);

  const messageById = useMemo(() => new Map(rows.map((row) => [row.message.id, row])), [rows]);

  const activePath = useMemo(() => {
    const path = new Set<string>();
    let cursor = tree?.activeLeafId ?? null;
    while (cursor) {
      path.add(cursor);
      cursor = tree?.messages.find((message) => message.id === cursor)?.parentId ?? null;
    }
    return path;
  }, [tree]);

  const focusId = selectedId ?? focusMessageId ?? tree?.activeLeafId ?? null;
  const focusRow = focusId ? messageById.get(focusId) : undefined;

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      const element = scrollRef.current?.querySelector<HTMLElement>(`[data-message-id="${focusId}"]`);
      element?.scrollIntoView({ block: 'center', behavior: 'auto' });
    }, 120);
    return () => clearTimeout(timer);
  }, [open, focusId, rows.length]);

  const copy = async (message: ChatMessage) => {
    await api.app.copyText(message.content);
    toast('消息已复制', 'success');
  };

  return (
    <ModalShell open={open} onClose={closeModal} width={980} className="branch-modal">
      <header className="modal-head">
        <div>
          <span className="modal-eyebrow">TIMELINE</span>
          <h2>分支树</h2>
          <p>每条消息是一个节点。重写会创建兄弟节点，不会覆盖原回复。</p>
        </div>
        <div className="branch-head-actions">
          {focusRow ? (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={async () => {
                setBusyId(focusRow.message.id);
                try {
                  await branchFromMessage(focusRow.message.id);
                } finally {
                  setBusyId(null);
                }
              }}
            >
              <GitFork size={13} /> 从此创建会话
            </button>
          ) : null}
          <button type="button" className="icon-btn" onClick={closeModal} aria-label="关闭">
            <X size={17} />
          </button>
        </div>
      </header>

      <div className="branch-stats">
        <div>
          <span>节点</span>
          <strong>{rows.length}</strong>
        </div>
        <div>
          <span>分叉点</span>
          <strong>{branchPoints}</strong>
        </div>
        <div>
          <span>当前叶节点</span>
          <strong>{tree?.activeLeafId ? truncate(messageById.get(tree.activeLeafId)?.message.content ?? '—', 34) : '无'}</strong>
        </div>
        <div className="branch-legend">
          <span><i className="legend-dot is-active" /> 当前路径</span>
          <span><i className="legend-dot" /> 其他分支</span>
        </div>
      </div>

      <div className="branch-body" ref={scrollRef}>
        {loading ? (
          <div className="modal-loading">
            <Loader2 size={17} className="spin" /> 正在读取时间线…
          </div>
        ) : error ? (
          <div className="modal-loading is-error">{error}</div>
        ) : (
          <div className="tree">
            {rows.map((row) => {
              const isActive = activePath.has(row.message.id);
              const isLeaf = row.message.id === tree?.activeLeafId;
              const isSelected = row.message.id === focusId;
              return (
                <div
                  key={row.message.id}
                  className={cn('tree-row', isActive && 'is-active', isSelected && 'is-selected')}
                  data-message-id={row.message.id}
                  style={{ paddingLeft: 16 + row.depth * 26 }}
                  onClick={() => setSelectedId(row.message.id)}
                >
                  {row.depth > 0 ? <span className="tree-elbow" /> : null}
                  <span className={cn('tree-node-dot', row.message.role === 'user' ? 'is-user' : 'is-ai')} />
                  <div className="tree-node">
                    <div className="tree-node-head">
                      <span className={cn('tree-role', row.message.role === 'user' ? 'is-user' : 'is-ai')}>
                        {row.message.role === 'user' ? '你' : '角色'}
                      </span>
                      <span className="tree-time">{formatTime(row.message.createdAt)}</span>
                      {row.siblingCount > 1 ? (
                        <Badge tone="violet">
                          分支 {row.siblingIndex + 1}/{row.siblingCount}
                        </Badge>
                      ) : null}
                      {row.childCount > 1 ? <Badge tone="warn">{row.childCount} 个后续</Badge> : null}
                      {isLeaf ? <Badge tone="ok">当前</Badge> : null}
                      {row.message.meta.ooc ? <Badge tone="neutral">OOC</Badge> : null}
                    </div>
                    <p className="tree-content">{truncate(row.message.content, 148)}</p>
                    <div className="tree-actions">
                      <button
                        type="button"
                        className="text-btn"
                        onClick={async () => {
                          if (isLeaf) return;
                          setBusyId(row.message.id);
                          try {
                            await switchBranch(row.message.id);
                            closeModal();
                            toast('已切换时间线', 'success');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        disabled={isLeaf || busyId === row.message.id}
                      >
                        {busyId === row.message.id ? <Loader2 size={11} className="spin" /> : <Check size={11} />}
                        切换到此
                      </button>
                      <button
                        type="button"
                        className="text-btn"
                        onClick={() => void branchFromMessage(row.message.id)}
                        disabled={busyId === row.message.id}
                      >
                        <GitFork size={11} /> 独立分支
                      </button>
                      <button type="button" className="text-btn" onClick={() => void copy(row.message)}>
                        <Copy size={11} /> 复制
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <footer className="branch-foot">
        <span>
          <GitBranch size={12} /> 当前路径高亮显示。切换叶节点会改变之后注入的历史。
        </span>
        <span>共 {rows.length} 个节点</span>
      </footer>
    </ModalShell>
  );
}
