import { moveButtonFocus } from '@/lib/ui/moveButtonFocus';
import { ContentImg } from '@/components/content/ContentImage';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import styles from './OperatorShortcuts.module.css';

interface Choice { id: string; name: string; icon?: string | null }

/** One widely owned operator from each of six classes, so any of them is a fair place to start
 *  and the six look different from each other. One a tool does not offer is left out. */
const STARTERS = ['Texas the Omertosa', 'Młynar', 'Saria', 'Exusiai', 'Eyjafjalla', 'Bagpipe'];

/**
 * Six portraits to start from in a tool's empty state, instead of a blank panel under a search
 * box. Each tool passes the records it supports and its usual pick; `keyboard` says the press
 * came from a key, so the tool can send focus on without raising a phone's keyboard.
 */
export default function OperatorShortcuts({ choices, label, pick }: {
  choices: readonly Choice[];
  label: string;
  pick: (id: string, keyboard: boolean) => void;
}) {
  const names = useOfficialRecordNames();
  const shown = STARTERS.flatMap(name => choices.find(choice => choice.name === name && choice.icon) ?? []);
  if (!shown.length) return null;
  return <div className={styles.starters} role="group" aria-label={label} onKeyDown={moveButtonFocus}>
    {shown.map(choice => <button key={choice.id} type="button" className="btn-bare pick-card" onClick={event => pick(choice.id, event.detail === 0)}>
      <ContentImg src={choice.icon!} alt="" width={80} height={80} />
      <span>{names.operatorName(choice.name)}</span>
    </button>)}
  </div>;
}
