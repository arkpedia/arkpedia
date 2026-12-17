import { withContentPage } from '@/lib/content/server';
import PageMeta from '@/components/layout/PageMeta';
import type { GetStaticProps } from 'next';
import Image from '@/components/content/ContentImage';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import GameLinks, { GamesEyebrow } from '@/components/minigames/GameLinks';
import PageHeader from '@/components/ui/PageHeader';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { useHeightFloor } from '@/components/ui/useHeightFloor';
import OperatorAnswer from '@/components/minigames/OperatorAnswer';
import RoundFeedback from '@/components/minigames/RoundFeedback';
import { getRecruitmentGameData } from '@/lib/minigames/recruitmentData';
import { rarityFromIconPath } from '@/lib/operators/operatorIcon';
import { newProgress, pickNext, submitAnswer } from '@/lib/minigames/logic';
import type { RecruitmentGameOperator, RecruitmentQuestion } from '@/lib/minigames/recruitmentLogic';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { GAMES_TEXT } from '@/components/minigames/strings';
import styles from '@/styles/games/minigames.module.css';

interface Props { operators: RecruitmentGameOperator[]; questions: RecruitmentQuestion[] }
/** The round heading's wordings, all laid out so the tallest holds the height. */
const ROUND_TITLES = ['playing', 'won', 'revealed'] as const;
/** What the round last said, worded when shown: the guessed operator's name where it has one. */
type RecruitmentNotice = { key: 'round.alreadyTried' | 'recruitment.allFound' | 'recruitment.revealed' } | { key: 'recruitment.match' | 'recruitment.noMatch'; name: string };
const titleFor = (status: string) => (status === 'playing' || status === 'won' ? status : 'revealed');

export default function RecruitmentGame({ operators, questions }: Props) {
  const text = useSiteText(GAMES_TEXT);
  const [question, setQuestion] = useState<RecruitmentQuestion | null>(null);
  const [progress, setProgress] = useState(newProgress);
  const [notice, setNotice] = useState<RecruitmentNotice | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [roundNumber, setRoundNumber] = useState(0);
  const roundRef = useRef<HTMLElement>(null);
  const started = useRef(false);
  const roster = useMemo(() => new Map(operators.map((operator) => [operator.name, operator])), [operators]);
  /* The operator the reader's last guess found, which settles into its slot (motion.css, U7).
     Off once that has played: the reveal reorders the tiles, and a tile moved with the mark
     still on would settle again. */
  const [justFound, setJustFound] = useState<string | null>(null);
  useEffect(() => {
    if (!justFound) return;
    const timer = window.setTimeout(() => setJustFound(null), 300);
    return () => window.clearTimeout(timer);
  }, [justFound]);
  const playing = progress.status === 'playing';
  /* Revealing swaps the answer field and feedback (taller) for one line of result, so
     a reader at the bottom of the round was clamped up 100-160px every reveal; and a
     new combination can have fewer answers than the last, so "Next combination" could
     do the same. One floor for the whole game, not one per question: keyed per
     question it released its reserve at every "Next" and the page dropped 66px under
     a reader at 390, measured. The reserve still melts as the reader scrolls up. */
  const roundFloor = useHeightFloor('recruitment-rounds');
  useEffect(() => {
    if (roundNumber < 2) return;
    roundRef.current?.focus({ preventScroll: true });
  }, [roundNumber]);
  const startRound = useCallback(() => {
    const next = pickNext(questions, recent, (entry) => entry.id);
    if (!next) return;
    setQuestion(next); setProgress(newProgress()); setNotice(null); setJustFound(null);
    setRecent((current) => [...current, next.id].slice(-30));
    setRoundNumber((current) => current + 1);
  }, [questions, recent]);
  useEffect(() => {
    if (started.current || !questions.length) return;
    started.current = true;
    startRound();
  }, [questions.length, startRound]);
  function guess(name: string) {
    if (!question) return;
    const next = submitAnswer(progress, name, question.answers);
    const added = next.found.find((found) => !progress.found.includes(found));
    if (added && !reducedMotion()) setJustFound(added);
    setProgress(next);
    setNotice(next === progress ? { key: 'round.alreadyTried' } : next.status === 'won' ? { key: 'recruitment.allFound' } : { key: next.found.includes(name) ? 'recruitment.match' : 'recruitment.noMatch', name });
  }
  const noticeText = !notice ? '' : 'name' in notice ? text(notice.key, { name: notice.name }) : text(notice.key);
  const shownAnswers = question ? playing ? progress.found : question.answers : [];
  return <>
    <PageMeta title={text('game.recruitment.name')} description={text('recruitment.description')} path="/games/recruitment-guesser" />
    <PageHeader eyebrow={<GamesEyebrow />} title={text('game.recruitment.name')} sub={text('recruitment.sub')} actions={<GameLinks />} />
    <main className={styles.page}>
      {!question ? <p className={styles.muted} role="status">{text(questions.length ? 'recruitment.preparing' : 'recruitment.none')}</p> : <div ref={roundFloor.ref}><section className={`op-section ${styles.round}`} ref={roundRef} tabIndex={-1} aria-label={text('recruitment.challenge')}>
        <div className={styles.roundTop}><h2 className={styles.roundTitle}>{ROUND_TITLES.map((status) => <span key={status} data-title-state={status} data-off={status !== titleFor(progress.status) || undefined}>{status === 'won' ? <span data-verdict-stamp="">{text(`recruitment.title.${status}`)}</span> : text(`recruitment.title.${status}`)}</span>)}</h2><span>{text('recruitment.round', { number: roundNumber, found: progress.found.length, total: question.answers.length })}</span></div>
        <details className={`${styles.disclosure} ${styles.rules}`}><summary>{text('recruitment.which')}</summary><p>{text('recruitment.rule1')}</p><p>{text('recruitment.rule2')}</p></details>
        <div className={styles.tags} aria-label={text('recruitment.tags')}>{question.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
        <ul className={styles.results} aria-label={text('recruitment.matching')}>
          {shownAnswers.map((name) => {
            const operator = roster.get(name)!;
            /* From the icon's folder: the published props carry the icon, not the rarity. */
            const stars = rarityFromIconPath(operator.icon);
            const rarity = stars === null ? null : rarityLevel(stars);
            return <li key={name} className={styles.result} data-found={progress.found.includes(name)} data-found-in={name === justFound || undefined}><Image className={rarity ? `tier-${rarity}` : undefined} src={operator.icon} alt="" width={54} height={54} /><div><strong>{name}</strong><small>{rarity && <><Rarity n={rarity} /> · </>}{text(progress.found.includes(name) ? 'recruitment.found' : 'recruitment.notFound')}</small></div></li>;
          })}
          {playing && Array.from({ length: question.answers.length - progress.found.length }, (_, i) => <li key={`empty-${i}`} className={`${styles.result} ${styles.emptySlot}`}>{text('recruitment.toFind')}</li>)}
        </ul>
        {playing ? <>
          <OperatorAnswer key={roundNumber} operators={operators} onGuess={guess} />
          <RoundFeedback progress={progress} notice={noticeText} />
          <div className={styles.actions}><button type="button" className="ghost" onClick={() => { setProgress({ ...progress, status: 'revealed' }); setNotice({ key: 'recruitment.revealed' }); }}>{text('recruitment.reveal')}</button></div>
        </> : <>
          <p className={styles.muted} role="status" data-round-verdict={progress.status === 'won' ? 'won' : progress.status === 'lost' ? 'lost' : 'revealed'}>{text(progress.status === 'won' ? 'recruitment.wonText' : progress.status === 'lost' ? 'recruitment.lostText' : 'recruitment.revealedText')}</p>
          <div className={styles.actions}><button type="button" className="primary" onClick={startRound}>{text('recruitment.next')}</button><Link href="/recruitment" prefetch={false} className="btn">{text('recruitment.calculator')}</Link></div>
        </>}
      </section>{roundFloor.spacer}</div>}
    </main>
  </>;
}
export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>("/games/recruitment-guesser", async () => ({ props: getRecruitmentGameData() }));
