# Original event entrances

Supported event links keep their normal Next.js navigation and history. A trusted,
unmodified click (including keyboard activation) arms the fullscreen entrance;
Back/Forward and direct loads do not replay it. Reduced motion bypasses playback.
The modal fades quickly to black, runs the reviewed native timeline, then hands
off to the matching edge-to-edge event backdrop. Theme-coloured translucent
panels sit above the same menu artwork.
Skip, Escape, navigation cancellation, missing/slow assets and WebGL failure all
release the overlay and page-audio hold. Navigation never waits for the animation.

The support list includes the Global original/rerun of The Masses' Travels and
reviewed CN menus for upcoming events, reruns and past events. Global, Japan and
Korea reset-clock choices share that event catalogue; the reader's clock does not
restrict the pack's source region. The CN Vremya menu matches Russian, romanized and Chinese titles through explicit
aliases; its calendar record remains data-owned. Unlisted events retain ordinary navigation.
Recovered source availability is broader than renderer support. The UI renderer
uses original curves, RectTransforms, sprites, rectangular/soft masks and GLES3
programs, including animated material values and original shader keyword variants.
Unambiguous streamed/constant Mecanim UI channels and native ZXY Euler rotation are supported; dense channels,
unknown bindings and ambiguous Animator owners fail conversion. Game controls/text,
ParticleSystem emitters and non-UI mesh effects are omitted. Reviewed channel stencil masks support native comparisons, operations, read/write
bits and color-write masks. Unsupported mask operations and runtime-populated
menus that fail visual review are not enabled. Recovered game
callbacks are never executed.

Reviewed Spine 3.8.99 foregrounds use their original animation, atlas and
skeleton. The player prewarms the sealed atlas and skeleton text alongside the
scene textures, and uses the same load budget and fallback as the other entrances.

Native entrance SFX starts at the recorded cue. A scene can supply a legacy `sound`
or an ordered `sounds` set. A set uses one clock and one gain, and plays when all
cues are ready within the existing entrance load budget. The event theme is prepared
under the overlay and released at the end of the native timeline, as docking begins.
Both use the existing Event Music choice, external-media consent, volume and
event interruption/restoration of personal playback. A cancelled intro stops its SFX; normal completion lets its
tail finish. Browsing Background Music has been retired; personal playback is controlled by the music player.
Cold taps give the SFX the remaining entrance load budget, rather than requiring
a hover-preloaded sound. Page themes use official Monster Siren audio where
available, following the main player's Data saver choice for YouTube playback.
While an entrance holds playback, official themes resolve their signed audio
address ahead without borrowing the personal queue's preloader. The handoff can
start directly from the CDN; a failed/expired preparation uses ordinary streaming.
An entrance can opt into a verified lobby music cue by recording CID and its
offset in the animation. With Event Music and media consent enabled, the page
player can start the matching official recording once the animation reaches
the cue, then continue it through the handoff. It buffers the recording on its
own paused audio element ahead of the cue. Alignment with native game
footage places the cues about 1.3 seconds into People, A People, 1.4 seconds
into Crossing, and 1.1 seconds into Critical Phase Transition.
Flurry, Act or Die and Bolívar Diagnosed have no recovered serialized entrance SFX cue;
their animations do not receive an invented sound association or timing.

## Adding a reviewed pack

1. Recover the original event and exact-version dependencies in
   `arkpedia-l2d-assets/event-transitions`. Keep regional variants/reruns separate.
2. Convert the original clip with `scripts/build_event_player.py`, explicitly
   selecting verified SFX associations. Unsupported bindings fail conversion.
3. Render the entrance and final menu frame with `lib/events/gameUiPlayer.ts`.
   Inspect native timing/shaders, desktop/mobile crop, final backdrop and audio cues.
   Save the final 1280×720 menu frame as `menu.webp` and seal the pack using the
   asset repository's `event_player_manifest.py`. Record any known omissions.
4. Pass source/player validation and publish the immutable asset revision through
   the existing R2 mirror owner (`animation_revision` workflow input).
5. Add only reviewed entries to `config/event-entrances.json`, using the published
   revision. Keep this support list code-owned: its URLs are included in the asset
   mirror plan. Never enable a source solely because its clip name looks promising.
6. Run curve/matching tests, entrance and page-audio browser tests, then the checked
   source Preview and deployed journey, including silent, skip, reduced motion,
   loading failure and Back/Forward. Confirm the CDN serves the actual pack.

## Events with multiple entrances

An event catalogue entry can pair each native scene folder with its official
lobby recording in `variants`. A relative suffix selects a folder under the
event pack, an empty suffix selects the pack itself, and a path starting with
`/` selects a bundled scene in `public/`. On arrival, the app remembers the
chosen variant for that event in the current tab. Re-entering selects the next
pair. Warming a link or cancelling a navigation leaves the position unchanged.
The backdrop and recording stay paired after a skip and through docking. Direct
loads and completed history visits also select a pair. Fullscreen playback still
requires an intentional link activation.

So Long, Adele's rerun starts with the selected server's day variant from 06:00
up to 18:00, or the night variant at other times. Subsequent visits alternate
Misty Memory (Day Version) and Misty Memory (Night Version) with their menus.

Ato and its rerun have separate native entry controllers. Their first entrances
use `entry_01`, the black opening cue and lobby recording 232232. Their second
entrances use `entry_02`, the red opening cue and 779461 (2:00 PM in Mitsukue).
Each red pack uses its own native prefab, animation and final-frame artwork.
The rerun shares identical textures and audio with the original. The app renderer
produced each 1280×720 menu image at 2.75 seconds. The converter recovered
`ON_ACT44SIDE_LOADRED` at 0 seconds from each clip, using the
`act44side_g_ui_loadred` sample from bank `e6d0b0f61f323979c32cd1293f76e677`.
Both conversions use the existing entry_01 game-control exclusions.
[Original source](https://github.com/arkpedia/arkpedia-l2d-assets/blob/ffad94f13cd186b925de6c0ce5f35eddfa21df4c/event-transitions/events/cn/act44side/1b3b2a5eb38d/asset.json)
and [rerun source](https://github.com/arkpedia/arkpedia-l2d-assets/blob/ffad94f13cd186b925de6c0ce5f35eddfa21df4c/event-transitions/events/cn/act44sre/5d586ac8377c/asset.json).

Till the Lands Become an Orange pairs the highway opening with lobby 232219
and the Southern Reach opening with 697674. The CN controller
`-1723053007973630972` lists the KV1 and KV2-long clips as its two entries
and designates KV2-short as the skip override. The 6.1-second KV2-long pack
uses its native `ON_ACT53SIDE_LOAD` cue at 0.033333 seconds. The original
and alternate use the same game-control exclusions.
[Archived CN source](https://github.com/arkpedia/arkpedia-l2d-assets/blob/ffad94f13cd186b925de6c0ce5f35eddfa21df4c/event-transitions/events/cn/act53side/e8a3fa756b86/asset.json).

Assets warm on event-link hover/focus and keep one prepared scene keyed by its
physical asset URL. Playback is
bounded by a short load budget; it skips instead of leaving a blocking black
screen on an unavailable or slow connection. Fullscreen art covers the viewport
without stretching. A reviewed scene with `portraitFit: "contain"` shows the full
authored frame in portrait and then fades into the event backdrop.

For local frame review, run
`node scripts/audits/event-entrance-review.mjs <asset-repo>/event-transitions/players`.
Open `http://127.0.0.1:3212`, choose a pack and scrub its native timeline. The
1280×720 canvas and `window.draw(seconds)` / `window.ready` hooks allow repeatable
final-frame captures with Playwright at device scale factor 1. This local tool
uses the exact application renderer and does not provide a production fallback.

## Published recovery and validation

The November 14 recovery release pins asset revision
`bcd0bde60902bd1058cfa6f28fd9057f1c7b1817`: 18 sealed player packs,
including 16 newly reviewed CN packs. Fifteen additions have matching site event
records, giving 17 enabled original/rerun variants. The future CN menu without a
site record stays archived. Fourteen new packs have recovered native SFX cues.

Asset-only publication verified all 982 runtime files and the sealed manifest
against their recorded hashes, sizes, MIME types and CORS responses; all 16 MP3s
passed range checks. The build loader includes the independent event pin when
bundling native media maps. Unchanged Global packs resolve through their physical
reuse revision; consumers must not construct URLs at the logical revision alone.
The asset-only workflow did not promote a different live content release.

[Full application CI](https://github.com/arkpedia/arkpedia/actions/runs/43578263193)
passed for the expanded renderer, catalogue and audio handoff. The existing
Masses' Travels rerun also passed real production playback: its SFX starts at the
recorded 0.016667-second cue and official Monster Siren music reaches playing,
without provider mocks. Desktop dark and mobile light checks passed fullscreen,
docking, Back/Forward, Escape, reduced motion and media opt-out. The expanded
catalogue still requires its own checked-source Preview and deployed acceptance.

The Till the Lands Become an Orange opening relies on an invisible stencil writer
and an outside-only black matte. Treating that matte as an ordinary image hid the
first four seconds. Its recovered stencil state reveals the road/landscape from
about 0.4 seconds while preserving the original 5.167-second timeline and SFX.
The same channel-mask support restores Sur le lac lune vivante without painting
its mask circles over character faces. A GPU regression checks invisible mask
writes, inside/outside comparisons and clearing masks between frames.
