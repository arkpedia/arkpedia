import assert from 'node:assert/strict';
import test from 'node:test';
import { dashboardActor, dashboardMember, translationRequest } from '../../lib/dashboard/access';
import { getServerSideProps as campaignsPage } from '../../pages/dashboard/campaigns';
import { getServerSideProps as translationsPage } from '../../pages/dashboard/translations';
import languageAdmin from '../../pages/api/dashboard/languages';
import releases from '../../pages/api/dashboard/releases';
import review from '../../pages/api/dashboard/release-review';
import { invoke, translationContext } from './helpers/translationContext';

test('translation grants are audience and language specific, revocable and isolated from every Admin surface', async () => {
  const { env, sqlite, team, admin, headers, close } = await translationContext();
  try {
    const signed = await headers();
    const translator = 'translator@example.org';
    const member = (h: Record<string, string>) => dashboardMember(env, h);
    const role = (h: Record<string, string>) => dashboardActor(env, h);
    const visit = async (page: typeof campaignsPage | typeof translationsPage, h: Record<string, string>, resolvedUrl = '/dashboard/campaigns') => {
      const headers = new Map<string, string>();
      const result = await page({
        req: { headers: h }, res: { setHeader: (name: string, value: string) => headers.set(name, value) }, query: {}, resolvedUrl,
      } as never);
      assert.equal(headers.get('Cache-Control'), 'private, no-store');
      assert.equal(headers.get('X-Robots-Tag'), 'noindex, nofollow');
      return result;
    };
    assert.equal(await member(signed), null, 'a valid JWT from another app grants no access');
    for (const page of [campaignsPage, translationsPage]) assert.deepEqual(await visit(page, signed), { notFound: true });
    assert.equal(await role(await headers(admin, 'admin@example.org')), 'admin@example.org');
    const grant = sqlite.prepare('INSERT INTO translation_access VALUES (?,?,?,?)');
    grant.run(team, translator, 'translator', '["de","zh-TW"]');
    grant.run(team, 'owner@example.org', 'admin', '[]');
    assert.deepEqual(await member(signed), { actor: translator, languages: ['de', 'zh-TW'] });
    assert.equal(await role(await headers(team, 'owner@example.org')), 'owner@example.org');
    assert.equal(await role(signed), null);
    assert.deepEqual(await visit(campaignsPage, signed), { redirect: { destination: '/dashboard/translations', permanent: false } });
    assert.deepEqual(await visit(campaignsPage, signed, '/dashboard/campaigns?lang=de&document=glossary'), {
      redirect: { destination: '/dashboard/translations?lang=de&document=glossary', permanent: false },
    });
    assert.deepEqual(await visit(translationsPage, signed), { props: {} });
    assert.deepEqual(await visit(translationsPage, await headers(admin)), { props: {} });
    assert.deepEqual(await visit(translationsPage, { ...signed, host: 'www.test' }), { notFound: true });
    assert.equal(await member(await headers('b'.repeat(64))), null);
    assert.equal(await member(await headers([team, admin])), null);
    assert.equal(await member(await headers(team, 'unknown@example.org')), null);
    assert.equal(await member(await headers(team, translator, '-10s')), null);
    assert.equal(await member({ ...signed, host: 'www.test' }), null);
    assert.equal(await member({ ...signed, 'cf-access-jwt-assertion': 'not a jwt' }), null);
    assert.equal(await member({ host: 'admin.test' }), null);
    for (const handler of [languageAdmin, releases, review]) {
      assert.equal((await invoke(handler, signed, {})).status, 403);
      assert.equal((await invoke(handler, signed, {}, { action: 'publish' })).status, 403);
    }
    for (const language of ['de', 'zh-TW', 'zh-CN', '', 'en', 'fr', ['de']]) {
      const response = await invoke((req, res) => translationRequest(req, res, language), signed, {});
      assert.equal(response.status, language === 'de' || language === 'zh-TW' ? 200 : 403);
      assert.equal(response.headers['Cache-Control'], 'private, no-store');
    }
    sqlite.prepare('UPDATE translation_access SET languages = ? WHERE role = ?').run('["en"]', 'translator');
    assert.equal(await member(signed), null, 'an invalid scope grants no privileges');
    sqlite.exec('DELETE FROM translation_access');
    assert.equal(await member(signed), null);
    sqlite.exec('DROP TABLE translation_access');
    assert.equal(await member(signed), null);
    assert.equal(await role(await headers(admin)), translator, 'existing private application still works before migration');
  } finally { close(); }
});
