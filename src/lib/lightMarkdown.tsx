import type { ReactNode } from 'react';

/**
 * Lightweight markdown renderer for note content.
 * Supports: **bold**, *italic*, ## headings, - bullets, 1. numbered, > blockquote.
 * Everything else (links, images, code blocks, tables) passes through as plain text.
 *
 * Designed for short-to-medium notes; not a general-purpose markdown renderer.
 */
export function renderLightMarkdown(source: string): ReactNode {
  if (!source) return null;
  const lines = source.split('\n');
  const out: ReactNode[] = [];
  let listKind: 'ul' | 'ol' | null = null;
  let listItems: ReactNode[] = [];

  const flushList = (key: number) => {
    if (!listKind || listItems.length === 0) return;
    out.push(
      listKind === 'ul'
        ? <ul key={`ul-${key}`} className="space-y-1 ml-4">{listItems}</ul>
        : <ol key={`ol-${key}`} className="space-y-1 ml-4 list-decimal">{listItems}</ol>
    );
    listKind = null;
    listItems = [];
  };

  lines.forEach((line, i) => {
    const h2 = line.match(/^##\s+(.+)$/);
    if (h2) {
      flushList(i);
      out.push(<h2 key={i} className="font-semibold text-foreground/90 mt-3 mb-1">{renderInline(h2[1])}</h2>);
      return;
    }

    const h1 = line.match(/^#\s+(.+)$/);
    if (h1) {
      flushList(i);
      out.push(<h1 key={i} className="font-bold text-foreground mt-3 mb-1.5 text-base">{renderInline(h1[1])}</h1>);
      return;
    }

    const bullet = line.match(/^[-*]\s+(.+)$/);
    if (bullet) {
      if (listKind && listKind !== 'ul') flushList(i);
      listKind = 'ul';
      listItems.push(<li key={i} className="ml-4 list-disc">{renderInline(bullet[1])}</li>);
      return;
    }

    const numbered = line.match(/^\d+\.\s+(.+)$/);
    if (numbered) {
      if (listKind && listKind !== 'ol') flushList(i);
      listKind = 'ol';
      listItems.push(<li key={i} className="ml-4">{renderInline(numbered[1])}</li>);
      return;
    }

    flushList(i);

    if (line.startsWith('> ')) {
      out.push(<blockquote key={i} className="border-l-2 border-border pl-2 italic text-muted-foreground">{renderInline(line.slice(2))}</blockquote>);
      return;
    }

    if (line.trim() === '') {
      out.push(<br key={i} />);
      return;
    }

    out.push(<p key={i} className="leading-relaxed">{renderInline(line)}</p>);
  });

  flushList(lines.length);
  return out;
}

function renderInline(text: string): ReactNode {
  const parts: ReactNode[] = [];
  let remaining = text;
  let key = 0;

  while (remaining.length > 0) {
    const boldMatch = remaining.match(/\*\*(.+?)\*\*/);
    const italMatch = remaining.match(/\*(.+?)\*/);
    const match = (boldMatch && italMatch)
      ? (boldMatch.index! <= italMatch.index! ? boldMatch : italMatch)
      : (boldMatch ?? italMatch);

    if (!match || match.index === undefined) {
      parts.push(remaining);
      break;
    }

    if (match.index > 0) parts.push(remaining.slice(0, match.index));
    parts.push(match === boldMatch ? <strong key={key++}>{match[1]}</strong> : <em key={key++}>{match[1]}</em>);
    remaining = remaining.slice(match.index + match[0].length);
  }

  return parts;
}
