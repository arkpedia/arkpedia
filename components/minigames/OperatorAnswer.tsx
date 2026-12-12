import { useMemo, useRef, useState } from 'react';
import SearchInput from '@/components/ui/SearchInput';
import { GameOperator, resolveOperator } from '@/lib/minigames/logic';
import { matchesSearch, searchRelevance } from '@/lib/search/searchNormalize';
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { GAMES_TEXT } from './strings';
import styles from '@/styles/games/minigames.module.css';

export default function OperatorAnswer({ operators, onGuess }: { operators: GameOperator[]; onGuess: (name: string) => void }) {
  const [input, setInput] = useState('');
  const text = useSiteText(GAMES_TEXT);
  const [notice, setNotice] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  /* On a phone the field sits low in the round and the keyboard covers anything
     drawn under it, so the list opens upward there. */
  const phone = useMediaQuery('(max-width: 480px)');
  const suggestions = useMemo(() => input.trim() ? operators.filter((op) =>
    matchesSearch(op.name, input.trim()) || op.aliases.some((alias) => matchesSearch(alias, input.trim()))
  ).sort((a, b) => searchRelevance(a.name, input.trim()) - searchRelevance(b.name, input.trim()) || a.name.localeCompare(b.name)).slice(0, 8) : [], [input, operators]);
  function choose(operator: GameOperator) {
    onGuess(operator.name); setInput(''); setNotice(false);
    if (window.matchMedia('(min-width: 801px)').matches) inputRef.current?.focus({ preventScroll: true });
  }
  return <form className={styles.answerForm} data-guess-field onSubmit={(event) => {
    event.preventDefault();
    const operator = resolveOperator(input, operators);
    if (operator) choose(operator);
    else setNotice(true);
  }}>
    <label htmlFor="minigame-answer">{text('answer.label')}</label>
    <div className={styles.answerRow}>
      <SearchInput id="minigame-answer" inputRef={inputRef} label={text('answer.label')} value={input}
        onChange={(value) => { setInput(value); setNotice(false); }} placeholder={text('answer.placeholder')}
        suggestions={suggestions} getKey={(operator) => operator.name} renderSuggestion={(operator) => operator.name}
        onPick={choose} suggestLabel={text('answer.suggestions')} upward={phone} />
      <button className="primary btn-sm" type="submit" disabled={!input.trim()}>{text('answer.guess')}</button>
    </div>
    {notice && <p className={styles.notice} role="status">{text('answer.notice')}</p>}
  </form>;
}
