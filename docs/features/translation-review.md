# Translation review

Open **Admin → Languages → Review translations** or [the workspace](https://admin.arkpedia.net/dashboard/translations). Language visibility, imports, exports and filling starter text stay in Languages. Its progress measures the site catalogue. Operator records, the glossary, guides and announcements are separate documents. A filled line can still need review.

## Reviewer workflow

1. Choose a language, then Site text, Operator records, Mastery guides, Synergies, Game terms or Announcements. Find an operator by name or game ID. Search a document by source, translation, key or context. Filter by section and status.
2. Open a phrase to compare both columns. Matching source text is grouped within a document. Expand **uses** for individual contexts. A save touches the current key unless you explicitly check additional matching site drafts. Different translations, other reviewers' edits and reviewed targets are protected. Repeated identical source text in one packaged operator draft already shares a single key.
3. Keep the required words, variables and game values. Follow a linked term to edit its tooltip in **Game terms**. The term keeps its ID and the sentences around it keep their grammar. Check **Reviewed** independently of the translation. Use Ctrl/⌘ + Enter for the main action or **Skip** to move on. Restoring the original is a separate confirmed action.
4. To work on a reader page, follow **View on page**, or open a normal reader path on the Admin host, for example [Angelina's skills](https://admin.arkpedia.net/operators/Angelina?lang=de#skills). Choose **Edit translations** and click the words, or select them and press Enter. Choose the intended context when wording is shared. Escape closes the editor or exits edit mode. Browse mode preserves links and tooltips.
5. Saving updates the active language. Public visitors get the change when the language refreshes. It does not change Preview, Hidden or Live visibility. A stale save fails atomically. Reopen the latest wording before reapplying an edit.

## Reports

A reader can select part of a translated passage, choose **Report translation** by pointer, touch or Tab and Enter, and optionally enter a plain-text suggestion. The browser sends an exact language, document, key and revision, the Preview flag and any suggestion. The server loads the current public words. Selection contents, substituted names and counts, page URLs and sign-in data are excluded. The public endpoint requires the configured canonical origin and existing traffic and IP limiters.

The first report enters **Reports**. Open the passage there or tap its Admin underline. A reviewer can confirm, dismiss, resolve or reopen the report. **Confirm** makes a subtle underline visible to readers on the same translation after refresh. Distinct votes alone never make a public mark. A different language, changed wording or closed report has no such mark. Choosing a suggestion puts it into the editor for checking. Only an explicit save changes the translation.

One keyed digest per connection and wording suppresses repeats for 30 days. A separate minute digest limits submissions to 12 per minute, alongside Cloudflare limits. The report store does not retain raw addresses. Moderators can see up to eight distinct suggestions, each at most 1,000 characters. Suggestions expire after 30 days and groups expire 90 days after the last distinct submission. Expired items are hidden immediately and removed in bounded batches on later writes.

## Coverage and extension

- Add site labels with `defineText`, register the catalogue in `lib/i18n/catalogues.ts` and render through `useSiteText`. Labels appear in the shared editor without another page or endpoint.
- `scripts/i18n/reviewSources.ts` writes per-record English references and glossary entries to `public/_site-text/operators` in the operator build. Extend the source traversal for more operator fields. Only records with stored changes request matching amendments. Edits use `site_translations` and `content_translations`. A source change or a broken effect link keeps an old amendment out of the reader.
- The 13 draft languages include skills and ranks, talents, traits, potentials, Base, modules, summons, profile, files, voices, techniques and synergies as available. A missing or same-as-source draft is editable even if fallback text is Chinese. For Japanese, Korean and Simplified Chinese the editor reads the active release's game-client records. It cannot invent a missing native file, skill, synergy or unreleased operator. A manual change is attributed to Arkpedia.
- For another document family, add a source adapter to `lib/i18n/review/server.ts`, declare the supported document IDs and picker, preserve the field's constraints in `save.ts` and register the displayed public wording through `TranslationIndex`. The reader must apply exact-source edits. Add server round-trip and browser tests.
- Only uniquely identified translated passages in an active language can be reported. Controls containing private data, forms, account and shared-profile screens, unresolved D1 data, missing translations, ambiguous text, images and arbitrary unregistered copy are excluded. Reader annotations skip containers that would also mark unrelated text. Third-party or player-authored text and separate game name, outfit, stage and enemy tables are outside this editor unless rendered through a registered catalogue. Announcement drafts stay in the full Admin workflow.
- Reports, inline edits and underlines match the visible operator passage, including the localized Doctor title and italic text. The report shows a readable excerpt. Editors get the full original field with its placeholders, markup and revision.
- The immutable protected release-review host can show bundled Preview copy with `?lang=de` when APIs are unavailable. It has no editor or reporting permissions. This exception excludes mutable aliases, production, Preview and Admin.

## Rollout and team access

Apply `migrations/accounts/0048_translation_reports.sql` and then `0049_translation_access.sql` to the target accounts database before activating the app. Migration 0048 can ship independently. Neither migration grants access. Existing full administrators can use the workspace immediately. For existing languages use **Fill from the AI translation** in Languages to supply missing report, privacy and attribution text. Verify the new fields, retained edits and Preview visibility per language.

Adding translation-only staff is a separate operations change. Do not widen the existing owner-only Access application or replace `ARKPEDIA_DASHBOARD_ACCESS_AUD` with a team audience. That audience always grants full Admin rights, including on older deployments.

1. Keep the original audience restricted to current full admins. Prepare a second self-hosted Cloudflare Access application with its own audience under the same verified issuer. Start with an owner-only allowlist and deny all others. Keep the existing protection in place while preparing grants. Never expose the hostname during cutover.
2. Enroll each full admin and translator explicitly in `translation_access` for the **new** audience using their verified lower-case sign-in email. For example, bind the new 64-character audience to `?1` and use fictitious addresses only as placeholders here.

   ```sql
   INSERT INTO translation_access (audience, email, role, languages)
   VALUES (?1, 'owner@example.org', 'admin', '[]'),
          (?1, 'translator@example.org', 'translator', '["de","ja"]');
   ```

3. Protect the entire `admin.arkpedia.net` host with the team application, including reader URLs, `/dashboard/*`, `/api/*`, `/_next/*` and static files. For example, keep the original owner-only app on the more specific `/api/dashboard/releases` path while the team app covers the host. [Cloudflare path precedence](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/) means a more specific app replaces the root policy there. Check existing path rules. The root redirects to `/dashboard/campaigns`, which must receive the team token to redirect a translator to the workspace.
4. Verify a full admin, an unlisted test identity and one scoped test identity before expanding the team allowlist. A translator should see only the assigned languages and get 403 for unassigned Admin data, bulk language management and releases. Unlisted identities, ambiguous audiences and missing grants or tables fail closed. The shared app must never inherit the legacy audience on a redeploy.
5. Revoke staff in Access and remove their D1 grants. Before rolling back to an older app, restore the owner-only policy across the hostname. Older code rejects the new audience. Never move a translator into the legacy app to work around a denial.

For a read-only smoke test, open the German privacy text, select a passage, open and cancel the report form. In Admin inspect an operator file and a linked skill, switch to Reports and cancel. Do not confirm, save, submit or change language settings. Exercise writes only in an isolated test database.
