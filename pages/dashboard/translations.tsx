import type { GetServerSideProps } from 'next';
import dynamic from 'next/dynamic';
import PageMeta from '@/components/layout/PageMeta';
import { dashboardEnv, dashboardMember } from '@/lib/dashboard/access';

const TranslationWorkspace = dynamic(() => import('@/components/dashboard/TranslationWorkspace'), { ssr: false });

export const getServerSideProps: GetServerSideProps = async ({ req, res }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (!await dashboardMember(dashboardEnv(), req.headers)) return { notFound: true };
  return { props: {} };
};

export default function TranslationsPage() {
  return <>
    <PageMeta title="Review translations" description="Review site and game text and reports." path="/dashboard/translations" />
    <TranslationWorkspace />
  </>;
}
