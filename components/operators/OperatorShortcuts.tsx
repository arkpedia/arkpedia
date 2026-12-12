import { moveButtonFocus } from '@/lib/ui/moveButtonFocus';
import { ContentImg } from '@/components/content/ContentImage';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import styles from './OperatorShortcuts.module.css';

type Choice = { id: string; name: string; icon?: string | null };

/** A few real starting points when the reader hasn't picked anyone yet.
 * Each tool supplies only its own supported records and its usual pick action. */
export default function OperatorShortcuts({ choices, label, pick }: {
  choices: Choice[];
  label: string;
  pick: (id: string, keyboard: boolean) => void;
}) {
  const names = useOfficialRecordNames();
  const shown = choices.filter(choice => choice.icon).slice(0, 6);
  if (!shown.length) return null;
  return (
    <div className={styles.starters} onKeyDown={moveButtonFocus} role="group" aria-label={label}>
      {shown.map(choice => (
        <button key={choice.id} type="button" className="btn-bare pick-card" onClick={event => pick(choice.id, event.detail === 0)}>
          <ContentImg src={choice.icon!} alt="" width={80} height={80} />
          <span>{names.operatorName(choice.name)}</span>
        </button>
      ))}
    </div>
  );
}
