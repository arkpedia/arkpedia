import { SITE_TEXT, siteMessages } from '@/lib/i18n/catalogues';
import inlineText from '@/lib/i18n/inline-text-count.json';
import { aiFillCount, applyEdits, effectiveMessages, languageRows, languageSummary, plannedEdits, plannedImport, validLanguage,
  type IncomingEdit, type LanguageDetail, type LanguagesAnswer, type SiteLanguage, type StoredTranslation, type TranslationEdit } from '@/lib/i18n/languageModel';
import { STARTER_LANGUAGES } from '@/lib/i18n/languages';
import { languageGlossary, type GameTerms } from '@/lib/i18n/gameTermCheck';

const ACTOR = 'sample-editor';
/** A few of the glossary's terms (data/game-terms.json, 2026-12-11), so the sample's editor shows
 *  a note where a translation names a game term with another word. */
const SAMPLE_GLOSSARY: GameTerms = { version: 1, terms: {
  'arts-damage': { en: 'Arts damage', kind: 'damage', source: 'curated', ja: '術ダメージ', ko: '마법 대미지', 'zh-CN': '法术伤害' },
  operator: { en: 'Operator', kind: 'game', source: 'curated', ja: 'オペレーター', ko: '오퍼레이터', 'zh-CN': '干员', also: { ja: ['味方'] } },
  outfit: { en: 'Outfit', kind: 'game', source: 'curated', ja: 'コーデ', ko: '컬렉션', 'zh-CN': '时装' },
} };
/** The shipped AI translations, fetched from the site's static files (public/_starter-packs,
 *  scripts/build/ship-tables.mjs) only when the sample's Languages view is opened: never
 *  imported, which would compile them into the server too. */
async function shipped(code: string): Promise<Record<string, string>> {
  const response = await fetch(`/_starter-packs/${code}.json`);
  if (!response.ok) throw new Error(`/_starter-packs/${code}.json: HTTP ${response.status}`);
  return await response.json() as Record<string, string>;
}

/**
 * Admin Preview's languages, kept in the tab and run on the same rules as the account
 * database's (lib/i18n/languageModel.ts): what is refused there is refused here.
 */
const bundled = async (code: string) => (STARTER_LANGUAGES.includes(code) ? shipped(code) : undefined);

/** `load` reads one AI translation. A browser spec passes its own, since it runs this store
 *  outside the bundler, where a JSON file is not imported this way. */
export function createSiteLanguagesDemo(load: (code: string) => Promise<Record<string, string> | undefined> = bundled): (url: URL, init?: RequestInit) => Promise<Response> {
  const messages = effectiveMessages(siteMessages(), null);
  const hashes = new Map(messages.map(message => [message.key, message.hash]));
  const areas = Object.entries(inlineText.byFolder as Record<string, number>).map(([area, count]) => ({ area, count })).sort((a, b) => b.count - a.count);
  const frame = { available: true, messages: messages.length, inline: inlineText.total, areas, features: SITE_TEXT.map(({ feature, title }) => ({ feature, title })) };
  let languages: SiteLanguage[] = [];
  const text = new Map<string, StoredTranslation[]>();
  const now = () => new Date().toISOString();

  // One fetch per language per tab: every detail asks what a fill would add.
  const packs = new Map<string, Promise<Record<string, string> | undefined>>();
  const starter = async (code: string): Promise<TranslationEdit[]> => {
    if (STARTER_LANGUAGES.includes(code) && !packs.has(code)) packs.set(code, load(code));
    const pack = await packs.get(code);
    if (!pack) return [];
    return Object.entries(pack).filter(([key]) => hashes.has(key)).map(([key, value]) => ({ key, value, reviewed: false, origin: 'ai' as const }));
  };
  const create = (code: string, name: string, nativeName: string, status: SiteLanguage['status']): SiteLanguage => {
    const language: SiteLanguage = { code, name, nativeName, status, position: languages.length + 1, revision: 1, textRevision: 0, editor: ACTOR, updatedAt: now() };
    languages = [...languages, language];
    text.set(code, []);
    return language;
  };
  const store = (code: string, edits: readonly TranslationEdit[]) => {
    if (!edits.length) return;
    text.set(code, applyEdits(text.get(code) ?? [], edits, hashes, ACTOR, now()));
    languages = languages.map(language => (language.code === code ? { ...language, textRevision: language.textRevision + 1 } : language));
  };
  const detail = async (code: string): Promise<LanguageDetail | null> => {
    const language = languages.find(row => row.code === code);
    const rows = text.get(code) ?? [];
    if (!language) return null;
    const pack = STARTER_LANGUAGES.includes(code) ? Object.fromEntries((await starter(code)).map(edit => [edit.key, edit.value!])) : null;
    const glossary = languageGlossary(SAMPLE_GLOSSARY, code);
    return { language: languageSummary(language, messages, rows), rows: languageRows(messages, rows), aiFill: aiFillCount(messages, rows, pack),
      glossary: Object.keys(glossary.terms).length ? glossary : null };
  };

  // Three languages at three stages: one mostly checked and in preview, one fresh from the
  // AI, and one with holes and two strings whose English has since changed.
  const seeded = (async () => {
    create('ja', 'Japanese', '日本語', 'preview');
    const japanese = await starter('ja');
    store('ja', japanese.map((edit, index) => ({ ...edit, reviewed: index < Math.round(japanese.length * 0.6) })));
    create('ko', 'Korean', '한국어', 'hidden');
    store('ko', await starter('ko'));
    create('fr', 'French', 'Français', 'hidden');
    const french = await starter('fr');
    // Every sixth string is missing, but never the two outdated ones: their place in the list moves as text is added.
    const changed = new Set(['chrome:home', 'chrome:account.mine']);
    store('fr', french.filter((edit, index) => index % 6 !== 5 || changed.has(edit.key)).map((edit, index) => ({ ...edit, reviewed: index % 4 === 0 })));
    text.set('fr', (text.get('fr') ?? []).map(row => (changed.has(row.key) ? { ...row, sourceHash: 'earlier' } : row)));
  })();

  const refuse = (error: string, status: number) => Response.json({ error }, { status });

  return async (url, init) => {
    await seeded;
    if (init?.method !== 'POST') {
      const code = url.searchParams.get('language');
      if (!code) return Response.json({ ...frame, languages: languages.map(language => languageSummary(language, messages, text.get(language.code) ?? [])) } satisfies LanguagesAnswer);
      const found = await detail(code);
      return Response.json(found ?? { error: 'That language is not in the list any more.' }, { status: found ? 200 : 404 });
    }
    const body = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>;
    if (body.action === 'add') {
      const wantsStarter = body.starter === true;
      if (!validLanguage(body)) return refuse('Check the language code and both names.', 400);
      if (languages.some(language => language.code === body.code)) return refuse('That language is already in the list.', 409);
      const created = create(body.code, body.name, body.nativeName, 'hidden');
      if (wantsStarter) store(created.code, await starter(created.code));
      return Response.json(await detail(created.code), { status: 201 });
    }
    if (body.action === 'update') {
      const next = body.language as SiteLanguage;
      const current = languages.find(language => language.code === next?.code);
      if (!current || current.revision !== next.revision) return refuse('Another editor changed this language. Reload before trying again.', 409);
      if (!validLanguage(next)) return refuse('Check the language\'s names and who can read it.', 400);
      languages = languages.map(language => (language === current ? { ...current, name: next.name, nativeName: next.nativeName, status: next.status, position: next.position, revision: current.revision + 1, updatedAt: now() } : language))
        .sort((a, b) => a.position - b.position);
      return Response.json(await detail(current.code));
    }
    if (body.action === 'remove') {
      languages = languages.filter(language => language.code !== body.code);
      text.delete(String(body.code));
      return Response.json({ removed: body.code });
    }
    if (body.action === 'fill') {
      const code = String(body.code);
      if (!languages.some(language => language.code === code)) return refuse('That language is not in the list any more.', 404);
      if (!STARTER_LANGUAGES.includes(code)) return refuse('No AI translation is shipped for this language.', 400);
      const entries = Object.fromEntries((await starter(code)).map(edit => [edit.key, edit.value!]));
      const planned = plannedImport(messages, text.get(code) ?? [], entries, 'ai');
      store(code, planned.edits);
      return Response.json({ ...(await detail(code)), stored: planned.edits.length, refused: planned.refused, kept: planned.kept });
    }
    if (body.action === 'save' || body.action === 'import') {
      const code = String(body.code);
      if (!languages.some(language => language.code === code)) return refuse('That language is not in the list any more.', 404);
      const stored = text.get(code) ?? [];
      if (body.action === 'save') {
        const planned = plannedEdits(messages, stored, body.edits as IncomingEdit[]);
        if (planned.refused.length) return Response.json({ error: 'Some translations do not fit their English.', refused: planned.refused }, { status: 400 });
        store(code, planned.edits);
        return Response.json({ ...(await detail(code)), stored: planned.edits.length, refused: [], kept: 0 });
      }
      const planned = plannedImport(messages, stored, body.entries as Record<string, unknown>, body.as === 'reviewed' ? 'reviewed' : 'ai');
      store(code, planned.edits);
      return Response.json({ ...(await detail(code)), stored: planned.edits.length, refused: planned.refused, kept: planned.kept });
    }
    return refuse('Unknown change.', 400);
  };
}
