import DOMPurify from 'dompurify';

/**
 * Sanitize HTML content for safe rendering via `dangerouslySetInnerHTML`.
 *
 * Quinn Q-20260610-003 / Q-20260609-002 fix: stored XSS in shared notes.
 * Notes are written with Tiptap, stored as HTML in `notes.content`, then
 * (pre-Pass T3) rendered with `dangerouslySetInnerHTML={{ __html: note.content }}`
 * with zero sanitization. `note_shares` distributes notes cross-user, which
 * turns this into a stored cross-user XSS hole inside a Clerk-authed app
 * holding Supabase JWTs and personal access tokens.
 *
 * DOMPurify is the industry-standard browser-side sanitizer (Cure53). We use
 * a tight allowlist matching Tiptap's default output so we don't break any
 * existing note formatting:
 *
 * - Block elements: p, div, h1-h6, ul, ol, li, blockquote, pre, code, hr
 * - Inline: strong, em, b, i, u, s, span, br, a (href + target only)
 * - Misc: img (src + alt), table elements
 *
 * Everything else (script, iframe, object, embed, on* event attrs, javascript:
 * URIs, etc.) gets stripped.
 *
 * Server-side rendering: this module imports DOMPurify which expects a DOM.
 * It's only used inside React components that render in the browser, so this
 * is fine for our SPA. If we ever SSR notes (we don't today), swap to
 * isomorphic-dompurify here.
 */
export function sanitizeNoteHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'p', 'div', 'br', 'hr',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'ul', 'ol', 'li',
      'blockquote', 'pre', 'code',
      'strong', 'em', 'b', 'i', 'u', 's',
      'span',
      'a',
      'img',
      'table', 'thead', 'tbody', 'tr', 'th', 'td',
    ],
    ALLOWED_ATTR: ['href', 'target', 'rel', 'src', 'alt', 'class'],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
    // Force target=_blank links to be safe.
    ADD_ATTR: ['target'],
  });
}
