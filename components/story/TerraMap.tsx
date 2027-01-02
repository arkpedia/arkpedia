import StoryNav from './StoryNav';
import StoryTools, { type Tools } from './StoryTools';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import InfoPopover from '@/components/ui/InfoPopover';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useTerraSettings } from './useTerraSettings';
import { TerraSounds, useTerraSounds } from './useTerraSounds';
import { useOfficialStoryTitles } from '@/lib/story/useOfficialStoryTitles';
import { useRecordEditorialText } from '@/lib/i18n/useRecordEditorialText';
import { storyMapLabelId } from '@/lib/i18n/recordEditorialText';
import type { StoryMap } from '@/lib/story/storyMap';
import type { StoryLibraryEntry } from '@/lib/story/storyLibrary';
import { buildTerraGraph, standaloneStory, type TerraArc, type TerraNode } from '@/lib/story/terraGraph';
import { resumeStory } from '@/lib/story/terraNavigation';
import { scenePlace, terraSearchKey, TERRA_SITES, TERRA_LABELS, TERRA_LIBRARY_PLACES, TERRA_PLACES, TERRA_SITE_NAMES, TERRA_STORY_SITES } from '@/lib/story/terraAtlas';
import { storyLinkProps, type ChapterOpener } from './StoryMapView';
import { useStoryWords } from './useStoryWords';
import { TerraLayers } from './TerraLayers';
import { useTerraLayers } from './useTerraLayers';
import { TerraScene } from './TerraScene';
import styles from './TerraMap.module.css';

interface Props extends Tools {
  map: StoryMap; library: ReadonlyMap<string, StoryLibraryEntry>; chapters: ChapterOpener; chapter: string;
  place: string; setPlace: (id: string) => void;
  point: string; setPoint: (id: string) => void;
  warning: ReactNode; onList: () => void;
}

const paths = {
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  back: 'M20 12H4m7-7-7 7 7 7',
  read: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
};
function Icon({ name }: { name: keyof typeof paths }) {
  return <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true"><path d={paths[name]} /></svg>;
}

const keyOf = (n: TerraNode) => n.link?.story || n.id;
const compactName = (a: TerraArc) => a.id === 'ursus' ? 'Ursus' : a.name.split('(')[0].trim();

export default function TerraMap({ map, library, chapters, chapter, place, setPlace, point, setPoint, warning, onList, ...menu }: Props) {
  const control = useTerraSettings();
  const [intro, setIntro] = useState(false);
  const [replay, setReplay] = useState(0);
  const motion = control.visible && !chapter && control.budget.accents > 0;
  const sounds = useTerraSounds(motion);
  const { t, progress } = useStoryWords();
  const official = useOfficialStoryTitles();
  const names = useOfficialRecordNames();
  const record = useRecordEditorialText('record-story-map');
  const label = (value: string) => record(storyMapLabelId(value), 'text', value).text;
  const graph = useMemo(() => buildTerraGraph(map), [map]);
  const { arcs, nodes, edges } = graph;
  const extras = useMemo(() => Object.keys(TERRA_LIBRARY_PLACES).flatMap(id => {
    const entry = library.get(id);
    if (!entry || !TERRA_STORY_SITES[id] || !chapters.has(id) || nodes.some(n => n.link?.story === id)) return [];
    return [{ ...entry, title: official.group(id) || (official.explicitLanguage ? entry.title : names.eventName(entry.title)) }];
  }), [library, chapters, nodes, official, names]);
  const layers = useTerraLayers({ nodes, extras, library, chapters });
  const [recenter, setRecenter] = useState(0);
  const [search, setSearch] = useState('');
  const [finding, setFinding] = useState(false);
  const searchButton = useRef<HTMLButtonElement>(null);
  const home = useRef<(() => void) | null>(null);
  const [lastChapter, setLastChapter] = useState('');
  const [recent, setRecent] = useState('');
  const linked = chapter ? nodes.find(n => n.link?.story === chapter) : undefined;
  useEffect(() => {
    if (linked) setLastChapter(keyOf(linked));
    if (chapter) setRecent(chapter);
  }, [linked, chapter]);
  // Existing links can name a board picture that has since gained a reader ID.
  const selection = lastChapter || point;
  const selected = linked ?? nodes.find(n => n.id === selection || n.link?.story === selection || chapters.manga.get(n.id)?.comic.id === selection);
  // Direct chapter links still open the picker first. Selecting its map
  // shortcut should frame only this story, without inventing connections.
  const recentExtra = !chapter && !selected ? extras.find(entry => entry.id === recent) : undefined;
  const extra = !selected ? extras.find(entry => entry.id === point) : undefined;
  const single = useMemo(() => extra && standaloneStory(extra), [extra]);
  const active = selected ?? single?.nodes[0] ?? nodes[0];
  const arc = single ?? arcs.find(a => a.id === active.arcId)!;
  const comic = extra ? undefined : chapters.manga.get(active.id);
  const link = active.link;
  const status = comic?.status ?? chapters.progress?.(link?.story);
  const started = status?.kind === 'unread' && chapters.bookmarks.has(link?.story ?? '');
  const title = useCallback((n: TerraNode) => chapters.manga.get(n.id)?.title.text ||
    (n.link?.story && official.group(n.link.story)) ||
    (n.link?.story && official.explicitLanguage ? n.title : names.eventName(n.title)), [chapters.manga, official, names]);
  const arcLabel = (a: TerraArc) => names.faction(compactName(a)) ?? label(compactName(a));
  const placeName = (n: TerraNode) => {
    const place = scenePlace(keyOf(n), n.arcId);
    const value = TERRA_LABELS[place];
    return value ? names.faction(value) ?? value : arcLabel(arcs.find(a => a.id === n.arcId)!);
  };
  const selectStory = (id: string) => {
    if (place) setPlace('');
    setRecent('');
    setLastChapter('');
    setPoint(id);
  };
  const choose = (node?: TerraNode) => selectStory(node ? chapters.manga.get(node.id)?.comic.id ?? keyOf(node) : '');
  const enter = (a: TerraArc, start: TerraNode) => choose(resumeStory(a, start, edges, node => {
    const book = chapters.manga.get(node.id);
    if (book) return book.state;
    const id = node.link?.story;
    if (!id || !chapters.has(id)) return;
    const status = chapters.progress?.(id)?.kind;
    return status === 'unread' && chapters.bookmarks.has(id) ? 'partial' : status;
  }));
  const needle = terraSearchKey(search);
  const extraPlace = (entry: StoryLibraryEntry) => {
    const value = TERRA_LABELS[TERRA_LIBRARY_PLACES[entry.id]];
    return names.faction(value) ?? value;
  };
  const matches = needle ? [...nodes, ...extras].filter(n => {
    const id = 'arcId' in n ? keyOf(n) : n.id;
    const terms = [n.title, id, TERRA_LABELS[TERRA_PLACES[id]], TERRA_STORY_SITES[id], ...(TERRA_SITE_NAMES[id] ?? [])];
    if (!('arcId' in n)) return terraSearchKey([...terms, extraPlace(n)].join(' ')).includes(needle);
    const a = arcs.find(item => item.id === n.arcId)!;
    return terraSearchKey([...terms, title(n), a.name, arcLabel(a), placeName(n), chapters.manga.has(n.id) ? t('page.manga') : ''].join(' ')).includes(needle);
  }) : [];
  const currentId = extra?.id ?? (selected ? comic?.comic.id ?? keyOf(selected) : undefined);
  const currentSite = currentId ? TERRA_STORY_SITES[currentId] : TERRA_SITES.find(s => s.key === place || s.story === place)?.key;
  const titles = useMemo(() => {
    const result = new Map(nodes.map(n => [chapters.manga.get(n.id)?.comic.id ?? keyOf(n), title(n)]));
    for (const entry of extras) result.set(entry.id, entry.title);
    return result;
  }, [chapters.manga, nodes, extras, title]);
  const visit = (siteId: string) => {
    setLastChapter('');
    setRecent('');
    setPoint('');
    setPlace(siteId);
    setRecenter(n => n + 1);
  };
  const selectedTitle = extra?.title ?? title(active);
  const site = TERRA_SITE_NAMES[extra?.id ?? keyOf(active)]?.[0];
  const related = edges.filter(e => e.from === active.id || e.to === active.id);
  const notes = [...active.notes, ...arc.notes];
  const closeSearch = () => {
    setFinding(false);
    setSearch('');
    searchButton.current?.focus({ preventScroll: true });
  };
  return <TerraSounds.Provider value={sounds}><main className={styles.workspace} id="story-content" data-terra="" data-instant={control.device.reduced ? '' : undefined} data-focused={!!selected || !!extra}
    onClickCapture={sounds.gesture} onKeyDownCapture={sounds.gesture}
    onPointerDownCapture={event => {
      if (recentExtra && !extra && !(event.target as Element).closest('[data-show-extra]')) setRecent('');
    }}
    onWheelCapture={() => { if (recentExtra && !extra) setRecent(''); }}>
    <h1 className="story-access-title">{t('page.mapHeading')}</h1>
    <StoryNav inert={intro} className={styles.head} active="map" onMap={() => { if (!selected && !extra) home.current?.(); choose(); }} onList={onList}>
      <div className={styles.ribbon}>
        {(selected || extra) && <button type="button" className={`btn-bare ${styles.tool}`} data-terra-back="" onClick={() => choose()} aria-label={t('terra.back')} title={t('terra.back')}><Icon name="back" /><span className={styles.backLabel}>{t('terra.overview')}</span></button>}
        <InfoPopover label={t('page.about')}>
          <p>{t('terra.controls')}</p><p>{t('terra.about')}</p><p>{t('terra.locations')}</p>
          <p><a href={map.source} target="_blank" rel="noopener noreferrer">{map.title} ↗</a><br />
            <a href="https://arknights.wiki.gg/wiki/Terra/Map" target="_blank" rel="noopener noreferrer">{t('terra.geography')} ↗</a></p>
        </InfoPopover>
        <StyledSelect className={styles.index} label={t('terra.storyline')} value={selected ? arc.id : ''} menuMinWidth={280}
          options={[{ value: '', label: t('terra.storylines') }, ...arcs.map(a => ({ value: a.id, label: label(a.name) }))]}
          renderValue={option => option.value ? <span className={styles.arcName}><span>{t('terra.arc')} · </span>{arcLabel(arc)}</span> : option.label}
          onChange={id => {
            const selectedArc = arcs.find(a => a.id === id);
            if (selectedArc) enter(selectedArc, selectedArc.nodes[0]);
            else choose();
          }} />
      </div>
        <button type="button" className={`btn-bare ${styles.tool}`} aria-expanded={finding} aria-controls={finding ? "terra-find" : undefined} ref={searchButton} title={t('library.search')} aria-label={t('library.search')}
          onClick={() => finding ? closeSearch() : setFinding(true)}><Icon name="search" /></button>
      <TerraLayers layers={layers} current={currentId} site={currentSite} titles={titles} jump={selectStory} visit={visit} />
      <StoryTools {...menu} mapControls={control}
        onReplayIntro={motion && !selected && !extra && !place
          ? () => setReplay(count => count + 1) : undefined} />
      {finding && <div id="terra-find" className={styles.find} onBlur={e => {
        if (e.relatedTarget !== searchButton.current && !e.currentTarget.contains(e.relatedTarget as Node)) setFinding(false);
      }}>
        <SearchInput autoFocus label={t('library.search')} placeholder={t('terra.search')} value={search} onChange={setSearch}
          onKeyDown={e => { if (e.key === 'Escape' && !e.defaultPrevented) closeSearch(); }}
          suggestions={matches} getKey={n => n.id} suggestLabel={t('library.search')} emptyText={t('library.none')}
          renderSuggestion={n => {
            const scene = TERRA_SITE_NAMES['arcId' in n ? keyOf(n) : n.id]?.[0];
            return <span>{'arcId' in n ? title(n) : n.title} · {'arcId' in n ? placeName(n) : extraPlace(n)}{scene && ' · ' + scene}</span>;
          }}
          onPick={n => {
            closeSearch();
            if ('arcId' in n) choose(n);
            else selectStory(n.id);
          }} />
      </div>}
    </StoryNav>
    <TerraScene recenter={recenter} marks={layers.marks} motion={motion} intro={intro} replay={replay} onIntroChange={setIntro} budget={control.budget} homeAction={home} preview={selected || extra ? undefined : place} selectExtra={selectStory}
      extras={extras} standalone={!!extra} enter={enter} graph={graph} active={active} arc={arc} focused={!!selected || !!extra} title={title} arcLabel={arcLabel} choose={choose} chapters={chapters} />
    {recentExtra && !extra && <button type="button" className={`btn-bare ${styles.extra}`} data-show-extra={recentExtra.id}
      onClick={() => selectStory(recentExtra.id)} title={recentExtra.title}>
      <Icon name="search" />{t('terra.showOnMap')}
    </button>}
    {warning && <div className={styles.warning}>{warning}</div>}
    {(selected || extra) && <div className={styles.details} data-selected-story={active.id} data-read-state={started ? 'partial' : comic?.state ?? status?.kind}
      role="group" aria-labelledby="terra-selected-title">
      <div className={styles.caption}>
        <div className={styles.metadata}>
          <span>{extra ? extraPlace(extra) : placeName(active)}</span>
          {site && <span>{site}</span>}
          {comic && <span>{t('page.manga')}</span>}
          {comic?.bookmark && comic.state === 'partial'
            ? <span>{t('shelf.bookmark', { chapter: comic.bookmark.chapter, page: comic.bookmark.page })}</span>
            : status && <span>{started ? t('chapter.started') : progress(status)}</span>}
        </div>
        <strong id="terra-selected-title" title={selectedTitle}>{selectedTitle}</strong>
      </div>
      {selected && (notes.length > 0 || related.length > 0) && <InfoPopover label={t('terra.notes')}>
        <p><strong>{title(active)}</strong><br />{label(arc.name)}</p>
        {notes.map((note, i) => <p key={i}>{label(note)}</p>)}
        {related.length > 0 && <p>{t('terra.connections')}</p>}
        {related.map((edge, i) => {
          const out = edge.from === active.id;
          const target = nodes.find(n => n.id === (out ? edge.to : edge.from))!;
          return <p key={i}><button type="button" className={`btn-bare ${styles.connection}`} onClick={() => choose(target)}>
            {out ? '→' : '←'} {title(target)} · {t(edge.dashed ? 'terra.context' : 'terra.required')}</button></p>;
        })}
      </InfoPopover>}
      {comic ? <a aria-describedby="terra-selected-title" className={styles.open} href={comic.url} aria-label={t('shelf.read')}>
        <Icon name="read" /><span>{t('shelf.read')}</span></a> : link?.url && <a aria-describedby="terra-selected-title" className={styles.open} {...storyLinkProps(link, chapters)} aria-label={t('terra.open')}>
        <Icon name="read" /><span>{t('terra.open')}</span>{!chapters.has(link.story) && ' ↗'}</a>}
    </div>}
  </main></TerraSounds.Provider>;
}
