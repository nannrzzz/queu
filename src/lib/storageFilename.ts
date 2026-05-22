/**
 * Sanitize a filename so Supabase Storage will accept it as an object key.
 *
 * Storage rejects:
 * - Most Unicode whitespace (incl. U+202F narrow no-break space that macOS
 *   injects into screenshot filenames like "Screenshot 2026-05-19 at 12.51.09 PM.png").
 * - Various control + reserved chars (`<>:"/\\|?*` and friends).
 * - Empty names.
 *
 * Strategy: replace runs of whitespace with `-`, strip control/reserved chars,
 * collapse any resulting double-`-`, keep ASCII letters/digits/`-`/`_`/`.` plus
 * preserve the file extension. Fall back to `file.<ext>` if everything gets
 * stripped.
 */
export function sanitizeStorageFilename(raw: string): string {
  if (!raw) return 'file';

  const dot = raw.lastIndexOf('.');
  const base = dot > 0 ? raw.slice(0, dot) : raw;
  const ext = dot > 0 ? raw.slice(dot) : '';

  // Normalize Unicode and strip diacritics
  const normalized = base.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

  // Replace any whitespace (incl. exotic Unicode) with a dash
  const dashed = normalized.replace(/\s+/g, '-');

  // Strip everything that isn't ASCII letter/digit/_/-/.
  const safeBase = dashed.replace(/[^A-Za-z0-9._-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');

  const safeExt = ext.replace(/[^A-Za-z0-9.]/g, '');

  if (!safeBase) return `file${safeExt || ''}`;
  return `${safeBase}${safeExt}`;
}
