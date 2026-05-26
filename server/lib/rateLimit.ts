import type { Request } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

type CreateRateLimitOptions = {
  windowMs: number;
  max: number;
  name: string;
};

function decodeBase64Url(value: string): string {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  return Buffer.from(padded, 'base64').toString('utf8');
}

function getJwtSub(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return null;

  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const segments = token.split('.');
  if (segments.length < 2) return null;

  try {
    const payload = JSON.parse(decodeBase64Url(segments[1])) as { sub?: unknown };
    return typeof payload.sub === 'string' && payload.sub.length > 0 ? payload.sub : null;
  } catch {
    return null;
  }
}

export function createRateLimit({ windowMs, max, name }: CreateRateLimitOptions) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => {
      const sub = getJwtSub(req);
      if (sub) return `${name}:${sub}`;
      return `${name}:ip:${ipKeyGenerator(req.ip ?? '')}`;
    },
    handler: (_req, res) => {
      res.status(429).json({ error: 'Too many requests, slow down.' });
    },
  });
}
