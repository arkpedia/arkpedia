export { default } from '@/endfield/views/Version';
import type { GetStaticPaths } from 'next';
import { versionData, versionSlugs } from '@/endfield/lib/pageData';
import { endfieldPage, releaseRecords } from '@/lib/edition/endfieldPages';

export const getStaticPaths: GetStaticPaths = async () => ({
  paths: (await versionSlugs(releaseRecords)).map(slug => ({ params: { slug } })),
  // A version of a later data release gets its page on its first visit.
  fallback: 'blocking',
});
export const getStaticProps = endfieldPage(versionData);
