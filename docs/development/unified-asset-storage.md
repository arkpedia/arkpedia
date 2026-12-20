# Unified public asset storage

The approved target is one production bucket, `arkpedia-public-assets-direct`.
Media uses immutable URL-shaped objects and native CDN delivery. Generated
`arkpedia-data` JSON retains its deduplicated format **inside the same new bucket**
and uses the small `arkpedia-data-assets` reader. Future publishers read immutable
GitHub sources and write only this bucket. Neither publishing nor delivery may
depend on `arkpedia-public-assets` after cutover.

This supersedes the initial two-bucket steady-state proposal. The initial media
backfill still reads the old mirror; the historical JSON migration is also
read-only against that source. They are migration tools, not the future publisher.

## Storage and publication

`unified-assets.mjs` discovers approved media references from generated JSON,
publishes every new media dependency first, then writes JSON blobs, indexes and
completion receipts. Repeated JSON across paths/releases shares its Git blob.
Media is written directly at its public URL path without a second media CAS copy.
On `--apply`, completed pins use only receipt GETs. The publisher checks each
receipt against its object length and ETag, verifies the exact repository and
revision, validates counts, directory digests and native maps, and follows
references and physical storage revisions once each. Embedded release maps
must match the media receipts. Only fully verified batches skip inventory and
the writer lease. This relies on immutable storage. Keep historical receipts,
directories and all mapped files available to old tabs and rollbacks.

Missing or unreadable receipts trigger a fresh full inventory under the lease.
Inventory length and MD5 must match each receipt. Invalid maps, corrupt records
or a missing retained storage revision stop publication. The report includes
`receiptReads`, `inventoryListRequests` (individual LIST pages),
`verifiedReceipts` and `skippedInventory`. `remainingBytes` is the configured total
limit less planned storage. It stays null when no inventory was taken, as do
the existing and total sizes. Use a planning run for a fresh storage estimate.

Both repositories share the existing atomic native-bucket lease. Full native
inventory supplies an explicit total storage ceiling; new bodies, indexes and
receipts are budgeted before asset writes. All uploaded bodies are checked against
their Git identity and Content-MD5. Native media files may be up to 128,000,000 bytes;
generated JSON retains the reader-compatible 64,000,000-byte limit. Git reads
cover the media cap, and two concurrent media uploads bound in-flight file bytes
to 256,000,000. The new/total storage budgets still apply before any asset writes. Interrupted revisions remain unready and resume
through create-only writes. Historical backfill uses up to 64 upload tasks while
limiting buffered file bodies to 256 MB; resumed metadata checks overlap sixteen
reads. This avoids serial per-file HTTP overhead and unbounded large-file buffering. The content repository preserves the current tooling
before selecting historical releases and gates live-pointer movement on publication.

The data Worker checks readiness and directory integrity before consulting its
response cache. Concurrent readers can share parsed metadata within one Worker
instance. Each request keeps its own response stream. A reader waits up to two
seconds for another request's metadata before using its own R2 read. Missing
readiness returns an uncached 503. An advertised index missing from R2 returns
an uncached 502. Cache API failures leave the verified storage path available.

Roll back the data Worker version separately from an app release. The receipt
format, bucket, lease and public URLs are unchanged. Both publishers can return
to the previous inventory procedure without modifying any stored objects.

`migrate-dedup-data.mjs` inventories **all** completed generated-data revisions,
verifies index SHA-256 and blob length/MD5/Git identity, and copies only their unique
JSON blobs plus indexes and receipts. It does not copy the old media CAS archive.
Every referenced media revision must already have native readiness. Bodies and
indexes finish before any migrated data revision advertises readiness. Its report
measures actual deduplicated JSON bytes, rather than copying 12.9 GB of repeated
path-addressed snapshots.

## Migration gates

1. Complete the authorized all-history media backfill, retain its report and pass
   source/native HTTP checks for every representative family and all media receipts.
2. Install a canary `github-v1/*` rejection route before adding internal JSON keys.
   Inventory and migrate generated JSON with explicit new/total byte limits.
   `Inventory or backfill native R2 assets` supports `operation=data`, default
   read-only; `apply=true` is an explicit additive migration.
3. Merge checked application and data publisher changes. Deploy the isolated
   new-bucket reader after bootstrapping its first version from checked main with
   `wrangler deploy --config workers/assets/wrangler.data.jsonc` (this config has
   no production routes). Subsequent version uploads/deployments use the approved
   local Cloudflare login and `scripts/deploy/data-assets-worker.mjs`.
   Existing GitHub deploy tokens are scoped to other Worker services; keep those
   permission boundaries. `Verify isolated unified data reader` uses
   `--verify-only` and public HTTP inputs without a deployment credential.
   It verifies the immutable live GitHub manifest and readiness; inspect the
   actual deployed version and R2 binding separately with the approved login.
   Cloudflare requires an initial `deploy` before
   `versions upload` can be used for a new Worker. Verify historical/current JSON bytes and readiness, MIME, CORS, cache,
   conditional reads, missing files and rejection of media/internal CAS requests.
   Inspect the provider binding as well as marker headers.
4. Run `operation=unified, apply=true` against current live/bundled/reference pins.
   Exercise a new immutable data revision absent from the JSON migration to prove
   publication from GitHub with only the native-bucket credential. The new data
   reader must serve that revision before production adopts it.
5. Pause both scheduled asset and content publication during the hostname move.
   Take final source/native inventories, retain the old Worker/domain/DNS/routes,
   and migrate any final data revisions. Switch canary data routes to
   `arkpedia-data-assets` and verify both delivery paths again.
6. Install production generated-data/readiness routes to the new reader, plus a
   `github-v1/*` rejection route. Move `assets.arkpedia.net` from the old Worker
   custom domain to the native bucket and apply the scoped Free-plan cache, query
   normalization, CORS/security and error rules. A temporary catchall route to the
   old Worker can protect propagation; remove it only when the R2 domain is active.
   The dedicated JSON routes must remain more specific than this fallback.
7. Verify canonical images, voices/seeking, chibis, animated artwork and historical
   JSON in the actual application. Run `npm run release:status`, inspect actual
   bucket/domain/routes and new reader binding, and record the UTC cutover time.
8. Set `ARKPEDIA_UNIFIED_ASSETS=true` and reviewed native new/total byte budgets in
   **both** repositories. Set `ARKPEDIA_ASSETS_DELIVERY=native` to suppress old-reader
   redeployment. The unified steps receive only native credentials; all old mirror
   and intermediate source-to-native steps are skipped. Resume publication and
   verify a changing content run and an app mirror run against the new bucket.

Until these gates pass, the old bucket is retained and production routing remains
unchanged. After cutover it is a rollback artifact, not an active dependency.
Retire its credentials, Worker and stored data only after the requested confirmation
of the new system and a final inventory proving no accounts/private storage or
unmigrated public revisions are included. Bucket deletion is separate from routing
and must not precede successful publication/delivery checks.

Recovery restores the recorded old asset Worker custom domain/routes and old-reader
version, switches both repositories back to legacy publication, and resumes only
after checking the selected content snapshot exists in that mirror. New unified
releases need re-mirroring into the old layout before rollback can serve them;
do not claim a stale retained bucket is automatically current. Never restore any
account database or remove newly published native files during recovery.

Compare Worker requests/CPU and R2 reads over the first complete UTC day after
cutover and comparable traffic windows. Migration-day uploads/listing/source reads
are one-time operations and can mask early total-cost savings. Keep duplicate
storage across retained URL-shaped media revisions in the ongoing cost estimate.

## Lossless native media reuse

`ARKPEDIA_NATIVE_MEDIA_REUSE=true` enables reuse in both unified publishers. The
flag defaults off. Enable it only after a clean production build advertises
`nativeMediaDelivery: 1`; apply mode independently checks that public capability.
Deploy the compatible app first, verify its checked-source Preview and production
journeys, then enable both repository flags and run the normal data publication.
Keep the existing 5,000,000,000-byte/run and 60,000,000,000-byte total limits.
Small media files publish with up to 16 concurrent transfers, reserving each body
before reading it and retaining a combined 256 MB in-flight limit. Interrupted
publications verify existing native paths before resuming.

A completed native receipt can carry `native: {version: 1, baseRevision,
overrides}`. This is a sparse map from a source revision's complete directories to
physical immutable revisions in the same repository and bucket. Receipt directory
hashes must match exactly, every physical path/length must exist in the inventory,
and only completed receipts are reuse authorities. Targets are flattened physical
copies, never alias chains. SD/L2D paths group through their immutable model hash;
all model.json, atlas, skeleton, textures, entrance and audio descendants stay
together. Unrecognized model layouts conservatively group the entire models tree.
Changed groups upload unchanged Git bytes; removed groups use tombstones to avoid
exposing stale baseline files. Nothing is recompressed, transcoded or deleted.

New data readiness carries the bounded `media` maps for all manifest and embedded
media dependencies. Original Git JSON, indexes, blob identities and historical
URLs remain unchanged. Media readiness precedes data readiness; the live pointer
still moves only after publication. Maps total at most 64 KB per data release.
The app fetches them alongside the manifest before adopting a release and retains
the previous release on invalid/unavailable metadata.
Build-time maps keep full metadata for game-data catalogues and primary asset pins.
An independently pinned entrance catalogue needs only its complete `event-transitions`
subtree, including nested audio/textures and shared runtime files; unrelated historical
model overrides are omitted. A revision referenced by any broad catalogue keeps its
full map. Every retained target is unchanged and the combined 64 KB limit still applies. It serializes the small map
with the page. Each media request still goes straight to R2/CDN, with no lookup
Worker or per-file mapping request. Build hydration loads the same immutable maps
for bundled fallback pages, independently pinned application art and static art
redirects. `verify-native-assets.mjs` accepts a publisher report's `mediaDelivery`
when verifying logical-source samples.

Disabling the publisher flag stops new reuse; it does not materialize previously
mapped source paths. Retain a compatible app reader while mapped content is live.
To roll back to an older app, first restore and verify an already published v1
content pointer and asset pins, then restore the app. Existing physical revisions,
receipts, old-bucket isolation and rollback credentials remain intact.

### Single files in image and skin folders

Reuse works per folder, so one new outfit used to store every picture in each folder it
touched again: 21 MB of new art in the 17 December 2026 release was planned as 4.3 GB.
`ARKPEDIA_NATIVE_MEDIA_FILE_REUSE=true`, on top of `ARKPEDIA_NATIVE_MEDIA_REUSE=true`, stores
only the changed files of `arkpedia-image-assets` and `arkpedia-skin-assets`. It is off by default.

- **Map.** `native` becomes `{version: 2, baseRevision, overrides, files}`. `files` is revision →
  folder → file names, for the files stored at another revision than their folder. A file the
  source deleted is named at the new revision, which does not hold it, so the old picture cannot
  answer for it. Maps that need no such entry stay version 1. Addresses are still flat.
- **Proof.** A kept file must have the same length and headers, and either the Git hash its upload
  recorded or the MD5 of the original Git bytes. Anything else is uploaded.
- **Size.** A revision's `files` stay within 8,000 bytes. Past that, and for folders that would save
  under 1 MB, the folder is stored whole again and its entries disappear. Replaying the last 11 skin
  and 39 image revisions stored 0.31 GB and 0.19 GB, against 23.2 GB and 1.2 GB by folder.
- **Not covered.** Model bundles, animated art and voice packs are read relative to a folder and
  stay whole.

Order of adoption: merge the `arkpedia-data` copy first (`test-importer-copies.ts` compares this
repository with its `main`), publish the app that advertises `nativeMediaFiles: 1` in
`build-info.json`, then set the variable in both repositories. The publisher
refuses to write a version 2 map while production does not advertise it. Turning the variable off
stops new version 2 maps but leaves published ones, so before rolling the app back past that
release, first restore a content release whose image and skin revisions have version 1 maps.
The stage simulator's `tools/arkpedia/media-delivery.mjs` reads the same receipts and refuses
version 2; update it before pinning a revision published this way.
