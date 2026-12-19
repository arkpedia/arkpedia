import { withContentPage } from '@/lib/content/server';
import PageMeta from '@/components/layout/PageMeta';
import { GetStaticProps } from 'next';
import StageModeBrowser from '@/components/stages/StageModeBrowser';
import TerminalNav from '@/components/stages/TerminalNav';
import PageHeader from '@/components/ui/PageHeader';
import { getModeCounts, getStageModeCards } from '@/lib/stages/stageContents';
import { StageModeCard } from '@/lib/stages/stageTypes';
import { STAGES_TEXT } from '@/components/stages/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';

interface Props {
  cards: StageModeCard[];
  counts: Record<string, number>;
  /** The build's clock, in unix seconds. */
  now: number;
}

export default function AllOperationsPage({ cards, counts, now }: Props) {
  const t = useSiteText(STAGES_TEXT);
  return (
    <>
      <PageMeta title={t('all.title')} description={t('all.description')} path="/stages/all" />

      <PageHeader
        slim
        eyebrow={t('all.eyebrow')}
        title={t('all.heading')}
        sub={<>{t('all.sub')}</>}
      />
      <TerminalNav current="all" />

      <main className="terminal-scene">
        <StageModeBrowser cards={cards} counts={counts} now={now} />
      </main>
    </>
  );
}

export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>("/stages/all", async () => {
  const cards = await getStageModeCards();
  // `now` is the request's, from contentPageClock (lib/content/pageClock.ts).
  return { props: { cards, counts: getModeCounts(cards) } };
});
