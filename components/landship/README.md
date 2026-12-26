# Rhodes Island Lobby

Open [the lobby](http://127.0.0.1:3451/landship) in a WebGL 2 browser. The original `/landship?scene=lobby` link still works. The normal homepage stays at `/`. The [command bridge](http://127.0.0.1:3451/landship?scene=bridge) and its sample screens are available only in development.

## Listing for an occasion

After deployment, anyone with the direct link can open `/landship`. By default the managed page `landship` is **Unlisted**. The site omits it from navigation, search and the sitemap and marks it `noindex` until a listing is confirmed.

In Admin, go to **Site → Unlisted pages → Arknights → Rhodes Island Lobby**. Choose **Scheduled**, set **Show at (UTC)** and **Hide at (UTC)**, then **Save visibility**. The link appears under **Extras** during that window. **Listed** keeps it visible indefinitely. To hide it again, use **Site → Menu layout → Extras → Rhodes Island Lobby**, set **Unlisted** and save visibility.

## Restart

Run from `arkpedia-app/.claude/worktrees/landship-demo` with Node 26.

```sh
node_modules/.bin/next dev --webpack --hostname 127.0.0.1 --port 3451
```

On a fresh local copy, install dependencies, hydrate the neighbouring data checkout and generate the normal app payloads before starting Next.

```sh
npm ci --ignore-scripts
node scripts/content/hydrate-source.mjs ../../../../arkpedia-data
NODE_ENV=production npm run generate:public
```

The optional local bridge uses additional images in `public/landship`, ignored by Git. The lobby uses the site’s release-aware artwork URLs and bundled assets. The original demo used arkpedia-data `f870f7ea` and arkpedia-image-assets `ac47acb2`. The bridge background comes from the local Terra reader experiment.

```sh
images=../../../../arkpedia-image-assets
out=public/landship
mkdir -p "$out"
cp "$images/essential-icons/Arkpedia.webp" "$out/pedia.webp"
cp "$images/advertisements/lootbar/kirin-yato-mobile.webp" "$out/lootbar.webp"
cp "$images/faction-icons/Rhodes Island.webp" "$out/island.webp"
cp "$images/class-icons/Caster.webp" "$out/caster.webp"
cp "$images/profile-portraits/char_002_amiya_1.webp" "$out/amiya.webp"
cp "$images/content-art/main_0.webp" "$out/prologue.webp"
cp "$images/event-poster/[Side Story] Act or Die.webp" "$out/wrist-act.webp"
cp "$images/event-poster/[Crossover] Magic and Friendship EN.webp" "$out/wrist-magic.webp"
cp "$images/event-poster/[Story Collection] Bolívar Diagnosed.webp" "$out/wrist-bolivar.webp"
cp "$images/profile-portraits/char_003_kalts_1.webp" "$out/wrist-kalts.webp"
cp "$images/profile-portraits/char_103_angel_1.webp" "$out/wrist-exu.webp"
cp "$images/profile-portraits/char_002_amiya_winter_1.webp" "$out/wrist-newsgirl.webp"
cp "$images/profile-portraits/char_003_kalts_boc_6.webp" "$out/wrist-remnant.webp"
cp "$images/profile-portraits/char_103_angel_wild_1.webp" "$out/wrist-wild.webp"
cp "$images/headhunting-banner-images/[Limited-Time] Dithyramb Unending Rerun.webp" "$out/wrist-dithyramb.webp"
cp "$images/headhunting-banner-images/[Limited-Time] Deterministic Chaos.webp" "$out/wrist-chaos.webp"
cp "$images/headhunting-banner-images/Standard Pool 182 (Global).webp" "$out/wrist-standard.webp"
cp "$images/material-icons/Integrated Device.webp" "$out/wrist-device.webp"
cp "$images/material-icons/Polyester Pack.webp" "$out/wrist-pack.webp"
cp "$images/material-icons/Incandescent Alloy.webp" "$out/wrist-alloy.webp"
cp "$images/advertisements/lootbar/kirin-yato-page-banner.webp" "$out/wrist-kirin.webp"
cp "$images/advertisements/lootbar/aphrissa-page-banner.webp" "$out/wrist-aphrissa.webp"
cp "$images/advertisements/lootbar/violet-orchid-page-banner.webp" "$out/wrist-orchid.webp"
cp "$images/material-icons/Originite Prime.webp" "$out/originite.webp"
cp ../story-terra-map/public/local-terra-v2/episodes/bg_cher_11.webp "$out/ursus.webp"
```

## Data and availability

The lobby and homepage call the same `getStaticProps` loader and `useHomePanels` hook. They share the content release, request clock, regional schedule, on-sale outfit windows, event and banner records, featured portraits, farming stages, community video ranking and visibility settings. The lobby renders the regular event, gacha, skin, maintenance, announcement and farming panels alongside the LootBar widget. The server reset label changes region. Reload to pick up a newly prepared release, as on the homepage.

The laptop shows one YouTube video and one Twitch stream. Each rotates independently every six seconds when alternatives are available. Hover or keyboard focus pauses that slot. The deployed lobby checks `/api/twitch-streams` on the standard homepage schedule. Without local Twitch credentials, the development-only `/api/landship-twitch` route reads Arkpedia's public category feed and rejects stale results. An unavailable feed or an empty live list shows a status message. The lobby has no fixed fallback lineup. External media, CDN artwork, the widget and live feeds require a network connection. The optional account and statistics endpoints can return 503 locally.

The original bridge retains a wrist demo with a local excerpt of the story reader's `public/story-reader/main_0/0.json` (Prologue, Part 1), Amiya's Caster profile and a December 2026 Global event snapshot.

## Controls

The front-facing lobby follows the pointer with a slight sideways or vertical movement. Scroll up to zoom in and down to zoom out. The point beneath the cursor stays under it in both directions, including when you move the pointer between scrolls. Drag the room to pan while zoomed. After zooming all the way out, move the pointer to resume looking around. Escape or a double-click on the background restores the overview. Horizontal trackpad gestures still scroll the skin carousel. On narrow screens swipe horizontally or use the station controls to turn.

In the lobby, choose a banner tab, preview an operator or browse the skin carousel as on the normal homepage. Follow an event, profile, gallery, desk or navigation link to move directly in front of the wall. The page fills the display and scrolls normally. A page’s **Back** returns one page within the display. On the first page it closes the display. **Lobby**, Escape and × always return to the room. Video and stream thumbnails open on their respective sites. The desktop LootBar widget accepts clicks directly. The external shop frame may handle wheel input over its content. Scroll over the surrounding wall to zoom the room.

On the bridge, select a monitor to raise the wrist display. The left and right arrow keys step through pages or lines. Escape returns to the room.
