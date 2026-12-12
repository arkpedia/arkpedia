import { useRef, useMemo, useState } from 'react';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { resolveStageAnswer, searchStageAnswers, StageAnswer as Answer, StageSearchMode } from '@/lib/minigames/stageGuesser';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { GAMES_TEXT } from './strings';
import common from '@/styles/games/minigames.module.css';
import styles from '@/styles/games/stage-guesser.module.css';

export default function StageAnswer({ stages, onGuess, mode, onModeChange, onTypingChange }: { stages: Answer[]; onGuess: (slug: string) => void; mode: StageSearchMode; onTypingChange: (typing: boolean) => void; onModeChange: (mode: StageSearchMode) => void }) {
  const [input, setInput] = useState('');
  const text = useSiteText(GAMES_TEXT);
  const [notice, setNotice] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const suggestions = useMemo(() => searchStageAnswers(input, stages, mode), [input, stages, mode]);
  function choose(stage: Answer) {
    onGuess(stage.slug); setInput(''); setNotice(false);
    inputRef.current?.focus({ preventScroll: true });
  }
  return <form className={`${common.answerForm} ${styles.answerForm}`} data-guess-field onSubmit={(event) => {
    event.preventDefault();
    const stage = resolveStageAnswer(input, stages);
    if (stage) choose(stage);
    else setNotice(true);
  }}>
    <label htmlFor="stage-answer">{text(mode === 'connections' ? 'stage.answer.connections' : 'stage.answer.stages')}</label>
    {/* Focus bubbles in React: focusing the field is what starts the phone's typing
        view (the map, the field and the list fitted above the keyboard). */}
    <div className={styles.search} onFocus={() => onTypingChange(true)}>
      <SearchInput id="stage-answer" inputRef={inputRef} label={text(mode === 'connections' ? 'stage.answer.connections' : 'stage.answer.stages')}
        value={input} onChange={(value) => { setInput(value); setNotice(false); }}
        placeholder={text(mode === 'connections' ? 'stage.answer.connectionsPlaceholder' : 'stage.answer.stagesPlaceholder')}
        suggestions={suggestions} getKey={(stage) => stage.slug}
        renderSuggestion={(stage) => <span className={styles.stageOption}><strong>{stage.code}</strong><span>{stage.name}</span>{mode === 'connections' && <small>{stage.source}</small>}</span>}
        onPick={choose} suggestLabel={text('stage.answer.suggestions')} emptyText={text('stage.answer.none')} />
    </div>
    <button className="primary" type="submit" disabled={!input.trim()}>{text('stage.answer.guess')}</button>
    <details className={`${common.disclosure} ${styles.searchSettings}`}>
      <summary>{text('stage.answer.settings')}</summary>
      <div className={styles.searchModes}>
        <SegmentedControl label={text('stage.answer.search')} value={mode}
          options={[{ value: 'stages', label: text('stage.answer.modeStages') }, { value: 'connections', label: text('stage.answer.modeConnections') }]}
          onChange={(next) => { onModeChange(next); setNotice(false); }} />
        <p className={styles.searchHelp} id="stage-search-help">{text(mode === 'connections' ? 'stage.answer.connectionsHelp' : 'stage.answer.stagesHelp')}</p>
      </div>
    </details>
    {notice && <p className={common.notice} role="status">{text('stage.answer.notice')}</p>}
  </form>;
}
