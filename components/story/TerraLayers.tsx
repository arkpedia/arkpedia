import { useId, useMemo, useState, type KeyboardEvent, type MouseEvent } from 'react';
import XButton from '@/components/ui/XButton';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { useAnchoredPopover } from '@/components/ui/useAnchoredPopover';
import { terraSearchKey, TERRA_SITE_NAMES, TERRA_SITES } from '@/lib/story/terraAtlas';
import { createTerraPeopleSearch, terraAppearances } from '@/lib/story/terraLayers';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { FavoriteDialog } from './StoryFavorites';
import { STORY_TEXT } from './strings';
import { TerraLayerGlyph } from './TerraLayerPins';
import { typeNames, types, type Layer, type TerraLayerState } from './useTerraLayers';
import styles from './TerraLayers.module.css';

const words = {
  title: 'Map markers', markers: 'Markers', clear: 'Clear markers', close: 'Close markers',
  progress: 'Reading progress', bookmark: 'Bookmarks', character: 'Character appearances', type: 'Story types',
  ...typeNames,
  read: 'Read', partial: 'In progress', unread: 'Unread stories have no progress mark.',
  saveStory: 'Save story', savePlace: 'Save place', remove: 'Remove bookmark', removeAction: 'Remove',
  selected: 'Current selection', saved: 'Saved on map', savedStory: 'Saved story', savedPlace: 'Saved place',
  clearPlace: 'Clear place search',
  empty: 'Select a story on the map or search for a place to save.', temporary: 'Storage unavailable. Bookmarks last until you leave this page.',
  positions: 'Automatic reading positions', search: 'Find a character', lookup: 'Search places', none: 'No matches',
  dialogue: 'Stories with recorded dialogue on this map.', retry: 'Retry', failed: 'Characters unavailable.',
  loading: 'Loading characters…', change: 'Change', stories: 'stories', storyCount: 'story', all: 'All',
  types: 'Markers group nearby stories. Zoom in to see them on individual sites.',
  mangaNote: 'Manga appears in storylines. Choose a title to jump there.',
  otherNote: 'Some stories have no miniature. Choose a title to open its storyline.', show: 'Show options', hide: 'Hide options',
};
interface Props {
  layers: TerraLayerState;
  current?: string;
  site?: string;
  titles: ReadonlyMap<string, string>;
  jump: (id: string) => void;
  visit: (key: string) => void;
}
const paths = {
  down: 'M6 9 12 15 18 9',
  bookmark: 'M6 3H18V21L12 17 6 21Z',
  search: 'M20 20l-5-5M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z',
  next: 'M9 6 15 12 9 18',
  place: 'M12 22C8 17 4 13 4 9a8 8 0 1 1 16 0c0 4-4 8-8 13ZM15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
};
function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

function focusButton(e: MouseEvent<HTMLElement>) {
  const target = e.target instanceof Element && e.target.closest('button');
  if (e.button !== 0 || !target) return;
  e.preventDefault();
  target.focus({ preventScroll: true });
}

function navigateResults(e: KeyboardEvent<HTMLDivElement>) {
  if (e.nativeEvent.isComposing || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const field = e.currentTarget.querySelector('input');
  if (!field) return;
  const results = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-results] > button'));
  const index = results.findIndex(button => button === e.target);
  if (index < 0 && e.target !== field) return;
  const next = e.key === 'ArrowDown' ? results[index + 1] : index === 0 ? field : results[index - 1];
  if (next) {
    e.preventDefault();
    next.focus();
  }
}

// These scenes have no short atlas caption. Keep the local reference names
// here so browsing bookmarks never requires opening the art gallery.
const sceneNames: Record<string, string> = {
  act15mini: 'Sami · The forest spring',
  act16side: 'Laterano · The cathedral',
  act16mini: 'Rim Billiton · The mining town',
  act3d0: 'Siesta · The Obsidian Festival',
  main_0: 'Ursus · Chernobog · The tram crossing',
  act17mini: 'Kazdel · The brazier in the square',
  act16d5: 'Yan · The painted town',
  rogue_5: 'Yan · The moon gate',
  main_1: 'Ursus · Chernobog · The evacuation route',
  act9mini: 'Kazimierz · The lower district',
  act12mini: 'Kazimierz · The hillside hamlet',
  act1sandbox: 'Sargon · The oasis outpost',
  rogue_4: 'Kazdel · The open book',
  act33side: 'Kazdel · The council chamber',
  act9d0: 'Kazdel · The abandoned battlefield',
};
const placeRows = TERRA_SITES.map(({ key, story }) => ({
  key, story, name: TERRA_SITE_NAMES[story]?.[0] || sceneNames[story] || key,
}));
const sharedNames = new Set(placeRows.filter(({ name }, i) => placeRows.findIndex(r => r.name === name) !== i).map(r => r.name));
const count = (n: number) => n + ' ' + (n === 1 ? words.storyCount : words.stories);

export function TerraLayers({ layers, current, site, titles, jump, visit }: Props) {
  const { options, active, all, update, save, saved, person, people } = layers;
  const { buttonRef, menuRef, menuStyle, open, setOpen, close } = useAnchoredPopover(356, 'end', undefined, { consumeEscape: true, cap: 608 });
  const t = useSiteText(STORY_TEXT);
  const [reader, setReader] = useState(false);
  // WebKit needs scripted focus on mousedown to avoid closing on blur.
  // That focus can inherit the last keyboard ring, even on a tap.
  const [pointer, setPointer] = useState(false);
  const personLabel = useId();
  const [section, expand] = useState<Layer>();
  const [query, search] = useState('');
  const [lookup, find] = useState('');
  const [choosing, choose] = useState(false);
  useClientLayoutEffect(() => {
    const panel = menuRef.current;
    if (!open || !panel) return;
    const row = panel.querySelector<HTMLElement>('[data-layer-toggle="' + (section ?? 'progress') + '"]');
    if (!panel.contains(document.activeElement)) row?.focus({ preventScroll: true });
    // The loading row can only scroll a few pixels. Realign within the
    // panel once results arrive or change, leaving the sticky heading visible.
    if (section && row && panel.firstElementChild) {
      // On a short screen the current story/place actions or the filter grid
      // can fill the space between the switch and the first search result.
      const control = section === 'bookmark' ? panel.querySelector<HTMLInputElement>('input:focus')
        : section === 'type' && panel.querySelector('[data-layer-jump]')
          ? panel.querySelector<HTMLElement>('[data-layer-filter]:focus') : null;
      // A search input may have a positioned wrapper. Measure against
      // the sticky heading, not the field's local offset parent.
      const top = (control ?? row).getBoundingClientRect().top;
      const offset = panel.scrollTop + top - panel.firstElementChild.getBoundingClientRect().bottom;
      // Don't leave half a switch poking out below the heading when
      // the expanded panel overflows by just a few pixels.
      panel.scrollTop = panel.scrollHeight - panel.clientHeight < row.offsetHeight ? 0 : offset;
    }
  }, [open, menuRef, section, menuStyle.maxHeight, people, person, choosing, query, lookup, options.types]);
  const show = (layer?: Layer) => {
    expand(layer);
    search('');
    find('');
    choose(false);
  };
  const dismiss = () => {
    close();
    buttonRef.current?.focus({ preventScroll: true });
  };
  const toggle = (layer: Layer) => {
    const enabled = !options[layer];
    update({ [layer]: enabled });
    if (enabled || section === layer) show(enabled ? layer : undefined);
  };
  const row = (layer: Layer, summary?: string) => <div className={styles.row}>
    <button type="button" className="btn-bare" data-layer-toggle={layer} role="switch" aria-label={words[layer]}
      aria-describedby={options[layer] && summary ? personLabel : undefined} aria-checked={options[layer]} onClick={() => toggle(layer)}>
      <TerraLayerGlyph kind={layer === 'progress' ? 'partial' : layer} />
      <span>{words[layer]}{options[layer] && summary && <small id={personLabel}>{summary}</small>}</span>
      <i aria-hidden="true" />
    </button>
    <button type="button" className="btn-bare" aria-expanded={section === layer}
      aria-label={(section === layer ? words.hide : words.show) + ' · ' + words[layer]}
      onClick={() => options[layer] ? show(section === layer ? undefined : layer) : toggle(layer)}>
      <Icon name="down" />
    </button>
  </div>;
  const entry = (id: string, name: string, kind?: 'stories' | 'places') => <div className={styles.item} key={id}>
    <button className="btn-bare" type="button" data-layer-jump={id} onClick={() => {
      dismiss();
      if (kind === 'places') visit(id);
      else jump(id);
    }}>
      {kind && <Icon name={kind === 'places' ? 'place' : 'bookmark'} />}
      <span>{name}</span>
    </button>
    {kind && <XButton label={words.remove + ' · ' + name} onClick={event => {
      const item = event.currentTarget.parentElement;
      const adjacent = item?.nextElementSibling?.querySelector('button') || item?.previousElementSibling?.querySelector('button');
      (adjacent || menuRef.current?.querySelector<HTMLElement>('[data-layer-toggle="bookmark"]'))?.focus();
      save(kind, id);
    }} />}
  </div>;
  const action = (group: 'stories' | 'places', id: string, name: string, result = false) => {
    const marked = saved[group].includes(id);
    const place = group === 'places';
    const add = place ? words.savePlace : words.saveStory;
    const label = (marked ? words.remove : add) + ' · ' + name;
    const title = <>
      <Icon name={place ? 'place' : 'bookmark'} />
      <span>{marked && <small>{place ? words.savedPlace : words.savedStory}</small>}{name}</span>
    </>;
    // A saved selection stays here instead of reappearing in the list.
    // Keep the title as its destination, separate from the remove action.
    const control = <strong>{marked ? words.removeAction : add}</strong>;
    const props = { 'data-layer-save': group, 'data-layer-id': id, 'aria-label': label, onClick: () => save(group, id) };
    if (result) return <button type="button" className={'btn-bare ' + styles.action} key={id} {...props}>
      {title}{control}
    </button>;
    return <div key={id} className={styles.action}>
      {marked ? <button type="button" className="btn-bare" data-layer-jump={id} aria-label={name} onClick={() => {
        dismiss();
        if (place) visit(id);
        else jump(id);
      }}>{title}</button> : <div>{title}</div>}
      <button type="button" className="btn-bare" {...props}>{control}</button>
    </div>;
  };
  const placeName = (key: string) => {
    const row = placeRows.find(r => r.key === key);
    if (!row) return key;
    const title = titles.get(row.story);
    return title && sharedNames.has(row.name) ? row.name + ' · ' + title : row.name;
  };
  const browsing = open && section === 'bookmark' && !lookup.trim();
  const stories = browsing ? saved.stories.filter(id => id !== current && titles.has(id)) : [];
  const places = browsing ? saved.places.filter(id => id !== site && all.sites.has(id)) : [];
  const positions = open && section === 'progress' ? [...all.stories].filter(([, m]) => m.position) : [];
  const only = options.types.length === 1 ? options.types[0] : undefined;
  const routeOnly = only === 'manga' || only === 'other';
  const searching = open && section === 'character' && (!person || choosing);
  const findPeople = useMemo(() => searching ? createTerraPeopleSearch(people, all.stories) : null,
    [searching, people, all.stories]);
  const matches = findPeople?.(query) ?? [];
  const appearances = open && section === 'character' && !searching ? [...all.stories].filter(([, m]) => m.character) : [];
  const subtitle = (id: string) => {
    const ids = [...terraAppearances(people, id)].filter(story => titles.has(story));
    return ids.length === 1 ? titles.get(ids[0]) : count(ids.length);
  };
  const looking = open && section === 'bookmark' && !browsing;
  const placeIndex = useMemo(() => looking ? placeRows.map(r => ({
    key: r.key, terms: terraSearchKey([r.name, r.key, titles.get(r.story), ...(TERRA_SITE_NAMES[r.story] ?? [])].join(' ')),
  })) : [], [looking, titles]);
  const placeQuery = terraSearchKey(lookup);
  const found = placeQuery ? placeIndex.filter(r => r.terms.includes(placeQuery)) : [];
  return <>
    <button ref={buttonRef} className={'btn-bare ' + styles.trigger} type="button" aria-label={words.title} title={words.title}
      aria-expanded={open} data-layer-menu="" data-active={active} onMouseDown={focusButton} onClick={e => { setPointer(e.detail > 0); setOpen(!open); }}>
      <Icon name="place" /><span>{words.markers}</span>
    </button>
    {open && <div ref={menuRef} className={styles.panel} style={menuStyle} role="region" lang="en" aria-label={words.title}
      data-layer-panel="" data-pointer={pointer || undefined} onPointerDown={() => setPointer(true)}
      onMouseDown={focusButton} onKeyDown={event => { setPointer(false); navigateResults(event); }} onBlur={e => {
        if (e.relatedTarget && e.relatedTarget !== buttonRef.current && !e.currentTarget.contains(e.relatedTarget as Node)) close();
      }}>
      <div className={styles.heading}><strong>{words.title}</strong>
        <button className="btn-bare" type="button" disabled={!active} onClick={() => {
          show(); layers.clear();
          menuRef.current?.querySelector<HTMLElement>('[role="switch"]')?.focus();
        }}>{words.clear}</button>
        <XButton onClick={dismiss} label={words.close} />
      </div>
      {row('progress')}
      {section === 'progress' && <div className={styles.body}>
        <div className={styles.legend}><TerraLayerGlyph kind="read" />{words.read}<TerraLayerGlyph kind="partial" />{words.partial}</div>
        <p>{words.unread}</p>
        {positions.length > 0 && <>
          <p>{words.positions}</p>
          <div className={styles.list}>{positions.map(([id]) => entry(id, titles.get(id)!))}</div>
        </>}
      </div>}
      {row('bookmark')}
      {section === 'bookmark' && <div className={styles.body}>
        <div className={styles.lookup}>
          <Icon name="search" />
          <input type="search" aria-label={words.lookup} placeholder={words.lookup} value={lookup} onChange={e => find(e.currentTarget.value)} />
          {lookup && <XButton label={words.clearPlace} onClick={event => {
            event.currentTarget.parentElement?.querySelector('input')?.focus({ preventScroll: true });
            find('');
          }} />}
        </div>
        {layers.temporary && <p role="status">{words.temporary}</p>}
        {looking ? <div className={styles.list} data-results="">
          {found.map(r => action('places', r.key, placeName(r.key), true))}
          {!found.length && <p role="status">{words.none}</p>}
        </div> : <>
          {(current || site) && <p>{words.selected}</p>}
          {current && action('stories', current, titles.get(current)!)}
          {site && action('places', site, placeName(site))}
          {stories.length || places.length ? <>
            <p>{words.saved}</p>
            <div className={styles.list}>
              {stories.map(id => entry(id, titles.get(id)!, 'stories'))}
              {places.map(id => entry(id, placeName(id), 'places'))}
            </div>
          </> : !current && !site && <p>{words.empty}</p>}
          <button className={'btn-bare ' + styles.reader} type="button" aria-haspopup="dialog"
            onClick={() => { dismiss(); setReader(true); }}>
            <Icon name="bookmark" />{t('favorites.reader')}<Icon name="next" />
          </button>
        </>}
      </div>}
      {row('character', person?.name)}
      {section === 'character' && <div className={styles.body}>
        <p className={styles.dialogue}>{words.dialogue}</p>
        {people === undefined ? <p role="status">{words.loading}</p> : !people ?
          <button className="btn-bare" type="button" onClick={() => {
            menuRef.current?.querySelector<HTMLElement>('[data-layer-toggle="character"]')?.focus({ preventScroll: true });
            layers.retry();
          }}>{words.failed} {words.retry}</button> :
          searching ? <>
            <input autoFocus={choosing} type="search" aria-label={words.search} placeholder={words.search} value={query}
              onChange={e => search(e.currentTarget.value)} />
            <div className={styles.list} data-results="">
              {matches.map(p => <button type="button" className="btn-bare" key={p.id} data-layer-person={p.id} onClick={() => {
                update({ person: p.id }); choose(false); search('');
                menuRef.current?.querySelector<HTMLElement>('[data-layer-toggle="character"]')?.focus({ preventScroll: true });
              }}><span>{p.name}<small>{subtitle(p.id)}</small></span></button>)}
              {!matches.length && <p role="status">{words.none}</p>}
            </div>
          </> : <>
            <div className={styles.picked}><span>{count(appearances.length)}</span>
              <button type="button" className="btn-bare" onClick={() => choose(true)}>{words.change}</button></div>
            <div className={styles.list}>{appearances.map(([id]) => entry(id, titles.get(id)!))}</div>
          </>}
      </div>}
      {row('type')}
      {section === 'type' && <div className={styles.body}>
        <div className={styles.types}>
          {types.map(type => {
            const picked = options.types.includes(type);
            const every = options.types.length === types.length;
            return <button type="button" className="btn-bare" key={type} data-layer-filter={type}
              aria-pressed={picked && !every} onClick={() => {
                const next = every ? [type] : picked ? options.types.filter(t => t !== type) : [...options.types, type];
                update({ types: next.length ? next : types });
              }}><TerraLayerGlyph kind="type" type={type} />{words[type]}</button>;
          })}
          <button type="button" className="btn-bare" aria-pressed={options.types.length === types.length} onClick={() => update({ types })}>{words.all}</button>
        </div>
        {routeOnly ? <>
          <p>{only === 'manga' ? words.mangaNote : words.otherNote}</p>
          <div className={styles.list}>{[...all.stories].filter(([, m]) => m.type === only)
            .map(([id]) => entry(id, titles.get(id)!))}</div>
        </> : <>
          {!only && <p className={styles.legend}><TerraLayerGlyph kind="type" type="mixed" />{words.mixed}</p>}
          <p>{words.types}</p>
        </>}
      </div>}
    </div>}
    {reader && <FavoriteDialog onClose={() => setReader(false)} />}
  </>;
}
