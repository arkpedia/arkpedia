import type { D1Database } from '@cloudflare/workers-types';
import type { NextApiResponse } from 'next';

export interface AccountLimiter {
  limit: (options: { key: string }) => Promise<{ success: boolean }>;
}

export const ACCOUNT_LIMITS = { read: 120, write: 60, profile: 30, remove: 10 } as const;
/** One counter per user and operation. High-frequency read/write checks use the
 * Cloudflare Rate Limiting binding when available (zero D1 writes); profile and
 * destructive removal limits (and Node tests without a binding) use atomic D1. */
export async function allowAccountRequest(
  db: D1Database,
  userId: string,
  operation: keyof typeof ACCOUNT_LIMITS,
  now = Date.now(),
  limiter?: AccountLimiter,
) {
  const retryAfter = 60 - Math.floor(now / 1000) % 60;
  if (limiter && (operation === 'read' || operation === 'write')) {
    const { success } = await limiter.limit({ key: `acct:${operation}:${userId}` });
    return { allowed: success, retryAfter };
  }
  const window = Math.floor(now / 60_000);
  const row = await db.prepare(`INSERT INTO account_request_limit (userId, operation, window, count) VALUES (?, ?, ?, 1)
    ON CONFLICT(userId, operation) DO UPDATE SET
      count = CASE WHEN window = excluded.window THEN count + 1 ELSE 1 END, window = excluded.window
    WHERE window != excluded.window OR count < ? RETURNING count`)
    .bind(userId, operation, window, ACCOUNT_LIMITS[operation]).first();
  return { allowed: !!row, retryAfter };
}
export function accountLimited(res: NextApiResponse, retryAfter: number) {
  res.setHeader('Retry-After', String(retryAfter));
  return res.status(429).json({ error: 'Too many account requests. Please wait a minute and try again. Your saves are unchanged.' });
}
export function archiveQuotaError(error: unknown): boolean {
  return String(error).includes('ARKPEDIA_ARCHIVE_QUOTA');
}
