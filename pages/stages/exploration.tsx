import { withContentPage } from '@/lib/content/server';
import PageMeta from '@/components/layout/PageMeta';
import { GetStaticProps } from 'next';
import Image from '@/components/content/ContentImage';
import Link from 'next/link';
import Rail from '@/components/ui/Rail';
import ModeMark from '@/components/stages/ModeMark';
import TerminalNav from '@/components/stages/TerminalNav';
import PageHeader from '@/components/ui/PageHeader';
import { getModeCardsOfKind } from '@/lib/stages/terminal';
import { StageModeCard } from '@/lib/stages/stageTypes';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';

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
  return (
    <>
      <PageMeta title="Long-Term Exploration" description="The Arknights long-term exploration modes and their current seasons." path="/stages/exploration" />
      <PageHeader
        slim
        eyebrow={<><ModeMark name="integrated-strategies.svg" className="head-mark" />Rhodes Island // Permanent modes</>}
        title="Long-Term Exploration"
        sub={<>
          The two modes that are always open: every Integrated Strategies theme, and every
          season of Reclamation Algorithm.
        </>}
      />
      <TerminalNav current="exploration" />

      <main className="terminal-scene">
        <Mode label="Integrated Strategies" cards={is} />
        <Mode label="Reclamation Algorithm" cards={ra} />
      </main>
    </>
  );
}

function Mode({ label, cards }: { label: string; cards: StageModeCard[] }) {
  const officialNames = useOfficialRecordNames();
  if (!cards.length) return null;
  const [latest, ...rest] = cards;
  return (
    <section className="explore-mode op-section">
      <h2 className="score-block-title">{label}</h2>

      {/* The newest theme at the size the game gives it, the rest as a rail under it.
          Which is what the game's own "View all Themes" leads to. */}
      <Link prefetch={false} href={`/stages/content/${latest.id}`} scroll={false} className="explore-hero">
        <span className="explore-hero-art">
          {latest.art
            ? <Image src={latest.art} alt="" fill sizes="(max-width: 900px) 100vw, 1000px" />
            : <span className="terminal-row-art-none" />}
        </span>
        <span className="explore-hero-text">
          <span className="explore-hero-kind">{latest.label || 'Current'}</span>
          <span className="explore-hero-name">{officialNames.eventName(latest.name)}</span>
          <span className="explore-hero-meta">{latest.count} stages</span>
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
                <span className="score-node-name">{officialNames.eventName(card.name)}</span>
              </span>
              <span className="score-node-meta">{card.count} stages</span>
            </Link>
          ))}
        </Rail>
      )}
    </section>
  );
}

export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>("/stages/exploration", async () => ({
  props: {
    is: getModeCardsOfKind('integrated_strategies'),
    ra: getModeCardsOfKind('reclamation'),
  },
}));
