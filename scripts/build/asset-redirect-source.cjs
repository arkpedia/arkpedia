/*
 * Art folders whose name is also a section of the site's pages. /endfield/... is Arkpedia
 * Endfield's art, and Endfield's pages are moving to /endfield on this site
 * (docs/features/endfield.md), so a redirect into one of these folders takes only files -- a
 * path ending in an extension, which no page slug has -- and /endfield and
 * /endfield/<section>/<slug> are left for the pages. Both redirect generators use it: the
 * folder redirects in next.config.js and the per-directory overrides in media-redirects.cjs,
 * which come first and would otherwise take /endfield/operators/<slug>.
 *
 * Every published file in these folders has an extension, every one still redirects to the
 * same place, and public/ holds nothing a redirect would hide
 * (scripts/tests/test-asset-folders.ts).
 */
const PAGE_SECTION_FOLDERS = new Set(['endfield']);
const EXTENSION = '\\.[A-Za-z0-9]{1,8}';

const isPageSection = (path) => PAGE_SECTION_FOLDERS.has(path.split('/')[0]);

/** The redirect source for a whole art folder: every path in it, or only its files. */
function folderSource(folder) {
  return isPageSection(folder) ? `/${folder}/:path(.+${EXTENSION})` : `/${folder}/:path*`;
}

/** The parameter a folder redirect's destination ends in, matching folderSource. */
function folderParam(folder) {
  return isPageSection(folder) ? ':path' : ':path*';
}

/** The last segment of a one-directory redirect (`escaped` is the directory, already escaped
 *  for a source): any file name, or only one with an extension. */
function directorySource(escaped, directory) {
  return isPageSection(directory) ? `/${escaped}/:file([^/]+${EXTENSION})` : `/${escaped}/:file`;
}

module.exports = { PAGE_SECTION_FOLDERS, folderSource, folderParam, directorySource };
