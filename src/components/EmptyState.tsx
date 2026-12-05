import { ArrowRight, BookOpen, Sparkles, Upload, UserRound } from 'lucide-react';
import { useStore } from '@/store/useStore';
import { Avatar, Badge } from './ui';

export function EmptyState() {
  const bundle = useStore((state) => state.bundle);
  const characters = useStore((state) => state.characters);
  const openModal = useStore((state) => state.openModal);
  const importCharacter = useStore((state) => state.importCharacter);
  const createChat = useStore((state) => state.createChat);
  const setLeftOpen = useStore((state) => state.setLeftOpen);
  const setLeftTab = useStore((state) => state.setLeftTab);

  const focusComposer = () => {
    window.dispatchEvent(new CustomEvent('loom:focus-composer'));
  };

  if (!bundle) {
    return (
      <div className="empty-state empty-welcome">
        <div className="welcome-glow" />
        <span className="welcome-mark">
          <svg viewBox="0 0 64 64" width="58" height="58">
            <path d="M32 5 59 32 32 59 5 32Z" fill="none" stroke="currentColor" strokeWidth="1" opacity=".5" />
            <path d="M32 14 50 32 32 50 14 32Z" fill="none" stroke="currentColor" strokeWidth="1" opacity=".8" />
            <path d="M9 32h46M32 9v46" stroke="currentColor" strokeWidth=".6" opacity=".4" />
            <circle cx="32" cy="32" r="3" fill="currentColor" />
          </svg>
        </span>
        <span className="welcome-eyebrow">LOCAL-FIRST ROLEPLAY STUDIO</span>
        <h1>让故事从一张角色卡开始</h1>
        <p className="welcome-lead">
          连接本地 Ollama，或任意 OpenAI 兼容接口。角色卡、世界书、状态与长期记忆，都在你自己的电脑里。
        </p>
        <div className="welcome-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={() => openModal({ type: 'character' })}>
            <Sparkles size={15} /> 创建角色
          </button>
          <button type="button" className="btn btn-outline btn-lg" onClick={() => void importCharacter()}>
            <Upload size={15} /> 导入 SillyTavern 角色卡
          </button>
        </div>
        <div className="welcome-flow">
          <div>
            <span>01</span>
            <strong>导入角色</strong>
            <p>PNG / JSON 角色卡，自动解析世界书。</p>
          </div>
          <div>
            <span>02</span>
            <strong>连接模型</strong>
            <p>Ollama qwen2.5:7b 或 DeepSeek。</p>
          </div>
          <div>
            <span>03</span>
            <strong>开始对话</strong>
            <p>状态、记忆与分支自动保存。</p>
          </div>
        </div>
        {!characters.length ? (
          <p className="welcome-hint">角色库为空。先导入一张角色卡，即可立即开始。</p>
        ) : null}
      </div>
    );
  }

  const { character } = bundle;
  const greetings = [character.greeting, ...character.altGreetings].filter(Boolean);

  return (
    <div className="empty-state empty-character">
      <div className="character-intro-card">
        <div className="character-intro-top">
          <Avatar name={character.name} path={character.avatarPath} size={76} square />
          <div>
            <span className="welcome-eyebrow">NEW STORY</span>
            <h1>{character.name}</h1>
            <p className="character-intro-identity">
              {character.identity || '身份未设定'} {character.age ? `· ${character.age}` : ''}
            </p>
            <div className="character-intro-tags">
              {character.tags.slice(0, 4).map((tag) => (
                <Badge key={tag} tone="neutral">
                  {tag}
                </Badge>
              ))}
              {character.worldbookId ? (
                <Badge tone="violet">
                  <BookOpen size={10} /> 世界书
                </Badge>
              ) : null}
            </div>
          </div>
        </div>
        <p className="character-intro-scene">{character.scenario || '故事还没有设定场景。'}</p>
        <div className="character-intro-actions">
          <button type="button" className="btn btn-primary" onClick={focusComposer}>
            <ArrowRight size={14} /> 开始第一句
          </button>
          <button type="button" className="btn btn-outline" onClick={() => openModal({ type: 'character', characterId: character.id })}>
            <UserRound size={14} /> 查看角色卡
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setLeftTab('characters');
              setLeftOpen(true);
            }}
          >
            角色库
          </button>
        </div>
        {greetings.length > 1 ? (
          <div className="alt-greeting-list">
            <span>备选开场</span>
            {greetings.slice(1, 4).map((greeting, index) => (
              <button
                key={index}
                type="button"
                onClick={() => void createChat(character.id, index + 1)}
                title={greeting}
              >
                “{greeting.replace(/\s+/g, ' ').slice(0, 42)}…”
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <p className="character-intro-hint">
        输入第一句话开始。左侧工作台可以切换会话、角色和世界书；右侧抽屉查看状态、记忆与本次实际发送的提示词。
      </p>
    </div>
  );
}
