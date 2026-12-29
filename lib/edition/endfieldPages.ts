import type { GetStaticProps } from 'next';
import { ARCHIVES, operatorSlugs, skinsData, versionSlugs, type PageBuilder, type PageRecords } from '@/endfield/lib/pageData';
import { loadRelease } from '@/lib/content/release';
import { withSiteTables } from '@/lib/content/server';
import { versionPath } from '@/endfield/lib/versions';
import { operatorHref } from '@/lib/operators/operatorHref';
import { findEndfieldRecord } from './endfieldRecords';

/*
 * Arkpedia Endfield's pages in this app (pages/endfield). They are made from the published data
 * release's own records and not from pages compiled into it, as /api/endfield's answers are: a new
 * operator has a page as soon as a release has their record, whichever app version compiled it.
 */
const MAX_BYTES = 6_000_000;
/** An operator's archive is read for its one page and not kept: there are dozens, at 150 KB each. */
const keptFor = (file: string) => !file.startsWith(`${ARCHIVES}/`);

/** The edition's pictures in the release's image index, which lists every picture of the site. */
function published(index: unknown): Set<string> {
  const { files } = index as { files: string[] };
  return new Set(files.flatMap(file => /^\/?(endfield\/.+|content-art\/endfield-[a-f0-9]{64}\.webp)$/.exec(file)?.[1] ?? []).map(file => `/${file}`));
}

export const releaseRecords: PageRecords = {
  read: async <T>(file: string) => await findEndfieldRecord(file, MAX_BYTES, keptFor(file)) as T | null,
  async art() {
    const files = await findEndfieldRecord('assets/external-asset-index.json', 12_000_000, published) as Set<string> | null;
    return path => !!files?.has(path);
  },
};

/** Pages with slugs are built on demand and have no individual entry in the manifest. */
export const endfieldDetailRoutes = async () => [
  ...((await skinsData(releaseRecords, undefined))?.skins.length ? ['/endfield/skins'] : []),
  ...(await operatorSlugs(releaseRecords)).map(slug => `/endfield${operatorHref(slug, null)}`),
  ...(await versionSlugs(releaseRecords)).map(slug => `/endfield${versionPath(slug)}`),
];

export async function endfieldProps<P extends object>(build: PageBuilder<P, string>, slug = '') {
  const props = await build(releaseRecords, slug);
  if (!props) return null;
  // The pictures are the same release's, whatever became of the sponsor table: a new operator's are
  // in no earlier one.
  const release = (await loadRelease())?.pageContext;
  return { ...await withSiteTables(props), ...(release && { __contentRelease: release }) };
}

/** getStaticProps of one of those pages. A page with a [slug] is given it. */
export const endfieldPage = <P extends object>(build: PageBuilder<P, string>): GetStaticProps<P> => async ({ params }) => {
  const props = await endfieldProps(build, String(params?.slug ?? ''));
  // Asked again soon: an operator a release is about to bring has an address before they have a page.
  return props ? { props, revalidate: 900 } : { notFound: true, revalidate: 300 };
};
