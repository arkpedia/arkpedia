export { default } from '@/endfield/views/Operator';
import type { GetStaticPaths } from 'next';
import { operatorData, operatorSlugs } from '@/endfield/lib/pageData';
import { endfieldPage, releaseRecords } from '@/lib/edition/endfieldPages';

export const getStaticPaths: GetStaticPaths = async () => ({
  paths: (await operatorSlugs(releaseRecords)).map(slug => ({ params: { slug } })),
  // An operator of a later data release gets their page on its first visit.
  fallback: 'blocking',
});
export const getStaticProps = endfieldPage(operatorData);
