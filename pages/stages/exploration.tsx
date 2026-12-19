import { withContentPage } from '@/lib/content/server';
import PageMeta from '@/components/layout/PageMeta';
import { GetStaticProps } from 'next';
import Image from '@/components/content/ContentImage';
import Link from 'next/link';
import Rail from '@/components/ui/Rail';
import ModeMark from '@/components/stages/ModeMark';
import TerminalNav from '@/components/stages/TerminalNav';
import PageHeader from '@/components/ui/PageHeader';
import { getStageModeCards } from '@/lib/stages/stageContents';
import { StageModeCard } from '@/lib/stages/stageTypes';
import { useOfficialContentNames } from '@/lib/i18n/useOfficialStageText';
import { useStageText } from '@/components/stages/useStageText';

/**
 * Long-Term Exploration: the two modes that never close.
 *
 * The game gives this section two enormous art cards and a way into every theme
 * behind them. Every theme IS here rather than behind a second press, because unlike
 * the game we are not showing a live account -- a reader looking for IS2 wants to
 * see that it exists.
 */
interface Props {
  is: StageModeCard[];
  ra: StageModeCard[];
}

export default function ExplorationPage({ is, ra }: Props) {
  const { t } = useStageText();
  return (
    <>
      <PageMeta title={t('explore.title')} description={t('explore.description')} path="/stages/exploration" />
      <PageHeader
        slim
        eyebrow={<><ModeMark name="integrated-strategies.svg" className="head-mark" />{t('explore.eyebrow')}</>}
        title={t('explore.heading')}
        sub={<>{t('explore.sub')}</>}
      />
      <TerminalNav current="exploration" />

      <main className="terminal-scene">
        <Mode kind="integrated_strategies" cards={is} />
        <Mode kind="reclamation" cards={ra} />
      </main>
    </>
  );
}

function Mode({ kind, cards }: { kind: string; cards: StageModeCard[] }) {
  const contentName = useOfficialContentNames();
  const words = useStageText();
  const { t } = words;
  if (!cards.length) return null;
  const [latest, ...rest] = cards;
  return (
    <section className="explore-mode op-section">
      <h2 className="score-block-title">{words.mode(kind)}</h2>

      {/* The newest theme at the size the game gives it, the rest as a rail under it.
          Which is what the game's own "View all Themes" leads to. */}
      <Link prefetch={false} href={`/stages/content/${latest.id}`} scroll={false} className="explore-hero">
        <span className="explore-hero-art">
          {latest.art
            ? <Image src={latest.art} alt="" fill sizes="(max-width: 900px) 100vw, 1000px" />
            : <span className="terminal-row-art-none" />}
        </span>
        <span className="explore-hero-text">
          <span className="explore-hero-name" lang={contentName(latest.id, latest.name).lang}>{contentName(latest.id, latest.name).name}</span>
          <span className="explore-hero-meta">{latest.label ? t('meta.code', { code: latest.label }) : ''}{t('count.stage', { count: latest.count })}</span>
        </span>
      </Link>

      {rest.length > 0 && (
        <Rail className="score-rail explore-rail">
          {rest.map((card) => (
            <Link prefetch={false} key={card.id} href={`/stages/content/${card.id}`} scroll={false} className="score-node">
              <span className="score-node-pin" aria-hidden="true" />
              <span className="score-node-art">
                {card.art
                  ? <Image src={card.art} alt="" fill sizes="(max-width: 700px) 55vw, 240px" />
                  : <span className="score-node-art-none">{card.label || '--'}</span>}
              </span>
              <span className="score-node-foot">
                {card.label && <span className="score-node-code">{card.label}</span>}
                <span className="score-node-name" lang={contentName(card.id, card.name).lang}>{contentName(card.id, card.name).name}</span>
              </span>
              <span className="score-node-meta">{t('count.stage', { count: card.count })}</span>
            </Link>
          ))}
        </Rail>
      )}
    </section>
  );
}

export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>("/stages/exploration", async () => {
  const cards = await getStageModeCards();
  return { props: {
    is: cards.filter(card => card.kind === 'integrated_strategies'),
    ra: cards.filter(card => card.kind === 'reclamation'),
  } };
});
