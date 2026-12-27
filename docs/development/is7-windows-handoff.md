# Continue IS7 on Windows

This is a local prototype on `is7-run-guide` in three repositories. The app branch starts at `209f5108e`. The matching [data commit](https://github.com/arkpedia/arkpedia-data/commit/e2003f34bb905e5a3e1c35f538166b999376c61f) is `e2003f34bb905e5a3e1c35f538166b999376c61f`. The [artwork commit](https://github.com/arkpedia/arkpedia-image-assets/commit/b499a18f2f668c4fd120d02bf9ddeac989c9946b) is `b499a18f2f668c4fd120d02bf9ddeac989c9946b`. Nothing has been released.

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

1. **Try a real run at normal zoom.** Select your floor and ending. Choose **Track window**, share only the game or emulator window, check the proposed layout and select **Start tracking**. Start zoomed out if needed. Zoom back in, pan, move, enter combat and return. Check the position, Energy and next floor. If tracking stalls, show the marker and a known landmark or use **Set position**. Compare road checks to the game and verify that an undone or manually edited connection stays protected.
2. **Verify items before applying.** Check the equipped item and remaining stars, especially after a use. Open **Scan inventory** to review suggestions. For a full scan, open owned items in the game, select **Movement** or **Collectibles**, choose **Scan window** and scroll slowly. Use **Review**, choose the correct shared-art variant, set unclear counts and check both tabs before **Apply inventory**. Keep shop and reward offers out of view. Test a Pulsating Beacon against Reconcile, switch to Reboot, then remove it and verify the checklist.
3. **Check route costs.** Compare **Walk**, **Save** and **Spend** on the same objective. Verify one expiring item, one reusable item across a floor transition and a jump with uncertain costs. Plans consider up to two item uses and exclude random destinations. The camera never deducts charges on its own. Check the next recommendation after each move.
4. **Collect misses for calibration.** Record floor, layout, window resolution, Windows scaling, zoom, expected and observed readings. Keep any manually saved examples private and crop out account details. The tracker processes frames locally and stores only run state in the current tab. Stop sharing before leaving. Use **Reset run** before a new run.

## Developer checks

Run `npx.cmd playwright install chromium` once and `node scripts/local/is7-portable/check.mjs` after rebuilding. These offline checks use simulated windows at desktop and mobile widths in light and dark themes. They do not establish real Windows capture accuracy.

The portable file contains 44 layouts across Floors 1–6. Floor 6 covers only Bestia Aristócrata. The full site also has the multilingual event guide, ending tracker and stage path playback under `/game-modes/is?season=7&floor=2&view=route`. For full-site work use complete checkouts on the Linux filesystem. In a fresh app checkout, run `node scripts/content/hydrate-source.mjs ../arkpedia-data` with the matching full data branch before the usual site setup. This replaces local generated records. For native-icon tests set `IS7_ITEM_ICONS` to the artwork checkout’s `content-art/integrated-strategies/itempic` directory.

Start with `components/is-planner/FloorTracking.tsx`, `FloorInventory.tsx` and `FloorMap.tsx`. Recognition, evidence thresholds and routing live in `lib/is-planner/`. Add reproducible regressions to `tests/browser/is-floor-live.spec.ts` and `scripts/tests/test-is-*.ts`. Keep the website and portable tester on the shared implementation. Before any future release, reconcile with current main and verify artwork, data and website changes in that order.
