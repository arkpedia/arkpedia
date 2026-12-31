import { memo, useMemo, useState, type CSSProperties } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import FilterSheet, { INLINE_RESET, type ActiveFilter } from '@/components/ui/FilterSheet';
import InfoPopover from '@/components/ui/InfoPopover';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { nameWidth } from '@/lib/operators/nameWidth';
import type { NpcEntry } from '@/lib/story/npcArchive';
import { NPC_DEFAULTS, NPC_SORTS, npcDirection, npcSort, npcStories, type NpcFilters } from '@/lib/story/npcFilters';
import { STORY_TEXT } from './strings';
import styles from './NpcCatalogue.module.css';

interface ToolbarProps {
  entries?: NpcEntry[];
  count?: number;
  filters: NpcFilters;
  change: (patch: Partial<NpcFilters>) => void;
  hold: { capture: () => void };
}

export function NpcToolbar({ entries, count, filters, change, hold }: ToolbarProps) {
  const t = useSiteText(STORY_TEXT);
  const { q, category, story, art, bio } = filters;
  const sort = npcSort(filters.sort);
  const direction = npcDirection(filters);
  const categories = [
    { value: '', label: t('npc.types') }, { value: 'main', label: t('people.main') },
    { value: 'side', label: t('people.side') }, { value: 'mini', label: t('people.mini') },
    { value: 'record', label: t('people.operatorRecords') }, { value: 'none', label: t('npc.noLines') },
  ];
  const stories = useMemo(() => [{ value: '', label: t('npc.stories') }, ...npcStories(entries ?? [], category)], [entries, category, t]);
  const artworks = [
    { value: '', label: t('npc.allArt') }, { value: 'multiple', label: t('npc.variants') },
    { value: 'single', label: t('npc.single') },
    ...(entries?.some(entry => !entry.art.length) ? [{ value: 'portrait', label: t('npc.portrait') }] : []),
  ];
  const byCategory = (value: string) => change({ category: value, story: '' });
  const active: ActiveFilter[] = [];
  if (category) active.push({ key: 'category', label: categories.find(option => option.value === category)?.label ?? category, remove: () => change({ category: '' }) });
  if (story) active.push({ key: 'story', label: stories.find(option => option.value === story)?.label ?? story, remove: () => change({ story: '' }) });
  if (art) active.push({ key: 'art', label: artworks.find(option => option.value === art)?.label ?? art, remove: () => change({ art: '' }) });
  if (bio === '1') active.push({ key: 'bio', label: t('npc.hasProfile'), remove: () => change({ bio: '' }) });
  const reset = () => change({ category: '', story: '', art: '', bio: '' });
  return <div className={'roster-controls operator-roster-controls ' + styles.toolbar}>
    <SearchInput className="roster-search" label={t('npc.find')} value={q} placeholder={t('npc.placeholder')} onChange={value => change({ q: value })} />
    <FilterSheet controlsClassName={styles.fields} hold={hold} active={active} onReset={reset} controls={<>
      <StyledSelect className={styles.category} label={t('npc.category')} value={category} options={categories} onChange={byCategory} />
      <StyledSelect className={styles.story} label={t('npc.story')} value={story} options={stories}
        disabled={stories.length < 2} menuMinWidth={320} onChange={value => change({ story: value })} />
      <StyledSelect className={styles.art} label={t('npc.art')} value={art} options={artworks} onChange={value => change({ art: value })} />
      <label className="check"><input type="checkbox" checked={bio === '1'} onChange={event => change({ bio: event.target.checked ? '1' : '' })} />{t('npc.hasProfile')}</label>
      <button type="button" className={'ghost ' + INLINE_RESET} disabled={!q && !active.length}
        onClick={() => change(NPC_DEFAULTS)}>{t('npc.reset')}</button>
    </>} />
    <div className={styles.summary}>
      <div className={styles.count}>
        <span role="status">{count !== undefined && entries && (count === entries.length
          ? t('npc.loaded', { count }) : t('npc.results', { count, total: entries.length }))}</span>
        <InfoPopover label={t('npc.scope')}><p>{t('npc.coverage')}</p><p>{t('npc.sources')}</p></InfoPopover>
      </div>
      <div className={styles.sort}>
        <StyledSelect label={t('npc.sort')} value={sort} align="end" options={NPC_SORTS.map(value => ({ value, label: t(`npc.sort.${value}`) }))}
          onChange={value => change({ sort: value, dir: '' })} />
        <button type="button" className="ghost btn-icon" aria-label={t(`npc.sort.${direction}`)} title={t(`npc.sort.${direction}`)}
          onClick={() => change({ dir: direction === 'asc' ? 'desc' : 'asc' })}>
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
            <path d={direction === 'asc' ? 'M2 6l4-4 4 4M6 2v16M12 4h2m-2 6h4m-4 6h6' : 'M2 14l4 4 4-4M6 18V2M12 4h6m-6 6h4m-4 6h2'} />
          </svg>
        </button>
      </div>
    </div>
  </div>;
}

export const NpcTile = memo(function NpcTile({ npc, sort, onOpen }: {
  npc: NpcEntry; sort: typeof NPC_SORTS[number]; onOpen: (npc: NpcEntry) => void;
}) {
  const t = useSiteText(STORY_TEXT);
  const [failed, setFailed] = useState(false);
  const variants = t('npc.images', { count: npc.art.length });
  const metric = sort === 'art' ? variants : sort === 'stories' ? t('npc.appearances', { count: npc.journeys.length }) :
    npc.lines ? t('people.lines', { count: npc.lines }) : t('npc.unconfirmed');
  return <button type="button" className={'btn-bare ' + styles.tile} aria-haspopup="dialog" data-npc={npc.id}
    aria-label={t('npc.open', { name: npc.name })} title={npc.name}
    onClick={event => { event.currentTarget.focus({ preventScroll: true }); onOpen(npc); }}>
    <span className={'op-card ' + styles.card}>
      <span className={'op-card-art ' + styles.portrait}>
        {failed ? <span className="art-placeholder">{t('npc.failed')}</span> :
        <ContentImg src={npc.icon} width={180} height={180} alt="" onError={() => setFailed(true)} />}
      </span>
      <span className="op-card-foot">
        <span className="op-name op-card-name" style={{ '--ems': nameWidth(npc.name) } as CSSProperties}><span>{npc.name}</span></span>
        <span className={styles.metric}>{metric}</span>
      </span>
      {npc.art.length > 1 && <span className={styles.stack} title={variants}>
        <svg width="15" height="15" viewBox="0 0 18 18" stroke="currentColor" strokeWidth="1.6" fill="none" aria-hidden="true">
          <path d="M5.5 2h10v10h-10zM2 5.5v10h10" strokeLinejoin="round" />
        </svg>{npc.art.length}
      </span>}
    </span>
  </button>;
});
