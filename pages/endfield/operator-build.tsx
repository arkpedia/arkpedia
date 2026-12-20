import { useMemo } from 'react';
import OperatorBuild from '@/endfield/views/OperatorBuild';
import { operatorBuildData, type OperatorBuildProps } from '@/endfield/lib/pageData';
import type { GetServerSideProps } from 'next';
import { packPageProps } from '@/lib/content/pageRows';
import { packBuildData, unpackBuildData } from '@/lib/edition/endfieldBuildPage';
import { readPageListing } from '@/lib/page-visibility/store';
import { endfieldProps } from '@/lib/edition/endfieldPages';

type PageProps = Omit<OperatorBuildProps, 'data'> & { listed: boolean; data: ReturnType<typeof packBuildData> };

export default function OperatorBuildPage({ data, ...props }: PageProps) {
  const build = useMemo(() => unpackBuildData(data), [data]);
  return <OperatorBuild {...props} data={build} />;
}

export const getServerSideProps: GetServerSideProps = async ({ res }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const [listed, props] = await Promise.all([
    readPageListing('endfield-operator-build'),
    endfieldProps(operatorBuildData),
  ]);
  if (!props) return { notFound: true };
  return { props: packPageProps({ ...props, data: packBuildData(props.data), listed }, ['operators', 'weapons']) };
};
