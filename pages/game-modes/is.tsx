import dynamic from 'next/dynamic';
import type { GetServerSideProps } from 'next';
import { readPageListing } from '@/lib/page-visibility/store';
import PageMeta from '@/components/layout/PageMeta';
import ModeMark from '@/components/stages/ModeMark';
import PageHeader from '@/components/ui/PageHeader';
import { loadRelease } from '@/lib/content/release';
import { readShippedTable } from '@/lib/content/shippedTable';
import stageTileLegend from '@/data/stage-tile-legend.json';
import { TEXT } from '@/components/is-planner/strings';
import { readThemes } from '@/lib/is-planner/readThemes';
import type { Theme } from '@/lib/is-planner/themes';

const Planner = dynamic(() => import('@/components/is-planner/Planner'), { ssr: false });

export default function IntegratedStrategies({ icons, tileLegend, listed, themes }: { listed: boolean; icons: Record<string, string>; tileLegend: unknown; themes: Theme[] }) {
  return <>
    <PageMeta title={TEXT.title} description={TEXT.description} path="/game-modes/is" noindex={!listed} />
    <PageHeader slim inlineTrail back={{ href: '/game-modes', label: TEXT.back }}
      eyebrow={<><ModeMark name="integrated-strategies.svg" className="head-mark" />{TEXT.eyebrow}</>}
      title={TEXT.title} />
    <main id="main"><Planner icons={icons} tileLegend={tileLegend} themes={themes} /></main>
  </>;
}

export const getServerSideProps: GetServerSideProps = async ({ res }) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const [release, listed, { operators }, themes] = await Promise.all([
    loadRelease(),
    readPageListing('is'),
    readShippedTable<{ operators: { name: string; icon: string }[] }>('account-catalogue.json'),
    readThemes(),
  ]);
  return { props: {
    listed, themes, tileLegend: stageTileLegend, icons: Object.fromEntries(operators.map(row => [row.name, row.icon])),
    // The stages and themes come from the live release, so their art must too: at this build's own
    // pins, IS7's maps, published after the build, were broken images (2026-12-22).
    ...(release && { __contentRelease: release.pageContext }),
  } };
};
