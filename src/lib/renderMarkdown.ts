import { marked } from 'marked';
import { sanitizeNoteHtml } from './sanitizeHtml';

/**
 * Render trusted-ish markdown (e.g. Fathom call summaries) to sanitized HTML.
 * `marked` parses GFM → HTML; then DOMPurify (via sanitizeNoteHtml) strips
 * anything outside the safe allowlist. Sync parse only (no async extensions),
 * so the return type is a plain string.
 */
export function renderMarkdownToSafeHtml(md: string): string {
  const rawHtml = marked.parse(md, { async: false, gfm: true, breaks: true }) as string;
  return sanitizeNoteHtml(rawHtml);
}
