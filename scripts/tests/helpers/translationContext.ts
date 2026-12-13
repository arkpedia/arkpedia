import fs from 'node:fs';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import type { D1Database } from '@cloudflare/workers-types';
// @ts-expect-error Provided by the Node test runtime.
import { DatabaseSync } from 'node:sqlite';

/** SQLite executes the actual D1 migrations and the statements run by the handlers. */
export function translationDatabase() {
  const sqlite = new DatabaseSync(':memory:');
  for (const migration of ['0037_navigation_settings', '0043_site_languages', '0044_content_translations', '0049_translation_access']) {
    sqlite.exec(fs.readFileSync('migrations/accounts/' + migration + '.sql', 'utf8'));
  }
  const statement = (sql: string, values: unknown[] = []) => ({
    bind: (...bound: unknown[]) => statement(sql, bound),
    first: async () => sqlite.prepare(sql).get(...values) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
    run: () => ({ results: sqlite.prepare(sql).all(...values) }),
  });
  const db = {
    prepare: (sql: string) => statement(sql),
    batch: async (statements: ReturnType<typeof statement>[]) => {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map(each => each.run());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
  };
  return { db: db as unknown as D1Database, sqlite };
}

/** A test-only Access application. Nothing is signed with deployment credentials. */
export async function translationContext() {
  const { db, sqlite } = translationDatabase();
  const origin = 'https://admin.test';
  const issuer = 'https://translation-test.cloudflareaccess.com';
  const admin = 'admin-only';
  const team = 'a'.repeat(64);
  const scope = globalThis as unknown as Record<symbol, unknown>;
  const context = Symbol.for('__cloudflare-context__');
  const before = { fetch, context: scope[context] };
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(publicKey), kid: 'test', alg: 'RS256', use: 'sig' };
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0]) => {
    if (String(input instanceof Request ? input.url : input) !== issuer + '/cdn-cgi/access/certs') throw Error('Unexpected fetch');
    return Response.json({ keys: [jwk] });
  }) as typeof fetch;
  const env = {
    ARKPEDIA_DASHBOARD_ORIGIN: origin, ARKPEDIA_DASHBOARD_ACCESS_ISSUER: issuer,
    ARKPEDIA_DASHBOARD_ACCESS_AUD: admin, ARKPEDIA_ACCOUNTS_DB: db,
  };
  scope[context] = { env, ctx: {}, cf: {} };
  const headers = async (aud: string | string[] = team, email = 'translator@example.org', expiry = '5m') => {
    const token = await new SignJWT({ email }).setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setIssuer(issuer).setAudience(aud).setSubject('user').setIssuedAt().setExpirationTime(expiry).sign(privateKey);
    return { host: 'admin.test', 'cf-access-jwt-assertion': token, origin, 'content-type': 'application/json' };
  };
  const close = () => { globalThis.fetch = before.fetch; scope[context] = before.context; sqlite.close(); };
  return { db, sqlite, env, admin, team, headers, close };
}

export async function invoke(handler: (req: never, res: never) => unknown, headers: Record<string, string>, query: Record<string, string>, body?: unknown) {
  const response = { status: 200, data: undefined as unknown, headers: {} as Record<string, string> };
  const res = {
    setHeader(name: string, value: string) { response.headers[name] = value; return res; },
    status(n: number) { response.status = n; return res; },
    json(data: unknown) { response.data = data; return res; },
    end() { return res; },
  };
  await handler({ method: body === undefined ? 'GET' : 'POST', headers, query, body } as never, res as never);
  return response;
}
