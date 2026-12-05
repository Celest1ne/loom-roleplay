import { memo, type ReactNode } from 'react';

function inline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|~~[^~]+~~|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = pattern.exec(text))) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];
    const key = `${keyPrefix}-${index}`;
    if (token.startsWith('**')) nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    else if (token.startsWith('~~')) nodes.push(<del key={key}>{token.slice(2, -2)}</del>);
    else if (token.startsWith('`')) nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
    else nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    lastIndex = match.index + token.length;
    index += 1;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

function renderTextBlock(raw: string, blockKey: string): ReactNode[] {
  const lines = raw.split('\n');
  const nodes: ReactNode[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];
  let quote: string[] = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    const text = paragraph.join('\n');
    nodes.push(
      <p key={`${blockKey}-p-${nodes.length}`} className="md-p">
        {inline(text, `${blockKey}-pi-${nodes.length}`)}
      </p>,
    );
    paragraph = [];
  };
  const flushList = () => {
    if (!list.length) return;
    nodes.push(
      <ul key={`${blockKey}-ul-${nodes.length}`} className="md-list">
        {list.map((item, index) => (
          <li key={index}>{inline(item, `${blockKey}-li-${index}`)}</li>
        ))}
      </ul>,
    );
    list = [];
  };
  const flushQuote = () => {
    if (!quote.length) return;
    nodes.push(
      <blockquote key={`${blockKey}-q-${nodes.length}`} className="md-quote">
        {inline(quote.join(' '), `${blockKey}-qi-${nodes.length}`)}
      </blockquote>,
    );
    quote = [];
  };
  const flushAll = () => {
    flushParagraph();
    flushList();
    flushQuote();
  };

  lines.forEach((line, lineIndex) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushAll();
      return;
    }
    if (trimmed.startsWith('> ')) {
      flushParagraph();
      flushList();
      quote.push(trimmed.slice(2));
      return;
    }
    if (/^[-*]\s+/.test(trimmed)) {
      flushParagraph();
      flushQuote();
      list.push(trimmed.replace(/^[-*]\s+/, ''));
      return;
    }
    if (/^\d+[.)]\s+/.test(trimmed)) {
      flushParagraph();
      flushQuote();
      list.push(trimmed.replace(/^\d+[.)]\s+/, ''));
      return;
    }
    if (quote.length) flushQuote();
    if (list.length) flushList();
    paragraph.push(line);
    if (lineIndex === lines.length - 1) flushParagraph();
  });
  flushAll();
  return nodes;
}

export const Markdown = memo(function Markdown({ content }: { content: string }) {
  if (!content) return null;
  const segments = content.split(/```/);
  return (
    <div className="md">
      {segments.map((segment, index) => {
        if (index % 2 === 1) {
          const firstLineBreak = segment.indexOf('\n');
          const language = firstLineBreak >= 0 ? segment.slice(0, firstLineBreak).trim() : '';
          const code = firstLineBreak >= 0 ? segment.slice(firstLineBreak + 1) : segment;
          return (
            <pre className="md-code" key={`code-${index}`}>
              {language ? <span className="md-code-lang">{language}</span> : null}
              <code>{code.replace(/\n$/, '')}</code>
            </pre>
          );
        }
        return <div key={`text-${index}`}>{renderTextBlock(segment, `b${index}`)}</div>;
      })}
    </div>
  );
});
