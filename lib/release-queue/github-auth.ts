import { createPrivateKey } from 'node:crypto';
import { importPKCS8, SignJWT } from 'jose';

export class GitHubError extends Error {
  constructor(readonly status: number, message = 'GitHub returned HTTP ' + status + '.') { super(message); }
}

export async function checksAppToken(configuration: string, repositoryId: number, request: typeof fetch) {
  let credentials;
  try {
    const { appId, installationId, privateKey } = JSON.parse(configuration) as {
      appId?: number; installationId?: number; privateKey?: string;
    };
    if (typeof appId !== 'number' || !Number.isSafeInteger(appId) || appId < 1 ||
        typeof installationId !== 'number' || !Number.isSafeInteger(installationId) || installationId < 1 ||
        typeof privateKey !== 'string') throw Error();
    const key = createPrivateKey(privateKey);
    if (key.asymmetricKeyType !== 'rsa') throw Error();
    const signer = await importPKCS8(key.export({ type: 'pkcs8', format: 'pem' }).toString(), 'RS256');
    const now = Math.floor(Date.now() / 1000);
    const jwt = await new SignJWT({}).setProtectedHeader({ alg: 'RS256' }).setIssuer(String(appId))
      .setIssuedAt(now - 60).setExpirationTime(now + 540).sign(signer);
    credentials = { installationId, jwt };
  } catch {
    throw Error('GitHub did not confirm a valid release Checks App configuration.');
  }

  const response = await request('https://api.github.com/app/installations/' + credentials.installationId + '/access_tokens', {
    method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(12_000),
    headers: {
      authorization: 'Bearer ' + credentials.jwt, accept: 'application/vnd.github+json', 'content-type': 'application/json',
      'x-github-api-version': '2022-11-28', 'user-agent': 'arkpedia-release-queue',
    },
    body: JSON.stringify({ repository_ids: [repositoryId], permissions: { checks: 'read' } }),
  });
  if (!response.ok) throw new GitHubError(response.status);
  const installed = await response.json() as { token?: string; expires_at?: string; permissions?: { checks?: string } } | null;
  if (typeof installed?.token !== 'string' || !installed.token || installed.permissions?.checks !== 'read' ||
      !(Date.parse(installed.expires_at ?? '') > Date.now())) {
    throw Error('GitHub did not confirm a read-only release Checks credential.');
  }
  return installed.token;
}
