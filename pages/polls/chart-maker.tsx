import { useState } from 'react';
import type { GetStaticProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import ChartMaker from '@/components/community/ChartMaker';
import { withContentPage } from '@/lib/content/server';
import { makerEyebrow, type TierCatalogue, type TierGame } from '@/lib/tier-list/catalogue';
import { useChartStrings } from '@/lib/tier-list/useMakerStrings';

interface Props { catalogue: TierCatalogue }

export default function ChartMakerPage({ catalogue }: Props) {
  const C = useChartStrings();
  const [game, setGame] = useState<TierGame>('arknights');
  const endfield = game === 'endfield';
  return <>
    <PageMeta title={C.title} description={C.description} path="/polls/chart-maker" />
    <PageHeader slim className={endfield ? 'endfield-poll' : undefined} eyebrow={makerEyebrow(C.eyebrow, game)} title={C.title} sub={C.sub} />
    <main className={endfield ? 'endfield-poll' : undefined} data-maker-theme="">
      <ChartMaker catalogue={catalogue} onGameChange={setGame} />
    </main>
  </>;
}

// The Tier List maker's catalogue (scripts/build/build-operator-search.ts), compiled into the
// bundle, so the page builds its props where a content release older than it has no page for it,
// and finalize fills any newer catalogue categories an older live release predates.
export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>('/polls/chart-maker', async () => {
  const { tierListCatalogue } = await import('@/lib/community/catalogues');
  return { props: { catalogue: await tierListCatalogue() } };
}, {
  bundledWhenUnpublished: true,
  finalize: async (props) => {
    const { completeTierCatalogue } = await import('@/lib/community/catalogues');
    return { ...props, catalogue: await completeTierCatalogue(props.catalogue) };
  },
});
