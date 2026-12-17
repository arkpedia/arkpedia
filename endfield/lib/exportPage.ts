import type { GetStaticProps } from 'next';
import { snapshotRecords } from './files';
import type { PageBuilder } from './pageData';

/** getStaticProps of a page in the static export, from the snapshot in data/. A page with a [slug]
 *  is given it. */
export const exportPage = <P extends object>(build: PageBuilder<P, string>): GetStaticProps<P> => async ({ params }) => {
  const props = await build(snapshotRecords, String(params?.slug ?? ''));
  return props ? { props } : { notFound: true };
};
