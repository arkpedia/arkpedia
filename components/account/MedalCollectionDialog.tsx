import { useContext, useEffect, useMemo, useState, type CSSProperties } from 'react';
import ImportDialog from './ImportDialog';
import { ContentImg } from '@/components/content/ContentImage';
import StyledSelect, { type SelectOption } from '@/components/ui/StyledSelect';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import { ContentContext, useContentUrl } from '@/lib/content/context';
import { loadMedalCatalogue } from '@/lib/account/medalCatalogue';
import { medalSetProgress, obtainedMedal, type Medal, type MedalCatalogue, type MedalSet } from '@/lib/account/medals';
import type { AccountRecord } from '@/lib/account/accountStore';
import styles from './MedalCollectionDialog.module.css';
import { SiteTextContext, useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { officialNameLanguage } from '@/lib/i18n/officialRecordNames';
import { loadOfficialMedalText, medalWords, officialMedalTextPath, type OfficialMedalText } from '@/lib/account/officialMedalText';
import { ACCOUNT_TEXT } from './strings';

function Icon({ medal, owned }: { medal: Medal; owned: boolean }) {
  const [broken, setBroken] = useState(false);
  const text = useSiteText(ACCOUNT_TEXT);
  useEffect(() => setBroken(false), [medal.icon]);
  return <span className={`${styles.icon}${owned ? '' : ` ${styles.unowned}`}`}>
    {medal.icon && !broken ? <ContentImg src={medal.icon} alt="" onError={() => setBroken(true)} /> : <span aria-label={text('medals.artUnavailable')}>◇</span>}
  </span>;
}
/** A newly introduced catalogue may fall back from an older content release. Keep
 * its explicitly pinned background at the commit that actually contains the file. */
function Background({ src, name, lang, onError }: { src: string; name: string; lang?: string; onError: () => void }) {
  const release = useContext(ContentContext), text = useSiteText(ACCOUNT_TEXT);
  const pin = src.match(/^https:\/\/raw\.githubusercontent\.com\/arkpedia\/arkpedia-image-assets\/([a-f0-9]{40})\//)?.[1];
  const artRelease = pin ? { release: release?.release ?? 'medal-art', baseUrl: release?.baseUrl ?? '', assets: { ...release?.assets, 'arkpedia-image-assets': pin } } : release;
  return <ContentContext.Provider value={artRelease}><ContentImg className={styles.background} src={src} lang={lang} alt={text('medals.background', { set: name })} onError={onError} /></ContentContext.Provider>;
}
/** Coordinates use the game's bottom-left origin and the icon's original sprite crop. */
function SetArtwork({ set, medals, owned, fullCollection, official }: { set: MedalSet; medals: ReadonlyMap<string, Medal>; owned: ReadonlyMap<string, { id: string; obtainedAt: string | null }>; fullCollection: boolean; official: OfficialMedalText | null }) {
  const [broken, setBroken] = useState(false);
  const text = useSiteText(ACCOUNT_TEXT);
  const layout = set.layout;
  const setName = medalWords(official?.sets, set.id)?.name;
  return <div className={layout ? styles.canvas : styles.cluster} style={layout ? { aspectRatio: `${layout.width} / ${layout.height}` } : undefined}>
    {set.background && layout && !broken && <Background src={set.background} name={setName ?? set.name} lang={setName ? official?.lang : undefined} onError={() => setBroken(true)} />}
    {set.medals.map(id => {
      const base = medals.get(id)!;
      const medal = base.advanced && owned.has(base.advanced) ? medals.get(base.advanced) ?? base : base;
      const position = layout?.positions.find(p => p.id === id);
      const size = medal.size ?? base.size;
      const height = size?.height ?? (base.rarity.startsWith('T3') ? 249 : base.rarity.startsWith('T2') ? 180 : 114);
      const width = size?.width ?? height * 0.88;
      const style = layout && position ? { left: `${(position.x + (size?.x ?? 0)) / layout.width * 100}%`, top: `${(1 - (position.y + (size?.y ?? 0)) / layout.height) * 100}%`, width: `${width / layout.width * 100}%`, height: `${height / layout.height * 100}%` } : undefined;
      const name = medalWords(official?.medals, base.id)?.name;
    return <span className={layout ? styles.placed : undefined} key={id} lang={name ? official?.lang : undefined} data-medal-id={id} style={style} title={text('medals.medalState', { medal: name ?? base.name, state: text(obtainedMedal(base, owned) ? 'medals.obtained' : fullCollection ? 'medals.unobtained' : 'medals.notInImport') })}><Icon medal={medal} owned={!!obtainedMedal(base, owned)} /></span>;
    })}
  </div>;
}
// English keeps the device's own date order, as before; another site language writes its own.
const day = (date: string, locale: string) => new Date(date).toLocaleDateString(locale === 'en-GB' ? undefined : locale, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });

export default function MedalCollectionDialog({ account, onClose }: { account: AccountRecord; onClose: () => void }) {
  const url = useContentUrl();
  const source = url('/medal-catalogue.json');
  const { lang } = useContext(SiteTextContext);
  const language = officialNameLanguage(lang);
  const officialSource = language ? url(officialMedalTextPath(language)) : null;
  const [localized, setLocalized] = useState<{ url: string; text: OfficialMedalText } | null>(null);
  const official = localized?.url === officialSource ? localized.text : null;
  const [catalogue, setCatalogue] = useState<MedalCatalogue | null>(null);
  const [error, setError] = useState(false);
  const text = useSiteText(ACCOUNT_TEXT);
  const locale = useSiteLocale();
  const [retry, setRetry] = useState(0);
  const [view, setView] = useState<'sets' | 'list'>('sets');
  const [filter, setFilter] = useState('obtained');
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [setId, setSetId] = useState<string | null>(null);
  const [shown, setShown] = useState(40);
  const fullCollection = account.profile?.medalCollection !== undefined;
  const owned = useMemo(() => new Map((account.profile?.medalCollection ?? account.profile?.medals?.map(m => ({ id: m.id, obtainedAt: null })) ?? []).map(m => [m.id, m])), [account.profile]);
  useEffect(() => {
    let active = true;
    setError(false); setCatalogue(null);
    loadMedalCatalogue(source).then(data => { if (active) setCatalogue(data); }, () => { if (active) setError(true); });
    return () => { active = false; };
  }, [source, retry]);
  useEffect(() => {
    if (!officialSource || !language) return;
    let active = true;
    loadOfficialMedalText(officialSource, language).then(text => {
      if (active) setLocalized(text ? { url: officialSource, text } : null);
    });
    return () => { active = false; };
  }, [officialSource, language]);
  useEffect(() => { setShown(40); }, [view, filter, category, search, setId]);
  const medalMap = useMemo(() => new Map(catalogue?.medals.map(m => [m.id, m]) ?? []), [catalogue]);
  const selectedSet = catalogue?.sets.find(s => s.id === setId);
  const selectedName = selectedSet && medalWords(official?.sets, selectedSet.id)?.name;
  const categoryOptions: (SelectOption & { lang?: string })[] = [
    { value: 'all', label: text('medals.allCategories') },
    ...(catalogue?.categories.map(c => {
      const name = medalWords(official?.categories, c.id)?.name;
      return { value: c.id, label: name ?? c.name, lang: name ? official?.lang : 'en' };
    }) ?? []),
  ];
  const categoryLabel = (option: typeof categoryOptions[number]) => <span lang={option.lang}>{option.label}</span>;
  const query = search.trim().normalize('NFKC').toLocaleLowerCase();
  const matches = (name: string, localizedName: string | undefined, type: string, count: number) => (category === 'all' || category === type)
    && (!query || [name, localizedName].some(value => value?.normalize('NFKC').toLocaleLowerCase().includes(query)))
    && (filter === 'all' || (filter === 'obtained' ? count > 0 : count === 0));
  const sets = (catalogue?.sets ?? []).map(set => ({ set, words: medalWords(official?.sets, set.id), progress: medalSetProgress(set, medalMap, owned) }))
    .filter(({ set, words, progress }) => matches(set.name, words?.name, set.type, progress.count))
    .sort((a, b) => (b.progress.completedAt ?? '').localeCompare(a.progress.completedAt ?? ''));
  const unknown: Medal[] = [...owned.keys()].filter(id => !medalMap.has(id)).map(id => ({ id, name: id, type: 'unknown', rarity: '', description: text('medals.unknown'), requirement: '', icon: null, advanced: null, origin: null }));
  const medals = selectedSet ? selectedSet.medals.flatMap(id => medalMap.get(id) ? [medalMap.get(id)!] : [])
    : [...(catalogue?.medals ?? []), ...unknown].filter(m => matches(m.name, medalWords(official?.medals, m.id)?.name, m.type, obtainedMedal(m, owned) ? 1 : 0));
  const switchView = (next: 'sets' | 'list') => { setView(next); setSetId(null); };

  return <ImportDialog title={text('medals.title', { name: account.doctor ?? text('doctor') })} onClose={onClose} className={styles.dialog}>
    <div className={styles.controls}>
      <div className={styles.switch} aria-label={text('medals.display')}>
        <button type="button" className="btn ghost" aria-pressed={view === 'sets'} onClick={() => switchView('sets')}>{text('medals.sets')}</button>
        <button type="button" className="btn ghost" aria-pressed={view === 'list'} onClick={() => switchView('list')}>{text('medals.list')}</button>
      </div>
      <p className={styles.total}>{text('medals.count', { count: owned.size })}</p>
    </div>
    {!fullCollection && <p className={styles.notice}>{text('medals.olderImport')}</p>}
    {!selectedSet && <div className={styles.filters}>
      <input type="search" aria-label={text('medals.search')} placeholder={text(view === 'sets' ? 'medals.searchSets' : 'medals.searchMedals')} value={search} onChange={e => setSearch(e.target.value)} />
      <StyledSelect label={text('medals.category')} value={category} onChange={setCategory} options={categoryOptions} renderOption={categoryLabel} renderValue={categoryLabel} />
      <StyledSelect label={text('medals.ownership')} value={filter} onChange={setFilter} options={[{ value: 'all', label: text('medals.all') }, { value: 'obtained', label: text('medals.obtained') }, { value: 'unobtained', label: text('medals.unobtained'), disabled: !fullCollection }]} />
    </div>}
    {error ? <div role="alert"><p>{text('medals.loadFailed')}</p><button type="button" className="btn ghost" onClick={() => setRetry(n => n + 1)}>{text('medals.retry')}</button></div>
      : !catalogue ? <p role="status">{text('medals.loading')}</p>
      : view === 'sets' ? <>
        <div className={styles.sets}>{sets.slice(0, shown).map(({ set, words, progress }) => <article className={styles.set} key={set.id}>
          <div className={styles.setArt} style={{ '--medal-set-color': set.color } as CSSProperties}>
            <span className={styles.completion}>{progress.complete ? text('medals.completed') : text('medals.progress', { count: progress.count, total: set.medals.length })}{progress.completedAt && <small>{day(progress.completedAt, locale)}</small>}</span>
            <SetArtwork set={set} medals={medalMap} owned={owned} fullCollection={fullCollection} official={official} />
          </div>
          <div className={styles.setInfo}>
            <h3 lang={words?.name ? official?.lang : 'en'}>{words?.name ?? set.name}</h3>
            <p lang={words?.description ? official?.lang : 'en'}>{words?.description ?? set.description}</p>
            <button type="button" className="btn ghost" onClick={() => { setSetId(set.id); setView('list'); }}>{text('medals.setList')}</button></div>
        </article>)}</div>
        {!sets.length && <p role="status">{text(owned.size && !fullCollection ? 'medals.noSetsDisplayed' : 'medals.noSets')}</p>}
        <LoadOnScroll shown={shown} total={sets.length} onMore={() => setShown(n => n + 40)} />
      </> : <>
        {selectedSet && <div className={styles.setHeading}><button type="button" className="btn ghost" onClick={() => switchView('sets')}>{text('medals.back')}</button><h3 lang={selectedName ? official?.lang : 'en'}>{selectedName ?? selectedSet.name}</h3></div>}
        <div className={styles.list}>{medals.slice(0, shown).map(medal => {
          const got = obtainedMedal(medal, owned);
          const trimmed = !!medal.advanced && owned.has(medal.advanced);
          const art = trimmed ? medalMap.get(medal.advanced!) ?? medal : medal;
          const words = medalWords(official?.medals, medal.id);
          const requirement = words?.requirement ?? medal.requirement;
          return <article className={`${styles.medal}${got ? '' : ` ${styles.missing}`}`} key={medal.id}>
            <Icon medal={art} owned={!!got} />
            <div>
              <h3 lang={words?.name ? official?.lang : 'en'}>{words?.name ?? medal.name}</h3>
              <p lang={words?.description ? official?.lang : medal.type === 'unknown' ? undefined : 'en'}>{words?.description ?? medal.description}</p>
              {requirement && <small lang={words?.requirement ? official?.lang : 'en'}>{requirement}</small>}
            </div>
            <span className={styles.status}>{text(got ? (trimmed || medal.origin ? 'medals.gotTrimmed' : 'medals.got') : fullCollection ? 'medals.unobtained' : 'medals.notInImport')}{got?.obtainedAt && <small>{day(got.obtainedAt, locale)}</small>}</span>
          </article>;
        })}</div>
        {!medals.length && <p role="status">{text('medals.none')}</p>}
        <LoadOnScroll shown={shown} total={medals.length} onMore={() => setShown(n => n + 40)} />
      </>}
  </ImportDialog>;
}
