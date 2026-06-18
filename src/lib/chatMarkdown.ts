import DOMPurify from 'dompurify';

/**
 * Lightweight, dependency-free Markdown → safe HTML for AI chat bubbles.
 *
 * The AI Assistant (gpt-4o-mini) leaks Markdown (**bold**, lists, `code`, ###)
 * even when told not to — models drift to it for structure, especially while
 * listing tasks mid tool-call. Rather than fight the model, we render the
 * Markdown properly so it reads cleanly, then sanitize with DOMPurify (already
 * a dependency, used by sanitizeNoteHtml) so nothing unsafe reaches the DOM.
 *
 * Supported (intentionally small): headings (#-######), bold, italic, inline
 * code, fenced/indented code blocks, unordered + ordered lists, blockquotes,
 * links, and paragraph/line breaks. Anything else falls through as text.
 */

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderInline(text: string): string {
  let t = escapeHtml(text);
  // inline code first so its contents aren't further formatted
  t = t.replace(/`([^`]+)`/g, (_m, code) => `<code>${code}</code>`);
  // bold (** or __) then italic (* or _)
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  t = t.replace(/(^|[^_])_([^_\n]+)_/g, '$1<em>$2</em>');
  // links [text](url)
  t = t.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
  );
  return t;
}

function mdToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let i = 0;

  type ListMode = 'ul' | 'ol' | null;
  let listMode: ListMode = null;
  const closeList = () => {
    if (listMode) {
      out.push(`</${listMode}>`);
      listMode = null;
    }
  };

  while (i < lines.length) {
    const line = lines[i];

    // fenced code block
    if (/^```/.test(line.trim())) {
      closeList();
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        code.push(escapeHtml(lines[i]));
        i += 1;
      }
      i += 1; // skip closing fence
      out.push(`<pre><code>${code.join('\n')}</code></pre>`);
      continue;
    }

    // blank line
    if (!line.trim()) {
      closeList();
      i += 1;
      continue;
    }

    // heading
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      closeList();
      const level = Math.min(heading[1].length, 6);
      out.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      i += 1;
      continue;
    }

    // blockquote
    if (/^>\s?/.test(line)) {
      closeList();
      out.push(`<blockquote>${renderInline(line.replace(/^>\s?/, ''))}</blockquote>`);
      i += 1;
      continue;
    }

    // unordered list
    const ul = /^\s*[-*+]\s+(.*)$/.exec(line);
    if (ul) {
      if (listMode !== 'ul') {
        closeList();
        out.push('<ul>');
        listMode = 'ul';
      }
      out.push(`<li>${renderInline(ul[1])}</li>`);
      i += 1;
      continue;
    }

    // ordered list
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (ol) {
      if (listMode !== 'ol') {
        closeList();
        out.push('<ol>');
        listMode = 'ol';
      }
      out.push(`<li>${renderInline(ol[1])}</li>`);
      i += 1;
      continue;
    }

    // paragraph (collect consecutive non-blank, non-special lines)
    closeList();
    const para: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^```/.test(lines[i].trim()) &&
      !/^(#{1,6})\s+/.test(lines[i]) &&
      !/^>\s?/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i])
    ) {
      para.push(lines[i]);
      i += 1;
    }
    out.push(`<p>${para.map(renderInline).join('<br />')}</p>`);
  }

  closeList();
  return out.join('');
}

/**
 * Convert AI chat Markdown to sanitized HTML ready for dangerouslySetInnerHTML.
 */
export function renderChatMarkdown(md: string): string {
  if (!md) return '';
  const html = mdToHtml(md);
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'p', 'br', 'strong', 'em', 'code', 'pre',
      'ul', 'ol', 'li', 'blockquote',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'a',
    ],
    ALLOWED_ATTR: ['href', 'target', 'rel'],
  });
}
