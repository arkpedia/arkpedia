export { default } from '@/endfield/views/OperatorBuild';
import { operatorBuildData } from '@/endfield/lib/pageData';
import type { GetServerSideProps } from 'next';
import { packPageProps } from '@/lib/content/pageRows';
import { packBuildData } from '@/lib/edition/endfieldBuildPage';
import { readPageListing } from '@/lib/page-visibility/store';
import { endfieldProps } from '@/lib/edition/endfieldPages';

export const getServerSideProps: GetServerSideProps = async ({ res }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const [listed, props] = await Promise.all([
    readPageListing('endfield-operator-build'),
    endfieldProps(operatorBuildData),
  ]);
  if (!props) return { notFound: true };
  return { props: packPageProps({ ...props, data: packBuildData(props.data), listed }, ['operators', 'weapons']) };
};
