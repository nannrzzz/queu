/**
 * Returns up to 2 letters for an avatar fallback.
 *
 * Handles:
 *   - Multi-word names: first letter of first two words
 *   - Single word: first 2 letters
 *   - Hyphenated names: treat as single word
 *   - Email-as-name (pending invites): first 2 letters of the local part
 *   - Empty/falsy: '?'
 */
export function getInitials(name: string | null | undefined): string {
  if (!name) return '?';
  const trimmed = name.trim();
  if (!trimmed) return '?';

  // If the name looks like an email, use the local part
  const source = trimmed.includes('@') ? trimmed.split('@')[0] : trimmed;

  // Strip hyphens — treat compound words as single words
  const cleaned = source.replace(/[-_.]/g, ' ').replace(/\s+/g, ' ').trim();
  const words = cleaned.split(' ');

  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}
