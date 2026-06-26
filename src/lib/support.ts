export const SUPPORT_EMAIL = 'support@queu.app';

/** Build a mailto: URL with optional prefilled subject/body (URL-encoded). */
export function supportMailto(opts?: { subject?: string; body?: string }): string {
  const params = new URLSearchParams();
  if (opts?.subject) params.set('subject', opts.subject);
  if (opts?.body) params.set('body', opts.body);
  const qs = params.toString();
  return `mailto:${SUPPORT_EMAIL}${qs ? `?${qs}` : ''}`;
}
