import type { NextApiRequest } from 'next';
import type { dashboardEnv } from '@/lib/dashboard/access';
import { validTranslationRef, type TranslationRef } from '../review/model';

export function onlyFields(input: unknown, allowed: string[]) {
  return !!input && typeof input === 'object' && !Array.isArray(input) &&
    Object.keys(input).every(field => allowed.includes(field));
}

export function reportRef(input: unknown): input is TranslationRef {
  return validTranslationRef(input) && onlyFields(input, ['language', 'document', 'key', 'version']);
}

/** Suggestions are private plain text, never HTML or an editor command. Skip
 * obviously pasted contact details, credentials and external addresses. */
export function plainSuggestion(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 1000) return false;
  return !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value)
    && !/<[!/?a-z][^<>]*>|(?:https?:\/\/|www\.|(?:data|javascript|mailto):)|\S+@\S+\.\S+/i.test(value)
    && !/(?:^|\s)(?:@[\w.-]{3,}|\/\/|\/(?:account|profile|dashboard)\b|\/\S*[?#]\S+)/i.test(value)
    && !/\b(?:bearer\s+[a-z\d._-]{12,}|(?:password|token|session|cookie|authorization|cf-access-jwt-assertion|user_?id|uid)\s*[:=]|\d{9,}\b)/i.test(value)
    && !/(?:\d{1,3}\.){3}\d{1,3}\b|\b(?:[\da-f]{1,4}:){3,}|(?:^|[\s:])(?:[\da-f]{1,4}:)*[\da-f]{1,4}::/i.test(value);
}

type Limiter = { limit(input: { key: string }): Promise<{ success: boolean }> };
export type ReportEnv = ReturnType<typeof dashboardEnv> & {
  ACCOUNT_TRAFFIC_LIMIT?: Limiter;
  ACCOUNT_IP_LIMIT?: Limiter;
  BETTER_AUTH_SECRET?: string;
};

export function sameReaderOrigin(req: NextApiRequest, env: ReportEnv) {
  if (!env.ARKPEDIA_AUTH_URL || req.headers.origin !== env.ARKPEDIA_AUTH_URL) return false;
  const url = new URL(env.ARKPEDIA_AUTH_URL);
  return url.host === req.headers.host && url.origin === req.headers.origin &&
    (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)));
}

/** Use only the trusted edge address, never forwarding headers, an account
 * or a browser identifier. A shared connection may count as one reader. */
export async function admitReport(req: NextApiRequest, env: ReportEnv, ref: TranslationRef, now = Date.now()) {
  const db = env.ARKPEDIA_ACCOUNTS_DB, secret = env.BETTER_AUTH_SECRET;
  const address = req.headers['cf-connecting-ip'];
  if (!db || !secret || secret.length < 32 || !env.ACCOUNT_TRAFFIC_LIMIT || !env.ACCOUNT_IP_LIMIT ||
      typeof address !== 'string' || !/^[a-f\d:.]{3,45}$/i.test(address) || address === '2a06:98c0:3600::103') {
    return 'unavailable';
  }
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', bytes.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = async (...parts: (string | number)[]) => {
    const data = bytes.encode(JSON.stringify(['translation-report-v1', address, ...parts]));
    const signature = await crypto.subtle.sign('HMAC', key, data);
    return Array.from(new Uint8Array(signature), x => x.toString(16).padStart(2, '0')).join('');
  };

  // Edge limits shield storage. The smaller, shared D1 allowance also bounds
  // invalid references before loading a catalogue, even across edge locations.
  const minute = Math.floor(now / 60_000);
  const bucket = await digest('limit', minute);
  if (!(await env.ACCOUNT_TRAFFIC_LIMIT.limit({ key: 'translation-reports' })).success ||
      !(await env.ACCOUNT_IP_LIMIT.limit({ key: 'translation-reports:' + bucket })).success) return 'limited';
  const [, admitted] = await db.batch([
    db.prepare('DELETE FROM translation_report_limits WHERE bucket IN (SELECT bucket FROM translation_report_limits WHERE expires_at <= ? LIMIT 16)').bind(now),
    db.prepare(`INSERT INTO translation_report_limits (bucket, expires_at, attempts) VALUES (?, ?, 1)
      ON CONFLICT(bucket) DO UPDATE SET attempts = attempts + 1 WHERE attempts < 12 RETURNING attempts`)
      .bind(bucket, (minute + 1) * 60_000),
  ]);
  if (!admitted.results.length) return 'limited';
  return { receipt: await digest('receipt', ref.language, ref.document, ref.key, ref.version) };
}
