export { default } from '@/endfield/views/OperatorBuild';
import { operatorBuildData } from '@/endfield/lib/pageData';
import type { GetServerSideProps } from 'next';
import { plannerAccess } from '@/lib/page-visibility/plannerAccess';
import { endfieldProps } from '@/lib/edition/endfieldPages';

export const getServerSideProps: GetServerSideProps = async ({ res }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const access = await plannerAccess('endfield-operator-build');
  if (access === 'closed') return { notFound: true };
  const props = await endfieldProps(operatorBuildData);
  return props ? { props: { ...props, review: access === 'review' } } : { notFound: true };
};
