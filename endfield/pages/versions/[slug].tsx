export { default } from '../../views/Version';
import type { GetStaticPaths } from 'next';
import { versionData, versionSlugs } from '../../lib/pageData';
import { exportPage } from '../../lib/exportPage';
import { snapshotRecords } from '../../lib/files';

export const getStaticPaths: GetStaticPaths = async () => ({
  paths: (await versionSlugs(snapshotRecords)).map(slug => ({ params: { slug } })),
  fallback: false,
});
export const getStaticProps = exportPage(versionData);
