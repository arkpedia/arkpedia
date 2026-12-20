import { useState } from 'react';
import { usePageEdition, useEditionHref } from '@/lib/edition/pageEdition';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import TierListMaker from '@/components/community/TierListMaker';
import { withContentPage, withPageTransport } from '@/lib/content/server';
import { encodeMakerProps, restoreMakerProps } from '@/lib/tier-list/makerPageData';
import { makerEyebrow, type TierCatalogue, type TierGame } from '@/lib/tier-list/catalogue';
import { useTierListStrings } from '@/lib/tier-list/useMakerStrings';

interface Props { catalogue: TierCatalogue }

export default function TierListPage({ catalogue }: Props) {
  const T = useTierListStrings();
  const edition = usePageEdition(), pageHref = useEditionHref();
  const [game, setGame] = useState<TierGame>(edition);
  // Arkpedia Endfield's own page is in its colours already.
  const endfield = edition === 'arknights' && game === 'endfield';
  const { sub, description } = edition === 'endfield' ? { ...T, ...T.endfield } : T;
  return <>
    <PageMeta title={T.title} description={description} path={pageHref('/polls/tier-list')} />
    <PageHeader slim className={endfield ? 'endfield-poll' : undefined} eyebrow={makerEyebrow(T.eyebrow, game)} title={T.title} sub={sub} />
    <main className={endfield ? 'endfield-poll' : undefined} data-maker-theme="">
      <TierListMaker catalogue={catalogue} edition={edition} onGameChange={setGame} />
    </main>
  </>;
}

// The catalogue is compiled into the bundle (scripts/build/build-operator-search.ts), so the
// page still builds its props where a content release older than it has no page for it, and
// finalize fills any newer catalogue categories an older live release predates.
TierListPage.restorePageProps = restoreMakerProps;

export const getStaticProps = withPageTransport(withContentPage<Props>('/polls/tier-list', async () => {
  const { tierListCatalogue } = await import('@/lib/community/catalogues');
  return { props: { catalogue: await tierListCatalogue() } };
}, {
  bundledWhenUnpublished: true,
  finalize: async (props) => {
    const { completeTierCatalogue } = await import('@/lib/community/catalogues');
    return { ...props, catalogue: await completeTierCatalogue(props.catalogue) };
  },
}), encodeMakerProps);
