export function redactEmail(value: unknown): string {
  if (typeof value !== 'string') return '[redacted]';
  const email = value.trim();
  const at = email.indexOf('@');
  if (at <= 0 || at === email.length - 1) return '[redacted]'; // no local or no domain
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const dot = domain.lastIndexOf('.');
  if (dot <= 0 || dot === domain.length - 1) return '[redacted]'; // no TLD
  const domainName = domain.slice(0, dot);
  const tld = domain.slice(dot + 1);
  return `${local[0]}***@${domainName[0]}***.${tld}`;
}
