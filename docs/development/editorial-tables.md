# Editorial tables

Reviewed content lives in arkpedia-data's `source/data/`, edited on `editorial`. The app keeps the interpretation, types and UI. Publish the records before deploying code that imports a new record; the next content release then carries changed values without an application deployment.

| Record | Consumers |
| --- | --- |
| `event-announcements.json`, `event-pack-art.json` | Event reward and pack previews; selector catalogue |
| `selector-ratings.json`, `selector-tickets.json` | Current selector catalogue |
| `community-web-events.json`, `community-offline-events.json` | Community and home event listings |
| `mode-details.json` | Event mode descriptions |
| `music-guesser-event-music.json`, `music-guesser-event-expansion.json`, `music-guesser-main-story.json` | Music guesser catalogue |
| `stronghold-opening.json`, `stronghold-playbook.json` | Stronghold opening advice and build-time season validation |
| `youtube-creators.json` | Community creators, home/community video feeds, live search feeds, and the generated search index |
| `community-projects.json` | Community directory descriptions, links and logo paths |
| `selector-super-meta.json` | Selector personalization and coverage scores |
| `patreon-supporters.json` | Support page's public supporter names |

Browser consumers receive their records in `__contentTables` through `withContentPage` and `useReleaseTable`. Selector scoring takes the release's explicit operator list. It imports no editorial data into a browser chunk.

## Stronghold seasons

Both Stronghold routes declare the opening table because the mode page embeds the companion. The export validates advice against the operators, alliances, items and strategies for the guide's season. A guide without a `season` belongs to Alliance (`act2autochess`). Alliance keeps the reviewed openings, pairing advice, tips and original saved run. Isomorph pairings use item art tokens so a rename preserves the match.

Regulation (`act3autochess`) uses its own roster. The **Stack sources** filter matches identified targets from base attributes. Shared add-ons come from actual membership, and strategies and Isomorph items use explicit links from the season records. The companion omits Alliance ratings, tips and round advice. A future season without matching guidance gets one empty band per tier. The export skips mismatched playbooks. Setup, operator marks and run progress are separate per season.

Readers use `data/gamemodes/stronghold`. For local CN checks, start the server with `ARKPEDIA_STRONGHOLD_SET=next ARKPEDIA_CONTENT_DISABLED=1` to load `data/gamemodes/stronghold-next` on both routes. Run `node --import tsx --test scripts/tests/test-stronghold-seasons.ts` against the default environment to check both sets.

YouTube creator channels are a curated directory, distinct from `guide-creators.json`'s title-matching rules and the official-news channel catalogue. Runtime feed readers use the same verified `/community` release table; exports use their local source record. New routes `/support` and `/community/projects` also regenerate from their bundled builders while a release predates them.

The project directory's wiki link is held in its `wiki` field; its host supplies the displayed platform. Application-owned asset pins and the two showcase chibi models remain in `config/community-project-art.json`. Changelog entries and technique matchers remain application code by design.

The importer also owns `data/profile-avatars.json`. The picker fetches the catalogue from the page’s immutable content release and caches it by URL. The app copies it to the generated `public/profile-avatars.json` for its local fallback and includes that file in each release manifest. A source record alone is insufficient: the browser URL must be exported too.

## Adding a table

1. Add the record to arkpedia-data's editorial source, retaining reviewed values and provenance.
2. Declare every browser consumer in `lib/content/tables.mjs` and provide matching server loaders that return the JSON module's `.default`.
3. Declare release publication and the table names in the page's adjacent `.route.json`, and cover old-release behavior in `test-previous-release-props.ts`.
4. Keep dynamic import loaders server-only. Do not expand the browser-bundle guard's allow lists.
5. Advance browser fixture data deliberately once the source records are published, then check the affected pages on desktop and phone.
