import { MAX_MISTAKES, Progress } from '@/lib/minigames/logic';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { GAMES_TEXT } from './strings';
import styles from '@/styles/games/minigames.module.css';

export default function RoundFeedback({ progress, notice }: { progress: Progress; notice: string }) {
  const text = useSiteText(GAMES_TEXT);
  return <div className={styles.feedback}>
    <p className={styles.muted}>{text('feedback.remaining', { count: MAX_MISTAKES - progress.wrong.length })}</p>
    {progress.wrong.length > 0 && <ul className={styles.wrong} aria-label={text('feedback.incorrect')}>{progress.wrong.map((name) => <li key={name} data-wrong=""><span data-wrong-mark="">✕</span> {name}</li>)}</ul>}
    <p className={styles.notice} role="status" aria-live="polite">{notice}</p>
  </div>;
}
