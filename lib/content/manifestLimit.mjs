/**
 * The most bytes a content release's manifest (release/manifest.json in arkpedia-data) may have.
 * The one number: the site, the delivery Worker, the mirror plan and the release tools all refuse a
 * larger one, and validate-release.mjs stops it before it is published. It grows with every record
 * that has a file of its own (4.95 MB on 2026-12-17), and each Worker isolate holds one in memory.
 *
 * Raise it in an app release of its own, published before any manifest needs the room: the
 * version serving production is the one that has to read it.
 */
export const MAX_MANIFEST_BYTES = 10_000_000;
/** From here the release still goes out, and says that the limit needs attention. */
export const MANIFEST_WARNING_BYTES = 8_000_000;
