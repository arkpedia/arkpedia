import dynamic from 'next/dynamic';
import type { GetServerSideProps } from 'next';
import { plannerAccess } from '@/lib/page-visibility/plannerAccess';
import PageMeta from '@/components/layout/PageMeta';
import ModeMark from '@/components/stages/ModeMark';
import PageHeader from '@/components/ui/PageHeader';
import { readShippedTable } from '@/lib/content/shippedTable';
import stageTileLegend from '@/data/stage-tile-legend.json';
import { TEXT } from '@/components/is-planner/strings';

const Planner = dynamic(() => import('@/components/is-planner/Planner'), { ssr: false });

export default function IntegratedStrategies({ icons, tileLegend, review }: { review: boolean; icons: Record<string, string>; tileLegend: unknown }) {
  return <>
    <PageMeta title={TEXT.title} description={TEXT.description} path="/game-modes/is" noindex={review} />
    <PageHeader slim inlineTrail back={{ href: '/game-modes', label: TEXT.back }}
      eyebrow={<><ModeMark name="integrated-strategies.svg" className="head-mark" />{TEXT.eyebrow}</>}
      title={TEXT.title} />
    <main id="main"><Planner icons={icons} tileLegend={tileLegend} /></main>
  </>;
}

export const getServerSideProps: GetServerSideProps = async ({ res }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const access = await plannerAccess('is');
  if (access === 'closed') return { notFound: true };
  const { operators } = await readShippedTable<{ operators: { name: string; icon: string }[] }>('account-catalogue.json');
  return { props: { review: access === 'review', tileLegend: stageTileLegend, icons: Object.fromEntries(operators.map(row => [row.name, row.icon])) } };
};
