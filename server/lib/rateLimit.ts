import type { Request } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

/**
 * Quinn Q-20260610-007 hardening:
 *
 * The previous version of this module decoded the JWT payload without
 * verifying its signature, and used the decoded `sub` claim as the rate-limit
 * key. An attacker could craft a junk JWT with `sub = "<victim_user_id>"`,
 * fire it at /api/ai/chat, get a 401 from the auth middleware that runs AFTER
 * the limiter — but in the meantime they've polluted the victim's rate-limit
 * bucket. 30 requests/minute is enough to keep the victim locked out
 * indefinitely.
 *
 * Fix: never key off an unverified JWT. Instead, require that callers mount
 * `requireAuth` middleware BEFORE the limiter (so `req.authUserId` is
 * populated with the verified Clerk user id). If `authUserId` is not present
 * we fall back to the IP-based key, which matches express-rate-limit's
 * default and is acceptable for public/anonymous routes.
 *
 * Result: an attacker can no longer fingerprint a victim's bucket without
 * passing real Clerk auth. The fall-back IP key still protects against
 * unauthenticated floods.
 */

type CreateRateLimitOptions = {
  windowMs: number;
  max: number;
  name: string;
};

function getVerifiedUserId(req: Request): string | null {
  const userId = (req as Request & { authUserId?: string }).authUserId;
  return typeof userId === 'string' && userId.length > 0 ? userId : null;
}

export function createRateLimit({ windowMs, max, name }: CreateRateLimitOptions) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => {
      const userId = getVerifiedUserId(req);
      if (userId) return `${name}:user:${userId}`;
      return `${name}:ip:${ipKeyGenerator(req.ip ?? '')}`;
    },
    handler: (_req, res) => {
      res.status(429).json({ error: 'Too many requests, slow down.' });
    },
  });
}
