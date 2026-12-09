# Site text and its translations

The interface's words live in catalogues, one per feature, so a language can replace them.
Moving an area's text there and translating it are separate jobs. Text moves in English first.
Each language catches up on its own, and nothing waits for a translation.

## The pieces

- **Catalogues:** `defineText(feature, title, messages)` in a `strings.ts` beside the feature's
  components (`components/pulls/strings.ts`). A component reads them through
  `useSiteText(CATALOGUE)`.
  - Messages use `{name}` placeholders and `{count, plural, one {…} other {…}}`.
  - Every catalogue is listed in `SITE_TEXT` (`lib/i18n/catalogues.ts`).
- **API routes never import the catalogues.** Next compiles API routes apart from pages, so an
  imported catalogue lands in the Worker bundle twice. A route reads the English with
  `readSiteText()` (`lib/i18n/shippedSiteText.ts`) instead.
  - The build writes that file as `public/_site-text/en.json` (`generate:public`).
  - In development, run `npx tsx scripts/build/build-site-text.ts` after changing a catalogue,
    so Admin and the language endpoints see the new English.
  - `scripts/tests/test-site-text.ts` fails if any route reaches `lib/i18n/catalogues.ts`.
- **AI translations:** `lib/i18n/starter/<lang>.json`, flat `feature:key` → text.
  - They are served as static files (`_starter-packs/`), never imported into a page.
  - Admin → Languages lays them under a language with "Fill from the AI translation".
  - A person's edits in Admin override them.
- **Missing translations:** a pack may lack messages. A reader of that language sees the English,
  and Admin counts the message as untranslated.
- **The inline audit:** `node scripts/audits/count-inline-text.mjs` counts the text still written
  inline in components and pages. Add `--list <folder>` to name each string, or `--write` to
  update the figure Admin shows.
  - It is a floor: a label built in plain code (a `lib/` helper returning English) is not seen.

## Moving an area onto the layer (English only)

1. Put every reader-facing string of the folder and its pages in the feature's catalogue,
   including `aria-label`, `title`, `alt`, `placeholder`, page titles and descriptions.
2. A `lib/` helper that returns English words returns a kind instead, and the page words it.
   - See `Said` (`lib/i18n/said.ts`) and `Notice` (`components/community/notice.ts`).
   - Server errors show as they came.
3. Keep these as English keys, worded only for display:
   - record keys (appearance names, obtain methods, voice languages);
   - test hooks and icon paths.

   Never derive an asset path from translated text.
4. Add the folder to `MOVED` (and pages to `MOVED_PAGES`) in `scripts/tests/test-site-text.ts`.
   Then run `node scripts/audits/count-inline-text.mjs --write`.
5. English output must not change. Write rarity as 6★ (`test-site-languages` checks the English too).

No translation is needed for the PR. The packs simply lack the new messages until someone
translates them.

## Translating (one language, or one feature of it, per person)

```bash
npm run i18n:text status
npm run i18n:text missing de dps,base /tmp/de-dps.json
npm run i18n:text check de /tmp/de-dps.json
npm run i18n:text apply de /tmp/de-dps.json
```

1. `status` shows each language's coverage and which features it lacks.
2. `missing` writes the English a language lacks. Replace each value with its translation.
3. `check` reports what is wrong.
4. `apply` writes a clean file into the pack, in the site's message order.

Work on different languages runs in parallel without conflicts. Two people on one language
should take different features and apply one after the other.

What `check` (and `test-site-languages`, for every pack) asks of a translation
(`scripts/i18n/draftChecks.ts`):

- **Placeholders:** the same ones, untranslated; plurals with the forms the language needs.
- **Numbers:** every number the English writes is kept. Codes such as E2, M3 and T1 may be
  spelled the language's way.
- **Rarity:** always `6★`, number first.
- **Thousands:** fr, ru, de, es, pt, it, id and vi group them with a no-break space, because a
  comma or dot reads as a decimal there.

Also by convention:
- Use the game client's word where the glossary has one (`npm run audit:game-terms`, not blocking).
- Match the pack's existing tone and terms.
- Keep a leading space on a fragment that is appended to other text.
- Never translate operator, outfit, banner, event or brand names. Official names come from
  `data/official-names.json` per language.
