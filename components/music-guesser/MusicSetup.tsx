import { useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { normalizeTitle } from '@/lib/music-guesser/game';
import type { SongChoice } from '@/lib/music-guesser/game';
import { DEFAULT_MUSIC_SETTINGS, isGlobalGroup, MUSIC_CATEGORIES } from '@/lib/music-guesser/selection';
import type { MusicGroup, MusicSettings } from '@/lib/music-guesser/selection';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { useHeightFloor } from '@/components/ui/useHeightFloor';
import styles from '@/styles/games/song-guesser.module.css';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { MUSIC_GUESSER_TEXT } from './strings';

interface Props {
  songs: SongChoice[];
  groups: MusicGroup[];
  settings: MusicSettings;
  setSettings: Dispatch<SetStateAction<MusicSettings>>;
  asOf: string;
  count: number;
  ready: boolean;
  start: () => void;
}

/** Worded by id (components/music-guesser/strings.ts `start.<id>`). */
const CLIP_STARTS: MusicSettings['startPosition'][] = ['beginning', 'middle', 'random'];

export function MusicSetup({ songs, groups, settings, setSettings, asOf, count, ready, start }: Props) {
  const officialNames = useOfficialRecordNames();
  const text = useSiteText(MUSIC_GUESSER_TEXT);
  const [query, setQuery] = useState('');
  const searching = Boolean(query);
  /* Which categories the reader has flipped from their default (closed, or open while
     searching). Held here rather than in each category so that a collapse re-renders
     this component, where the height floor below re-measures: closing a long
     category from below took 435px (1440) / 571px (390) off the page and the browser
     clamped the reader up the screen. Starting or clearing a search resets it. */
  const [flipped, setFlipped] = useState<{ searching: boolean; kinds: Set<string> }>({ searching: false, kinds: new Set() });
  const isOpen = (kind: string) => searching !== (flipped.searching === searching && flipped.kinds.has(kind));
  const toggleCategory = (kind: string) => setFlipped((current) => {
    const kinds = new Set(current.searching === searching ? current.kinds : []);
    if (kinds.has(kind)) kinds.delete(kind); else kinds.add(kind);
    return { searching, kinds };
  });
  /* The search is the logical page: typing narrows the list to a few rows, and
     defending the old scroll position through that would be a screen of nothing. */
  const floor = useHeightFloor(query);
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const song of songs) for (const id of song.groupIds || []) {
      result.set(id, (result.get(id) || 0) + 1);
    }
    return result;
  }, [songs]);
  const musicGroups = groups.filter((group) => counts.has(group.id));
  const needle = normalizeTitle(query);
  const matches = (group: MusicGroup) => normalizeTitle(`${group.name} ${officialNames.eventName(group.name)} ${group.search || ''}`).includes(needle);
  const visible = musicGroups.filter(matches);
  const excluded = new Set(settings.excluded);
  const available = (group: MusicGroup) => settings.includeCn || isGlobalGroup(group, asOf);
  const selected = (group: MusicGroup) => available(group) && !excluded.has(group.id);
  function choose(ids: string[], enabled: boolean) {
    setSettings((current) => {
      const next = new Set(current.excluded);
      for (const id of ids) { if (enabled) next.delete(id); else next.add(id); }
      return { ...current, excluded: [...next] };
    });
  }
  function chooseOnlyResults() {
    setSettings((current) => {
      const next = new Set([...current.excluded, ...musicGroups.map((group) => group.id)]);
      for (const group of visible) next.delete(group.id);
      return { ...current, excluded: [...next] };
    });
  }

  return <div className={styles.setup}>
    <div className={styles.setupBar} aria-label={text('setup.roundSettings')}>
      <span className={styles.clipStartLabel} aria-hidden="true">{text('setup.clipStart')}</span>
      <SegmentedControl className={styles.clipStart} label={text('setup.clipStart')} value={settings.startPosition} options={CLIP_STARTS.map((value) => ({ value, label: text(`start.${value}`) }))}
        onChange={(startPosition) => setSettings((current) => ({ ...current, startPosition }))} />
      <label className="check"><input type="checkbox" checked={settings.includeCn}
        onChange={(event) => setSettings((current) => ({ ...current, includeCn: event.target.checked }))} />{text('setup.includeCn')}</label>
      <button type="button" className={`primary btn-sm ${styles.action}`} onClick={start} disabled={!ready || !count}>{text(!ready ? 'setup.loading' : count ? 'setup.start' : 'setup.selectToStart')}</button>
      <div className={styles.setupFooter}>
        <details className={`${styles.disclosure} ${styles.rules}`}><summary>{text('setup.howToPlay')}</summary><p>{text(`mode.${settings.mode}.help`)}</p><p>{text(`mode.${settings.mode}.cc`)}</p><p>{text('setup.clipRules')}</p></details>
        <button type="button" className="danger btn-sm" onClick={() => { setSettings({ ...DEFAULT_MUSIC_SETTINGS, excluded: [] }); setQuery(''); }}>{text('setup.reset')}</button>
      </div>
    </div>
    <section className={styles.configuration} aria-label={text('setup.selection')}>
      <div ref={floor.ref}>
        <SearchInput id="music-selection-search" label={text('setup.find')} value={query} onChange={setQuery} placeholder={text('setup.findPlaceholder')} />
        <div className={styles.selectionTools}>
          <button type="button" className="ghost btn-sm" onClick={() => choose(visible.map((group) => group.id), true)}>{text(query ? 'setup.selectResults' : 'setup.selectAll')}</button>
          <button type="button" className="ghost btn-sm" onClick={() => choose(visible.map((group) => group.id), false)}>{text(query ? 'setup.clearResults' : 'setup.clearAll')}</button>
          {query && <button type="button" className="ghost btn-sm" onClick={chooseOnlyResults} disabled={!visible.length}>{text('setup.onlyResults')}</button>}
        </div>
        {MUSIC_CATEGORIES.map((kind) => {
          const items = visible.filter((group) => group.kind === kind);
          if (!items.length) return null;
          const section = musicGroups.filter((group) => group.kind === kind);
          const selectable = section.filter(available);
          return <MusicCategory key={kind} kind={kind} label={text(`category.${kind}`)} selectAll={text(`category.${kind}.all`)} open={isOpen(kind)} onOpenChange={() => toggleCategory(kind)}
            selected={selectable.filter(selected).length} total={selectable.length} disabled={!selectable.length}
            onToggle={(enabled) => choose(section.map((group) => group.id), enabled)}>
              <div className={styles.groupChoices}>{items.map((group) => <label key={group.id} className={`check ${styles.groupChoice}`} data-disabled={!available(group)}>
                <input type="checkbox" aria-label={officialNames.eventName(group.name)} checked={selected(group)} disabled={!available(group)} onChange={(event) => choose([group.id], event.target.checked)} />
                <span>{officialNames.eventName(group.name)}<small>{text('setup.tracks', { count: counts.get(group.id) ?? 0 })}{!isGlobalGroup(group, asOf) && <em>{text('setup.cn')}</em>}</small></span>
              </label>)}</div>
          </MusicCategory>;
        })}
        {!visible.length && <div className={styles.noMatches} role="status">
          <p>{text('setup.noMatches', { query })}</p>
          <button type="button" className="ghost btn-sm" onClick={() => setQuery('')}>{text('setup.clearSearch')}</button>
        </div>}
        {floor.spacer}
      </div>
    </section>

  </div>;
}


function MusicCategory({ kind, label, selectAll, open, onOpenChange, selected, total, disabled, onToggle, children }: {
  kind: string; label: string; selectAll: string; open: boolean; onOpenChange: () => void; selected: number; total: number; disabled: boolean;
  onToggle: (enabled: boolean) => void; children: ReactNode;
}) {
  const checkbox = useRef<HTMLInputElement>(null);
  const mixed = selected > 0 && selected < total;
  useEffect(() => { if (checkbox.current) checkbox.current.indeterminate = mixed; }, [mixed]);
  return <section className={styles.musicCategory}>
    <div className={styles.categoryHeader}>
      <label className={`check ${styles.categoryCheck}`}>
        <input ref={checkbox} type="checkbox" aria-label={selectAll} checked={total > 0 && selected === total} disabled={disabled} onChange={(event) => onToggle(event.target.checked)} />
      </label>
      <button type="button" className={`btn-bare ${styles.categoryToggle}`} aria-expanded={open} aria-controls={`music-category-${kind}`} onClick={onOpenChange}>
        <strong>{label}</strong><span>{selected} / {total}</span><span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
    </div>
    <div id={`music-category-${kind}`} className={styles.categoryBody} hidden={!open}>{children}</div>
  </section>;
}
