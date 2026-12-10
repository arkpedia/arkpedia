/**
 * Whether JP and KR mode show those servers' own material: their in-game boards' event and banner
 * art (lib/time/regional.ts regionalArt), their board notices in an event's News tab
 * (components/events/EventExtras.tsx) and only their own web events on /community.
 *
 * Off (owner, 2026-10-21): the server switch moves timings only, and every server shows Global's
 * art, news and web events, in English. That material is in Japanese and Korean, so it waits for
 * the site to have those languages; the language a reader picks will decide it then, not the
 * server. The content run keeps collecting it (sync-official-bulletins, sync-regional-schedules),
 * so turning this on needs no data work.
 *
 * Since 2026-12-08 the site has languages, and the first surfaces have moved to "by language":
 * the home page's events and banners take their official names and key art from
 * lib/i18n/officialMaterial.ts. That is the way forward for every surface this switch still
 * holds back (the event page's art, the News tab's board notices, /community's web events): move
 * each to the reader's language there, and delete this file with the last one. Do not turn this
 * on: it would tie the material to the server again.
 */
export const REGIONAL_MATERIAL = false;
