import { useState } from 'react';
import { usePageEdition, useEditionHref } from '@/lib/edition/pageEdition';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import ChartMaker from '@/components/community/ChartMaker';
import { withContentPage, withPageTransport } from '@/lib/content/server';
import { encodeMakerProps, restoreMakerProps } from '@/lib/tier-list/makerPageData';
import { makerEyebrow, type TierCatalogue, type TierGame } from '@/lib/tier-list/catalogue';
import { useChartStrings } from '@/lib/tier-list/useMakerStrings';

interface Props { catalogue: TierCatalogue }

export default function ChartMakerPage({ catalogue }: Props) {
  const C = useChartStrings();
  const edition = usePageEdition(), pageHref = useEditionHref();
  const [game, setGame] = useState<TierGame>(edition);
  // Arkpedia Endfield's own page is in its colours already.
  const endfield = edition === 'arknights' && game === 'endfield';
  const { sub, description } = edition === 'endfield' ? { ...C, ...C.endfield } : C;
  return <>
    <PageMeta title={C.title} description={description} path={pageHref('/polls/chart-maker')} />
    <PageHeader slim className={endfield ? 'endfield-poll' : undefined} eyebrow={makerEyebrow(C.eyebrow, game)} title={C.title} sub={sub} />
    <main className={endfield ? 'endfield-poll' : undefined} data-maker-theme="">
      <ChartMaker catalogue={catalogue} edition={edition} onGameChange={setGame} />
    </main>
  </>;
}

// The Tier List maker's catalogue (scripts/build/build-operator-search.ts), compiled into the
// bundle, so the page builds its props where a content release older than it has no page for it,
// and finalize fills any newer catalogue categories an older live release predates.
ChartMakerPage.restorePageProps = restoreMakerProps;

export const getStaticProps = withPageTransport(withContentPage<Props>('/polls/chart-maker', async () => {
  const { tierListCatalogue } = await import('@/lib/community/catalogues');
  return { props: { catalogue: await tierListCatalogue() } };
}, {
  bundledWhenUnpublished: true,
  finalize: async (props) => {
    const { completeTierCatalogue } = await import('@/lib/community/catalogues');
    return { ...props, catalogue: await completeTierCatalogue(props.catalogue) };
  },
}), encodeMakerProps);
