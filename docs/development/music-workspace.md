# Music workspace

The 2026-10-25 redesign uses [Navidrome](https://github.com/navidrome/navidrome/)
and its [public demo](https://www.navidrome.org/demo/) as interaction references:
separate collection navigation, artwork-led browsing, readable track lists and a
persistent player. Arkpedia keeps its own components, colours, typography and playback
engine. No Navidrome source, assets, server, database or music-upload service is included.

## Reader experience

- Discover, Library, Now playing, Queue and Favourites share a desktop navigation rail.
  On phones, the Music menu opens the same destinations below its button.
- Playlists live under Your collection. Saved playlists have direct shortcuts to the
  existing playlist editor; import, export, saving a queue, undo and playback remain available.
- Discover retains album, character, story and artist browsing, progressive collections,
  search and YouTube popularity. Desktop artwork has more room.
- Library and Queue use quiet, separated track rows. Playing songs remain highlighted;
  existing favourite, queue, playlist and reorder actions remain available.
- Now playing keeps artwork, credits, up next and expandable lyrics. The bottom player's
  Lyrics action opens this view and expands available lyrics; Queue remains one press away.
- The desktop bottom player separates track details, centered playback/seek and utility
  controls. Touch controls retain the existing responsive arrangement and measured clearance.

## Continuity and data

Navigation remains URL-addressable and shallow between `/music` views. Favourites uses
`/music?view=library&scope=favorites`; browser history restores that filter. Existing library
search and list scroll survive view changes because the views remain mounted and inert
while hidden. Browsing never replaces the playing queue.

Opening Queue adds `panel=queue` to the current Music address. Library search uses
`q` and Queue keeps its own search. If a Library edit is due while the popup opens
or closes, `useQueryState` waits for that navigation to finish, then merges the edit
into the new address without adding a history entry. If a link still has the old
address during a search update, the hook carries missing edits into the new query
once. A different collection or page cancels the pending edit. Both Music editions
use the same behavior.

The same global player owns YouTube and Monster Siren playback. The workspace does not
change audio-source selection, autoplay, resume, cloud-save formats, playlist formats,
favourite storage or external-media consent. The optional OBS features below add network and D1 usage while active.

Playlist dialogs render outside the sticky rail so page content and the transport cannot
cover their controls. The player still measures its rendered height to reserve space in
each view rather than relying on a guessed footer height.

## OBS stream overlay

In the player, choose **⋯ → Stream overlay**, even before starting a song.
Both modes support Banner at 480 × 112,
Slim at 480 × 56, or Cover at 256 × 256. The preview shows an example while idle.
Keep the entire URL, including its private fragment, out of public scene exports.

### Standalone

1. Select **Standalone**, choose a layout and select the current queue, music
   library, Favourites or a saved playlist. Review the number of playable songs.
   **Arknights** uses direct Monster Siren audio. **All** includes Endfield
   recordings and **Endfield** plays only those recordings. Endfield tracks play
   audio through a hidden 1 × 1 YouTube iframe (matching the site player) and
   render the same selected overlay layout as Arknights. See
   `docs/development/music-permissions-review.md` for the unresolved YouTube
   hidden-player policy caveat.
   Stream-safe applies the same exclusions as the site, with the usual limits on claim prediction.
2. Choose **Create OBS links**. Use **Copy source URL** for a single Browser
   Source at the layout size shown. Turn on **Control audio via OBS** and leave
   **Shutdown source when not visible** off. Use **Add Existing** for more scenes.
   Loading a second independent copy transfers playback control to the newer copy.
3. Use **Copy dock URL** in OBS **Docks → Custom Browser Docks**. Close the
   website player to prevent duplicate audio and press **Play** in the dock.
   If blocked, right-click the source, choose **Interact**, and click inside.
   The source plays audio. The dock can close and reconnect. Reloading the source
   requires pressing Play again. A lost server connection pauses playback after 15 seconds.
4. **Change music** replaces the queue and settings, pauses playback and keeps
   both URLs. **Revoke links** deletes this session.

Existing links keep their URLs and default to **Arknights**. Refresh the dock
and Browser Source, then select **All** or **Endfield** in the dock. The first
switch upgrades an old full library in place and pauses playback. If a custom
list or older snapshot lacks the selected game, **Use music library** replaces
that list only when you choose it. The game selection survives a reload.

Arkpedia stores up to 2,000 track IDs, playback settings and state, hashes
of the two keys and short-lived pending commands. Both URLs are private. The
source can take over playback and the dock can control, replace or revoke the
session. The browser keeps the keys outside backups and cloud saves. Links
expire after 30 days of inactivity. Page and dock browser storage are independent.

### Mirror

Choose **Mirror** and select **Start sharing**.
Use **Copy URL** and paste the entire private URL into an OBS Browser Source.
Copy another layout's URL for a different scene. The player tab supplies audio.
The source is silent and transparent, and disappears on pause. It checks for
changes about every 2.5 seconds. Keep the player tab open during the stream.

Anyone with the URL can view the current song and playback position.
**Stop sharing** clears the feed but preserves the link. Start sharing again
from the same browser to reuse it. **Revoke link** invalidates all three layouts.
Reloading the player requires another explicit start. The read key is in the
fragment. The browser keeps both keys locally, outside cloud saves and exports.
The API stores their hashes and one replaceable snapshot with a track ID and
playback timing. The source resolves names and art from the music catalogue.
It hides playback older than 75 seconds. Links expire after 30 days without
an update. New links trigger bounded cleanup of stale snapshots and expired rows.

### Authentication and operating cost

No account login is required. Possession of a private URL grants its role.
The OBS pages skip the player and account providers. Same-origin JSON POSTs
send the relevant key in the body and omit cookies. The hosted APIs verify the
configured origin, apply request limits and bound new links per network address.
They use the existing account D1 binding, rate limiters and server secret.
The original Arkpedia tab can close as soon as standalone setup is complete.

Plan for Worker requests and D1 reads and writes while OBS is open, including
while idle. The standalone source normally polls every second and an open dock
every two seconds, roughly 5,400 polls per hour together before network latency,
commands, retries or backoff. The server records a source heartbeat about every
six seconds, plus playback changes. Commands expire after ten seconds. The
dock marks a source offline after 15 seconds without a report. Mirror uses
about 1,440 reads per hour per viewer and a player heartbeat every 15 seconds
while playing. These are estimates from timers. Actual usage depends on open
sessions, network latency and interaction. Neither mode requires a new service.

### Verification and hosting

For local use, run `npm run dev -- --hostname 127.0.0.1 --port 3468` and open
`http://127.0.0.1:3468/music?view=library`. The loopback development store is
in memory, so restarting the server requires a new URL. Open the copied URL in
a fresh browser profile to test without OBS. Run `tests/browser/music-overlay.spec.ts`,
`tests/browser/music-standalone.spec.ts` and `tests/browser/music-standalone-endfield.spec.ts`
for separate browser profile checks.
Hosted builds require the existing account D1 and rate limiter bindings and
both migrations `0050_music_overlay.sql` and `0051_music_standalone.sql` from
`migrations/accounts/` on the target environment before use.

## Verification

`music-workspace.spec.ts` covers the Favourites shortcut and browser history, uninterrupted
playback through Lyrics navigation, and saving a playlist through the rail overlay in both
themes on desktop/mobile. Existing navigation, queue, lyrics, playlist, source and resume
checks remain the regression coverage for the preserved engine. Final run results are
recorded in the pull request; this document does not assert a production release.

Local verification on 25 October: the 96-case music run passed 71 cases with 23
intentional skips and two desktop setup failures. Both failures passed in the
individual rerun, alongside header-help placement and repeated Lyrics access
(five passed, one intentional skip). TypeScript, targeted ESLint and both style
audits passed. Desktop/mobile dark/light screenshots were inspected, including
the populated player and short-screen playlist access.
