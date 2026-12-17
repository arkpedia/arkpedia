export { default } from '../../views/Operator';
import type { GetStaticPaths } from 'next';
import { operatorData, operatorSlugs } from '../../lib/pageData';
import { exportPage } from '../../lib/exportPage';
import { snapshotRecords } from '../../lib/files';

export const getStaticPaths: GetStaticPaths = async () => ({
  paths: (await operatorSlugs(snapshotRecords)).map(slug => ({ params: { slug } })),
  fallback: false,
});
export const getStaticProps = exportPage(operatorData);
