import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  BookOpen,
  ChevronRight,
  FileUp,
  FolderOpen,
  GitBranch,
  Globe2,
  MessageSquarePlus,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useStore } from '@/store/useStore';
import { api, isElectron } from '@/lib/bridge';
import type { Character, ChatSummary } from '@shared/types';
import { Avatar, Badge, IconButton } from './ui';
import { cn, formatRelative, motionDuration, truncate } from '@/lib/utils';

type Tab = 'chats' | 'characters' | 'worlds';

function ChatRow({
  chat,
  character,
  active,
  onOpen,
  onDelete,
}: {
  chat: ChatSummary;
  character?: Character;
  active: boolean;
  onOpen: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className={cn('list-row chat-row', active && 'is-active')}
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter') onOpen();
      }}
    >
      <Avatar name={character?.name ?? '?'} path={character?.avatarPath} size={32} />
      <div className="list-row-body">
        <div className="list-row-title-line">
          <span className="list-row-title">{chat.title}</span>
          {chat.branchOfChatId ? <GitBranch size={11} className="row-inline-icon" /> : null}
          {chat.ooc ? <span className="ooc-dot" title="OOC 模式" /> : null}
        </div>
        <div className="list-row-sub">
          <span className="list-row-preview">{truncate(chat.lastMessage || '尚无消息', 34)}</span>
        </div>
        <div className="list-row-meta">
          <span>{formatRelative(chat.updatedAt)}</span>
          <span>·</span>
          <span>{chat.messageCount} 条</span>
        </div>
      </div>
      <IconButton
        label="删除会话"
        className="row-hover-action"
        onClick={(event) => {
          event.stopPropagation();
          onDelete();
        }}
      >
        <Trash2 size={13} />
      </IconButton>
    </div>
  );
}

export function LeftDrawer() {
  const open = useStore((state) => state.leftOpen);
  const setOpen = useStore((state) => state.setLeftOpen);
  const tab = useStore((state) => state.leftTab);
  const setTab = useStore((state) => state.setLeftTab);
  const chats = useStore((state) => state.chats);
  const characters = useStore((state) => state.characters);
  const worldbooks = useStore((state) => state.worldbooks);
  const bundle = useStore((state) => state.bundle);
  const settings = useStore((state) => state.settings);
  const loadChat = useStore((state) => state.loadChat);
  const createChat = useStore((state) => state.createChat);
  const deleteChat = useStore((state) => state.deleteChat);
  const importChat = useStore((state) => state.importChat);
  const openModal = useStore((state) => state.openModal);
  const requestConfirm = useStore((state) => state.requestConfirm);
  const importCharacter = useStore((state) => state.importCharacter);
  const importWorldbook = useStore((state) => state.importWorldbook);
  const saveWorldbook = useStore((state) => state.saveWorldbook);
  const deleteWorldbook = useStore((state) => state.deleteWorldbook);
  const toast = useStore((state) => state.toast);
  const animationMode = useStore((state) => state.settings.animationMode);
  const reduced = useReducedMotion();
  const [query, setQuery] = useState('');

  const duration = reduced ? 0 : motionDuration(animationMode, 0.24);
  const motionOff = reduced || animationMode === 'off';
  const paneDuration = motionOff ? 0 : motionDuration(animationMode, 0.2);
  const paneOffset = motionOff ? 0 : 8;
  const characterMap = useMemo(() => new Map(characters.map((character) => [character.id, character])), [characters]);
  const chatCounts = useMemo(() => {
    const map = new Map<string, number>();
    chats.forEach((chat) => map.set(chat.characterId, (map.get(chat.characterId) ?? 0) + 1));
    return map;
  }, [chats]);

  const normalized = query.trim().toLowerCase();
  const filteredChats = chats.filter((chat) => {
    if (!normalized) return true;
    const character = characterMap.get(chat.characterId);
    return `${chat.title} ${chat.lastMessage} ${character?.name ?? ''}`.toLowerCase().includes(normalized);
  });
  const filteredCharacters = characters.filter((character) => {
    if (!normalized) return true;
    return `${character.name} ${character.identity} ${character.tags.join(' ')}`.toLowerCase().includes(normalized);
  });
  const filteredBooks = worldbooks.filter((book) => {
    if (!normalized) return true;
    return `${book.name} ${book.description}`.toLowerCase().includes(normalized);
  });

  const startChat = (character: Character) => {
    const existing = chats
      .filter((chat) => chat.characterId === character.id)
      .sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (existing) void loadChat(existing.id);
    else void createChat(character.id);
    setOpen(false);
  };

  const startNewChat = () => {
    const character =
      bundle?.character ??
      characters.find((item) => item.id === settings.activeCharacterId) ??
      characters[0];
    if (!character) {
      toast('请先创建一个角色，或导入 SillyTavern 角色卡', 'info');
      openModal({ type: 'character' });
      return;
    }
    void createChat(character.id);
  };

  const confirmDeleteChat = (chat: ChatSummary) => {
    requestConfirm({
      title: '删除这条会话？',
      message: `「${chat.title}」及其所有分支消息、状态与记忆都会被永久删除，此操作无法撤销。`,
      confirmLabel: '删除会话',
      danger: true,
      action: () => deleteChat(chat.id),
    });
  };

  const confirmDeleteCharacter = (character: Character) => {
    requestConfirm({
      title: `删除角色「${character.name}」？`,
      message: '该角色关联的所有会话、消息、状态与记忆都会被永久删除。世界书不会被删除。',
      confirmLabel: '删除角色',
      danger: true,
      action: async () => {
        await api.characters.remove(character.id);
        await useStore.getState().refreshBootstrap();
        const next = useStore.getState().chats[0];
        if (next) await loadChat(next.id);
        else useStore.setState({ bundle: null, activeChatId: null });
        toast('角色已删除', 'success');
      },
    });
  };

  const confirmDeleteBook = (id: string, name: string) => {
    requestConfirm({
      title: `删除世界书「${name}」？`,
      message: '所有条目会被永久删除，绑定它的角色将自动解除绑定。此操作无法撤销。',
      confirmLabel: '删除世界书',
      danger: true,
      action: () => deleteWorldbook(id),
    });
  };

  return (
    <AnimatePresence>
      {open ? (
        <>
          <motion.div
            className="drawer-scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration }}
            onClick={() => setOpen(false)}
          />
          <motion.aside
            className="drawer drawer-left"
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ duration, ease: [0.16, 1, 0.3, 1] }}
            aria-label="工作台"
          >
            <div className="drawer-head">
              <div>
                <span className="drawer-eyebrow">WORKSPACE</span>
                <h2>工作台</h2>
              </div>
              <IconButton label="关闭" onClick={() => setOpen(false)}>
                <X size={16} />
              </IconButton>
            </div>

            <div className="segmented drawer-tabs">
              <button type="button" className={cn('segmented-item', tab === 'chats' && 'is-active')} onClick={() => setTab('chats')}>
                会话 <span className="seg-count">{chats.length}</span>
              </button>
              <button
                type="button"
                className={cn('segmented-item', tab === 'characters' && 'is-active')}
                onClick={() => setTab('characters')}
              >
                角色 <span className="seg-count">{characters.length}</span>
              </button>
              <button type="button" className={cn('segmented-item', tab === 'worlds' && 'is-active')} onClick={() => setTab('worlds')}>
                世界书 <span className="seg-count">{worldbooks.length}</span>
              </button>
            </div>

            <div className="drawer-search">
              <Search size={14} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={tab === 'chats' ? '搜索会话、角色…' : tab === 'characters' ? '搜索角色、标签…' : '搜索世界书…'}
              />
              {query ? (
                <button type="button" onClick={() => setQuery('')} aria-label="清空搜索">
                  <X size={12} />
                </button>
              ) : null}
            </div>

            <div className="drawer-scroll">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={tab}
                  className="drawer-pane"
                  initial={{ opacity: 0, y: paneOffset }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -paneOffset }}
                  transition={{ duration: paneDuration, ease: 'easeOut' }}
                >
              {tab === 'chats' ? (
                <div className="drawer-section">
                  <div className="section-title-row">
                    <span>最近会话</span>
                    <div className="section-actions">
                      <IconButton label="导入 SillyTavern 聊天记录" onClick={() => void importChat('sillytavern')}>
                        <Upload size={13} />
                      </IconButton>
                      <IconButton label="导入聊天 JSON" onClick={() => void importChat('json')}>
                        <FileUp size={13} />
                      </IconButton>
                    </div>
                  </div>
                  <button type="button" className="new-session-btn" onClick={startNewChat}>
                    <span className="new-session-icon">
                      <MessageSquarePlus size={15} />
                    </span>
                    <span>
                      <strong>新会话</strong>
                      <small>与当前角色开始一段新故事</small>
                    </span>
                    <ChevronRight size={14} />
                  </button>
                  <div className="list-stack">
                    {filteredChats.map((chat) => (
                      <ChatRow
                        key={chat.id}
                        chat={chat}
                        character={characterMap.get(chat.characterId)}
                        active={bundle?.chat.id === chat.id}
                        onOpen={() => {
                          void loadChat(chat.id);
                          setOpen(false);
                        }}
                        onDelete={() => confirmDeleteChat(chat)}
                      />
                    ))}
                    {!filteredChats.length ? <p className="drawer-empty">还没有会话。创建一个角色，或导入聊天记录。</p> : null}
                  </div>
                </div>
              ) : null}

              {tab === 'characters' ? (
                <div className="drawer-section" data-tour="character-library">
                  <div className="section-title-row">
                    <span>角色库</span>
                    <div className="section-actions" data-tour="character-create">
                      <IconButton label="导入 SillyTavern 角色卡" onClick={() => void importCharacter()}>
                        <Upload size={13} />
                      </IconButton>
                      <IconButton label="新建角色" onClick={() => openModal({ type: 'character' })}>
                        <Plus size={14} />
                      </IconButton>
                    </div>
                  </div>
                  <div className="list-stack">
                    {filteredCharacters.map((character) => (
                      <div
                        key={character.id}
                        className={cn('list-row character-row', bundle?.character.id === character.id && 'is-active')}
                        role="button"
                        tabIndex={0}
                        onClick={() => startChat(character)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') startChat(character);
                        }}
                      >
                        <Avatar name={character.name} path={character.avatarPath} size={38} />
                        <div className="list-row-body">
                          <div className="list-row-title-line">
                            <span className="list-row-title">{character.name}</span>
                            {character.worldbookId ? (
                              <span className="row-inline-icon" title="已绑定世界书">
                                <BookOpen size={11} />
                              </span>
                            ) : null}
                          </div>
                          <div className="list-row-sub">{truncate(character.identity || character.personality || '尚未填写身份', 30)}</div>
                          <div className="list-row-meta">
                            <span>{chatCounts.get(character.id) ?? 0} 个会话</span>
                            {character.tags[0] ? <Badge tone="neutral">{character.tags[0]}</Badge> : null}
                          </div>
                        </div>
                        <div className="row-action-group">
                          <IconButton
                            label="编辑角色卡"
                            className="row-hover-action"
                            onClick={(event) => {
                              event.stopPropagation();
                              openModal({ type: 'character', characterId: character.id });
                            }}
                          >
                            <Pencil size={13} />
                          </IconButton>
                          <IconButton
                            label="删除角色"
                            className="row-hover-action danger-hover"
                            onClick={(event) => {
                              event.stopPropagation();
                              confirmDeleteCharacter(character);
                            }}
                          >
                            <Trash2 size={13} />
                          </IconButton>
                        </div>
                      </div>
                    ))}
                    {!filteredCharacters.length ? <p className="drawer-empty">角色库是空的。导入一张 PNG 角色卡，或从零创建。</p> : null}
                  </div>
                  <div className="drawer-cta-grid">
                    <button type="button" className="cta-tile" onClick={() => openModal({ type: 'character' })}>
                      <Sparkles size={15} />
                      <span>从零创建</span>
                    </button>
                    <button type="button" className="cta-tile" onClick={() => void importCharacter()}>
                      <Upload size={15} />
                      <span>导入角色卡</span>
                    </button>
                  </div>
                </div>
              ) : null}

              {tab === 'worlds' ? (
                <div className="drawer-section">
                  <div className="section-title-row">
                    <span>世界书</span>
                    <div className="section-actions">
                      <IconButton label="导入 SillyTavern 世界书" onClick={() => void importWorldbook()}>
                        <Upload size={13} />
                      </IconButton>
                      <IconButton
                        label="新建世界书"
                        onClick={async () => {
                          const book = await saveWorldbook({ name: '新世界书', description: '' });
                          if (book) openModal({ type: 'worldbook', worldbookId: book.id });
                        }}
                      >
                        <Plus size={14} />
                      </IconButton>
                    </div>
                  </div>
                  <div className="list-stack">
                    {filteredBooks.map((book) => (
                      <div
                        key={book.id}
                        className="list-row world-row"
                        role="button"
                        tabIndex={0}
                        onClick={() => openModal({ type: 'worldbook', worldbookId: book.id })}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') openModal({ type: 'worldbook', worldbookId: book.id });
                        }}
                      >
                        <span className="world-icon">
                          <Globe2 size={17} />
                        </span>
                        <div className="list-row-body">
                          <div className="list-row-title-line">
                            <span className="list-row-title">{book.name}</span>
                            {book.source === 'sillytavern' ? <Badge tone="violet">ST</Badge> : null}
                          </div>
                          <div className="list-row-sub">{truncate(book.description || '没有描述', 38)}</div>
                          <div className="list-row-meta">
                            <span>{book.entryCount} 个条目</span>
                            <span>·</span>
                            <span>{formatRelative(book.updatedAt)}</span>
                          </div>
                        </div>
                        <IconButton
                          label="删除世界书"
                          className="row-hover-action danger-hover"
                          onClick={(event) => {
                            event.stopPropagation();
                            confirmDeleteBook(book.id, book.name);
                          }}
                        >
                          <Trash2 size={13} />
                        </IconButton>
                      </div>
                    ))}
                    {!filteredBooks.length ? <p className="drawer-empty">世界书为空。导入 SillyTavern 世界书 JSON，或手动建立设定。</p> : null}
                  </div>
                </div>
              ) : null}
                </motion.div>
              </AnimatePresence>
            </div>

            <div className="drawer-foot">
              <button
                type="button"
                className="drawer-workshop-btn"
                onClick={() => openModal({ type: 'workshop' })}
                title="工坊：找角色、生成起点、导入角色卡"
              >
                <Sparkles size={13} />
                <span>去工坊找角色</span>
              </button>
              <button type="button" className="data-dir-btn" onClick={() => void api.app.openDataDir()} title="打开数据目录">
                <FolderOpen size={13} />
                <span>{isElectron ? '本地数据目录' : '浏览器预览 · 内存数据'}</span>
              </button>
              <span className="version-tag">v{useStore.getState().appVersion.split(' ')[0]}</span>
            </div>
          </motion.aside>
        </>
      ) : null}
    </AnimatePresence>
  );
}
