# Continue IS7 on Windows

This is a local prototype on `is7-run-guide` in three repositories. The app branch starts at `209f5108e`. The matching [data commit](https://github.com/arkpedia/arkpedia-data/commit/e2003f34bb905e5a3e1c35f538166b999376c61f) is `e2003f34bb905e5a3e1c35f538166b999376c61f`. The [artwork commit](https://github.com/arkpedia/arkpedia-image-assets/commit/b499a18f2f668c4fd120d02bf9ddeac989c9946b) is `b499a18f2f668c4fd120d02bf9ddeac989c9946b`. Nothing has been released.

## Second-monitor companion

In the current Windows build, look for **History** and **Pop out**. At 1200 CSS pixels and above, the game map, route and companion share a row. **Panel settings** stores the preferred side, width and content opacity locally. Edge can detach the panel into a movable picture-in-picture window. If unavailable, the panel floats inside the tester.

Choose an ending to see Arkpedia's role estimates. Expand a role for alternatives and available guide sources. The count measures roles covered, so one operator may cover more than one role. These suggestions do not verify Hope, equipped skills or actual deployment.

During capture, show the game’s offers for two clear frames. Compare the displayed order, the suggested choice and the portraits. Test a trader with several rows of goods, then a near-empty trader on a known shop tile. A grid of icons or a known trader tile helps identify shop offers. Enter prices and balance in **Rewards & shop** to check affordability. Confirm that offers never add inventory by themselves.

**History** shows tracked changes, including manual corrections. **Reset run** lets you record the outcome and notes or discard the run. Up to 20 reviews with 240 changes each are kept in this browser profile. **Delete this run** removes an archived review. The active run remains tab-specific. Frames are never saved.

## Open v5

If you already copied **IS7-Floors.html** to Windows, open it in Chrome or Edge and check the heading says **Offline test v5**. The Mac copy has SHA-256 `cd1c88f0c367d8c58cc7159175504e1c25e39b8d1e36eeba1a2cedc2d869d6cb`. No server is required.

To rebuild, use Git for Windows and Node.js 26 with npm. Run this in PowerShell in a new short path such as `C:\is7`. Sparse checkouts avoid unrelated filenames that Windows cannot represent. If the app branch is already checked out, skip the first clone and use the folder containing it for the two other clones.

```powershell
git clone -c core.autocrlf=false --branch is7-run-guide --single-branch https://github.com/arkpedia/arkpedia.git arkpedia
git clone -c core.autocrlf=false --branch is7-run-guide --depth 1 --filter=blob:none --sparse https://github.com/arkpedia/arkpedia-data.git arkpedia-data
git -C arkpedia-data sparse-checkout set source/data/is-planner
git clone -c core.autocrlf=false --branch is7-run-guide --depth 1 --filter=blob:none --sparse https://github.com/arkpedia/arkpedia-image-assets.git arkpedia-image-assets
git -C arkpedia-image-assets sparse-checkout set content-art/integrated-strategies
Set-Location arkpedia
npm.cmd ci
node scripts/local/is7-portable/build.mjs
Invoke-Item .cache\IS7-Floors.html
```

Choose Chrome or Edge if the default browser lacks window sharing. The builder reads both sibling checkouts directly. For other locations, set `$env:IS7_DATA_ROOT` and `$env:IS7_ASSETS_ROOT` to their repository roots. Keep the generated HTML local. It embeds the icons and fonts, and the build prints its hash. For a full website checkout or if Git rejects sparse paths, use WSL2 under its Linux home directory, outside `/mnt/c`. Build there and copy just the HTML to Windows.

## Test next, in order

1. **Try a real run at normal zoom.** Select your floor and ending. Choose **Track window**, share only the game or emulator window, check the proposed layout and select **Start tracking**. Start zoomed out if needed. Zoom back in, pan, move, enter combat and return. Check the position, Energy and next floor. If tracking stalls, show the marker and a known landmark or use **Set position**. Confirm that leaving a tile immediately shows the next step. Compare connections to the game. Five consistent readings save a connection for this map. The tracker stops surveying a stationary view after ten samples. Move or pan to reveal more of the map. Check that confirmed links, gaps and manual edits survive pausing and reloading. Use **Edit tile** or **Undo** under **Connections** to correct a mistake.
2. **Verify items before applying.** Check the equipped item and remaining stars, especially after a use. Open **Scan inventory** to review suggestions. For a full scan, open owned items in the game, select **Movement** or **Collectibles**, choose **Scan window** and scroll slowly. Use **Review**, choose the correct shared-art variant, set unclear counts and check both tabs before **Apply inventory**. Keep shop and reward offers out of view. Test a Pulsating Beacon against Reconcile, switch to Reboot, then remove it and verify the checklist.
3. **Check route costs.** Compare **Walk**, **Save** and **Spend** on the same objective. Verify one expiring item, one reusable item across a floor transition and a jump with uncertain costs. Plans consider up to two item uses and exclude random destinations. The camera never deducts charges on its own. Check the next recommendation after each move.
4. **Collect misses for calibration.** Record floor, layout, window resolution, Windows scaling, zoom, expected and observed readings. Keep any manually saved examples private and crop out account details. The tracker processes frames locally. Panel preferences and archived reviews can persist across browser sessions. Stop sharing before leaving. Use **Reset run** before a new run.

## Developer checks

Run `npx.cmd playwright install chromium` once and `node scripts/local/is7-portable/check.mjs` after rebuilding. These offline checks use simulated windows at desktop and mobile widths in light and dark themes. They do not establish real Windows capture accuracy.

The portable file contains 44 layouts across Floors 1–6. Floor 6 covers only Bestia Aristócrata. The full site also has the multilingual event guide, ending tracker and stage path playback under `/game-modes/is?season=7&floor=2&view=route`. For full-site work use complete checkouts on the Linux filesystem. In a fresh app checkout, run `node scripts/content/hydrate-source.mjs ../arkpedia-data` with the matching full data branch before the usual site setup. This replaces local generated records. For native-icon tests set `IS7_ITEM_ICONS` to the artwork checkout’s `content-art/integrated-strategies/itempic` directory.

Start with `components/is-planner/FloorTracking.tsx`, `FloorInventory.tsx` and `FloorMap.tsx`. Recognition, evidence thresholds and routing live in `lib/is-planner/`. Add reproducible regressions to `tests/browser/is-floor-live.spec.ts` and `scripts/tests/test-is-*.ts`. Keep the website and portable tester on the shared implementation. Before any future release, reconcile with current main and verify artwork, data and website changes in that order.

### Community advice in the offline tester

Set Difficulty (D0–15) and Ending in the header, then choose Starting squad under Squad & recruitment. Any leaves specific advice inactive. The game window supplies visible offers and observed inventory. Enter Hope and prices in comparisons to check affordability.

Open Community tiers in Recruit, Rewards or Shop. Expand an entry for links, or use Community openers to see complete voucher trios. Sources are a curated offline snapshot in `lib/is-planner/guideNotes.ts`. These tiers summarize player opinions. Cross-region describes agreement on a choice across sources, without estimating pick or win rates. Exclude general notes and inapplicable conditions from ranking. Keep conflicting takes visible and use squad fit for those choices. Ending requirements, eligibility and entered budgets take precedence.

Separate named advice from EN effect matches. An effect match maps a general recommendation to a specific item or variant, adds a small fit bonus and never counts as a region vote. Other setups stay browsable without affecting the current comparison. The Japanese wiki's starred boss lists only apply at D15 for the selected ending. Keep squad-specific notes scoped to the relevant starting squad.

For regression checks, run the portable browser check after building. It checks every named operator and item against the EN bundle, all opening teams against EN voucher classes, difficulty persistence and a D15 Tactical Ranged comparison in which Hope changes the pick. Keep Mechanist in the EN index even though his page lacks a release date. Check a live offer against the linked note and confirm offers never write to inventory.
