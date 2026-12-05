import {
  BookOpen,
  Copy,
  Download,
  KeyRound,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useStore } from '@/store/useStore';
import { Avatar, Badge } from './ui';
import { truncate } from '@/lib/utils';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="pane-section">
      <h4>{title}</h4>
      <div className="pane-section-body">{children}</div>
    </section>
  );
}

export function CharacterPane() {
  const bundle = useStore((state) => state.bundle);
  const openModal = useStore((state) => state.openModal);
  const duplicateCharacter = useStore((state) => state.duplicateCharacter);
  const exportCharacter = useStore((state) => state.exportCharacter);
  const deleteCharacter = useStore((state) => state.deleteCharacter);
  const requestConfirm = useStore((state) => state.requestConfirm);
  const setRightTab = useStore((state) => state.setRightTab);
  const createChat = useStore((state) => state.createChat);
  const worldbooks = useStore((state) => state.worldbooks);

  if (!bundle) {
    return <div className="pane-empty">选择一个会话后，这里会显示角色卡。</div>;
  }
  const { character } = bundle;
  const book = worldbooks.find((item) => item.id === character.worldbookId);

  return (
    <div className="pane character-pane">
      <div className="character-pane-head">
        <Avatar name={character.name} path={character.avatarPath} size={62} square />
        <div className="character-pane-title">
          <h3>{character.name}</h3>
          <p>{character.identity || '身份未设定'}</p>
          <div className="character-pane-tags">
            {character.tags.slice(0, 5).map((tag) => (
              <Badge key={tag} tone="neutral">
                {tag}
              </Badge>
            ))}
          </div>
        </div>
      </div>

      <div className="pane-action-row">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => openModal({ type: 'character', characterId: character.id })}>
          <Pencil size={12} /> 编辑角色卡
        </button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => void createChat(character.id)}>
          <Plus size={12} /> 新会话
        </button>
      </div>
      <div className="pane-icon-row">
        <button type="button" onClick={() => void duplicateCharacter(character.id)} title="复制角色">
          <Copy size={13} /> 复制
        </button>
        <button type="button" onClick={() => void exportCharacter(character.id)} title="导出 SillyTavern JSON">
          <Download size={13} /> 导出
        </button>
        <button
          type="button"
          className="danger"
          onClick={() =>
            requestConfirm({
              title: `删除角色「${character.name}」？`,
              message: '与该角色关联的所有会话、状态与记忆都会被删除。此操作无法撤销。',
              confirmLabel: '删除角色',
              danger: true,
              action: () => deleteCharacter(character.id),
            })
          }
        >
          <Trash2 size={13} /> 删除
        </button>
      </div>

      <div className="pane-meta-grid">
        <div>
          <span>年龄</span>
          <strong>{character.age || '未设定'}</strong>
        </div>
        <div>
          <span>默认模型</span>
          <strong>{bundle.model?.name ?? '跟随全局'}</strong>
        </div>
        <div>
          <span>世界书</span>
          <strong>{book?.name ?? '未绑定'}</strong>
        </div>
        <div>
          <span>开场白</span>
          <strong>{1 + character.altGreetings.length} 个</strong>
        </div>
      </div>

      {character.appearance ? (
        <Section title="外貌">
          <p className="pane-text">{character.appearance}</p>
        </Section>
      ) : null}
      {character.personality ? (
        <Section title="性格">
          <p className="pane-text">{character.personality}</p>
        </Section>
      ) : null}
      {character.speechStyle ? (
        <Section title="说话风格">
          <p className="pane-text">{character.speechStyle}</p>
        </Section>
      ) : null}
      {character.relation ? (
        <Section title="与你的关系">
          <p className="pane-text">{character.relation}</p>
        </Section>
      ) : null}
      {character.scenario ? (
        <Section title="当前场景">
          <p className="pane-text">{character.scenario}</p>
        </Section>
      ) : null}
      {character.currentGoal ? (
        <Section title="当前目标">
          <p className="pane-text">{character.currentGoal}</p>
        </Section>
      ) : null}
      {character.secret ? (
        <Section title="秘密">
          <p className="pane-text muted">{character.secret}</p>
        </Section>
      ) : null}
      {character.taboos ? (
        <Section title="禁忌">
          <p className="pane-text">{character.taboos}</p>
        </Section>
      ) : null}
      {character.examples ? (
        <Section title="示例对话">
          <pre className="pane-example">{character.examples}</pre>
        </Section>
      ) : null}
      {book ? (
        <button type="button" className="bound-book-card" onClick={() => setRightTab('world')}>
          <span className="bound-book-icon">
            <BookOpen size={15} />
          </span>
          <span>
            <strong>{book.name}</strong>
            <small>{book.entryCount} 个条目 · 点击查看绑定世界书</small>
          </span>
          <Sparkles size={13} className="bound-book-spark" />
        </button>
      ) : (
        <button type="button" className="bound-book-card is-empty" onClick={() => setRightTab('world')}>
          <span className="bound-book-icon">
            <BookOpen size={15} />
          </span>
          <span>
            <strong>未绑定世界书</strong>
            <small>绑定后只在关键词命中时注入条目</small>
          </span>
        </button>
      )}
      {character.creatorNotes ? (
        <Section title="作者备注">
          <p className="pane-text muted">{character.creatorNotes}</p>
        </Section>
      ) : null}
      {character.systemPrompt ? (
        <Section title="角色专属系统提示">
          <p className="pane-text mono">{truncate(character.systemPrompt, 220)}</p>
        </Section>
      ) : null}
      <div className="pane-footer-note">
        <KeyRound size={12} />
        <span>角色卡只保存在本机。API Key 使用系统加密存储，不会出现在日志或导出文件中。</span>
      </div>
    </div>
  );
}
