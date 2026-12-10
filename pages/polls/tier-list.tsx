import { useState } from 'react';
import type { GetStaticProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import TierListMaker from '@/components/community/TierListMaker';
import { withContentPage } from '@/lib/content/server';
import { makerEyebrow, type TierCatalogue, type TierGame } from '@/lib/tier-list/catalogue';
import { useTierListStrings } from '@/lib/tier-list/useMakerStrings';

interface Props { catalogue: TierCatalogue }

export default function TierListPage({ catalogue }: Props) {
  const T = useTierListStrings();
  const [game, setGame] = useState<TierGame>('arknights');
  const endfield = game === 'endfield';
  return <>
    <PageMeta title={T.title} description={T.description} path="/polls/tier-list" />
    <PageHeader slim className={endfield ? 'endfield-poll' : undefined} eyebrow={makerEyebrow(T.eyebrow, game)} title={T.title} sub={T.sub} />
    <main className={endfield ? 'endfield-poll' : undefined} data-maker-theme="">
      <TierListMaker catalogue={catalogue} onGameChange={setGame} />
    </main>
  </>;
}

// The catalogue is compiled into the bundle (scripts/build/build-operator-search.ts), so the
// page still builds its props where a content release older than it has no page for it, and
// finalize fills any newer catalogue categories an older live release predates.
export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>('/polls/tier-list', async () => {
  const { tierListCatalogue } = await import('@/lib/community/catalogues');
  return { props: { catalogue: await tierListCatalogue() } };
}, {
  bundledWhenUnpublished: true,
  finalize: async (props) => {
    const { completeTierCatalogue } = await import('@/lib/community/catalogues');
    return { ...props, catalogue: await completeTierCatalogue(props.catalogue) };
  },
});
