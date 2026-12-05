import DOMPurify, { type Config } from 'dompurify';
import { memo, useDeferredValue, useMemo, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import remarkGfm from 'remark-gfm';
import { api } from '@/lib/bridge';
import { Markdown } from './Markdown';

/**
 * Character cards ship HTML fragments (`<details>`, `<font color>`, `<center>`,
 * inline `style`). The streaming parser cannot render them, and switching the
 * whole timeline to the heavy pipeline would drop frames during generation.
 *
 * So the message body has two implementations, chosen per render:
 *   streaming  → the 121-line parser (cheap, every frame)
 *   settled    → react-markdown + rehype-raw + DOMPurify (full fidelity)
 */
const MAX_CHUNK_CHARS = 20_000;

const PURIFY_CONFIG = {
  ALLOWED_TAGS: [
    'details',
    'summary',
    'mark',
    'u',
    's',
    'font',
    'center',
    'ruby',
    'rt',
    'br',
    'hr',
    'p',
    'div',
    'span',
    'strong',
    'em',
    'b',
    'i',
    'del',
    'code',
    'pre',
    'blockquote',
    'ul',
    'ol',
    'li',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
    'a',
    'img',
    'small',
    'sub',
    'sup',
  ],
  ALLOWED_ATTR: [
    'style',
    'align',
    'color',
    'open',
    'href',
    'title',
    'src',
    'alt',
    'colspan',
    'rowspan',
    'class',
  ],
  FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'style', 'link', 'meta', 'base'],
  // `on*` handlers, javascript: URLs and data:text/html are stripped by
  // DOMPurify's defaults; CSP blocks inline script a second time.
  ALLOW_DATA_ATTR: false,
} as const;

const REMOTE_IMAGE = /^(https?:)?\/\//i;

function openExternal(href: string | undefined) {
  if (!href) return;
  if (/^https?:\/\//i.test(href)) void api.app.openExternal(href).catch(() => undefined);
}

const COMPONENTS: Components = {
  a({ href, children, ...rest }) {
    return (
      <a
        {...rest}
        href={href}
        className="rich-link"
        onClick={(event) => {
          event.preventDefault();
          openExternal(href);
        }}
      >
        {children}
      </a>
    );
  },
  img({ src, alt }) {
    const source = typeof src === 'string' ? src : '';
    // CSP `img-src 'self' data: blob: loom-asset:` blocks remote images anyway;
    // showing a broken icon with a silent console error is worse than an
    // explicit placeholder the user can understand.
    if (REMOTE_IMAGE.test(source)) {
      return (
        <span className="md-blocked-img" title={source}>
          外部图片已阻止
        </span>
      );
    }
    return <img src={source} alt={alt ?? ''} loading="lazy" />;
  },
};

/**
 * Splits on blank lines outside fenced code so a 100KB card is parsed as a few
 * independent documents instead of one giant tree.
 */
function splitBlocks(text: string): string[] {
  if (text.length <= MAX_CHUNK_CHARS) return [text];
  const blocks: string[] = [];
  let current: string[] = [];
  let length = 0;
  let fenced = false;
  for (const line of text.split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    current.push(line);
    length += line.length + 1;
    if (!fenced && length >= MAX_CHUNK_CHARS && !line.trim()) {
      blocks.push(current.join('\n'));
      current = [];
      length = 0;
    }
  }
  if (current.length) blocks.push(current.join('\n'));
  return blocks;
}

function sanitize(text: string): string {
  try {
    return String(DOMPurify.sanitize(text, PURIFY_CONFIG as unknown as Config));
  } catch {
    return text;
  }
}

function RichMarkdown({ content }: { content: string }): ReactNode {
  const chunks = useMemo(() => splitBlocks(content).map((chunk) => sanitize(chunk)), [content]);
  return (
    <>
      {chunks.map((chunk, index) => (
        <ReactMarkdown
          key={index}
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[rehypeRaw]}
          components={COMPONENTS}
        >
          {chunk}
        </ReactMarkdown>
      ))}
    </>
  );
}

export const RichContent = memo(function RichContent({
  text,
  streaming,
}: {
  text: string;
  streaming: boolean;
}) {
  // Deferred value keeps a finished-but-long message from blocking the paint of
  // the next keystroke in the composer.
  const deferred = useDeferredValue(text);
  if (!text) return null;
  if (streaming) return <Markdown content={text} />;
  return (
    <div className="rich-md">
      <RichMarkdown content={deferred} />
    </div>
  );
});
