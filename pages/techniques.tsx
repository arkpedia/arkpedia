import { useClassWord } from '@/components/operators/classStrings';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { withContentPage, withPageTransport } from '@/lib/content/server';
import PageMeta from '@/components/layout/PageMeta';
import { useRouter } from 'next/router';
import { useEffect, useMemo, useRef, useState } from 'react';
import PageHeader from '@/components/ui/PageHeader';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import StyledSelect from '@/components/ui/StyledSelect';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import FilterSheet, { INLINE_RESET, type ActiveFilter } from '@/components/ui/FilterSheet';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import OperatorGameIcon from '@/components/operators/OperatorGameIcon';
import OperatorFaces from '@/components/techniques/OperatorFaces';
import TechniqueRecord from '@/components/techniques/TechniqueRecord';
import { sourceKind, type SourceKind } from '@/components/techniques/SourceTag';
import { useQueryState } from '@/lib/hooks/useQueryState';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { packTechniquePage } from '@/lib/techniques/packTechniquePage';
import { restoreTechniquePage, techniqueSources } from '@/lib/techniques/techniquePage';
import { matchesSearch } from '@/lib/search/searchNormalize';
import { sortClasses } from '@/lib/operators/classOrder';
import { getClassIconPath } from '@/lib/operators/classBranchIcons';
import { shippedOperatorDirectory } from '@/lib/operators/operatorDirectory';
import { buildTechniqueDirectory, TechniqueGroup, TechniqueEntry } from '@/lib/techniques/buildTechniqueGroups';
import { TECHNIQUE_KINDS, techniqueKind, type TechniqueKind } from '@/lib/techniques/techniqueKinds';
import { useTechniqueText } from '@/components/techniques/useTechniqueText';

interface Props {
  groups: TechniqueGroup[];
  /** Each branch's class, for the Class filter: an entry names its branch, not its class.
   *  Releases compiled before this have none; finalize fills it where the operators can be
   *  read, and the filter hides where they cannot (an empty map). */
  branchClasses: Record<string, string>;
}

/** How many cards render before the list grows on scroll (components/ui/LoadOnScroll). */
const PAGE = 12;

const SOURCES = ['all', 'skill', 'talent', 'trait', 'module'] as const;
const SOURCE_LABEL = { all: 'source.any', skill: 'source.skill', talent: 'source.talent', trait: 'source.trait', module: 'source.module' } as const;
const SOURCE_SHORT = { skill: 'source.skillShort', talent: 'source.talentShort', trait: 'source.traitShort', module: 'source.moduleShort' } as const;

type Sort = 'kind' | 'count' | 'name';

export default function TechniquesPage({ groups, branchClasses }: Props) {
  const router = useRouter();
  const words = useTechniqueText();
  const official = useOfficialRecordNames();
  const classWord = useClassWord();
  const { t } = words;
  const [search, setSearch] = useQueryState('q');
  const [kindFilter, setKindFilter] = useQueryState('kind', 'all');
  const [rarityFilter, setRarityFilter] = useQueryState('rarity', 'all');
  const [classFilter, setClassFilter] = useQueryState('class', 'all');
  const [sourceRaw, setSource] = useQueryState('from', 'all');
  const [sortRaw, setSort] = useQueryState('sort', 'kind');
  const [openName, setOpenName] = useQueryState('t');
  // Deep links have no opener. Only a deliberate dismissal returns focus,
  // never a change of address or a transition to a different record.
  const opener = useRef<{ name: string; button: HTMLButtonElement; closing: boolean } | null>(null);
  useClientLayoutEffect(() => {
    const origin = opener.current;
    if (!origin || origin.name === openName) return;
    opener.current = null;
    if (!openName && origin.closing && origin.button.isConnected) origin.button.focus({ preventScroll: true });
  }, [openName]);

  function closeRecord() {
    if (opener.current) opener.current.closing = true;
    setOpenName('');
  }

  const source = (SOURCES as readonly string[]).includes(sourceRaw) ? sourceRaw as 'all' | SourceKind : 'all';
  const sort: Sort = sortRaw === 'count' || sortRaw === 'name' ? sortRaw : 'kind';

  // A link like /techniques?q=Burn (the "See more" on an operator's page, an enemy's status
  // popover) names one technique: open its record, with the list searched to it behind.
  useEffect(() => {
    if (!router.isReady || typeof router.query.t === 'string') return;
    const q = typeof router.query.q === 'string' ? router.query.q.trim().toLowerCase() : '';
    const named = q && groups.find((g) => g.name.toLowerCase() === q);
    if (named) setOpenName(named.name);
    // Once, when the address is first read; the setter is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady]);

  const classes = useMemo(() => sortClasses(Object.values(branchClasses)), [branchClasses]);
  const rarities = useMemo(
    () => Array.from(new Set(groups.flatMap((g) => g.entries.map((e) => e.rarity)).filter((r): r is number => r != null))).sort((a, b) => b - a),
    [groups],
  );
  const kinds = useMemo(() => {
    const present = new Set(groups.map((g) => techniqueKind(g.name, g.umbrellaNames)));
    return TECHNIQUE_KINDS.filter((k) => present.has(k));
  }, [groups]);

  const query = search.trim();
  /** Every technique with the operators the filters leave on it; one that keeps none drops. */
  const views = useMemo(() => {
    const keeps = (e: TechniqueEntry) =>
      (rarityFilter === 'all' || String(e.rarity) === rarityFilter)
      && (classFilter === 'all' || branchClasses[e.branchName ?? ''] === classFilter)
      && (source === 'all' || (e.viaBranch ? source === 'trait' : techniqueSources(e).some((b) => sourceKind(b) === source)));
    const out = groups.map((group) => {
      const kind = techniqueKind(group.name, group.umbrellaNames);
      const nameHit = !query || matchesSearch(group.name, query) || matchesSearch(words.name(group.name).text, query);
      const shown = group.entries.filter((e) => keeps(e) && (nameHit || matchesSearch(e.operatorName, query) || matchesSearch(official.operatorName(e.operatorName), query)));
      return { group, kind, shown, nameHit };
    }).filter((v) => v.shown.length > 0 && (kindFilter === 'all' || v.kind === kindFilter));
    const byName = (a: typeof out[number], b: typeof out[number]) => a.group.name.localeCompare(b.group.name);
    const byCount = (a: typeof out[number], b: typeof out[number]) => b.shown.length - a.shown.length || byName(a, b);
    return out.sort(sort === 'name' ? byName : sort === 'count' ? byCount
      : (a, b) => TECHNIQUE_KINDS.indexOf(a.kind) - TECHNIQUE_KINDS.indexOf(b.kind) || byCount(a, b));
  }, [groups, branchClasses, query, kindFilter, rarityFilter, classFilter, source, sort, words, official]);

  // The list grows as it is read, from its first batch again whenever the filters change.
  const listKey = [query, kindFilter, rarityFilter, classFilter, source, sort].join('|');
  const [shown, setShown] = useState({ key: listKey, count: PAGE });
  const visible = shown.key === listKey ? shown.count : PAGE;

  const totalOperators = useMemo(() => new Set(groups.flatMap((g) => g.entries.map((e) => e.operatorName))).size, [groups]);
  const operatorFilters = [
    rarityFilter !== 'all' ? `${rarityFilter}★` : null,
    classFilter !== 'all' ? classWord(classFilter) : null,
    source !== 'all' ? t(SOURCE_SHORT[source]) : null,
  ].filter(Boolean) as string[];

  // The phone's Filters sheet: a chip per filter that is on, and a hold over the list so a
  // filter pressed in the sheet cannot clamp the reader (the Anti-Page Jump rule).
  const hold = useSwitchHold('techniques');
  const activeFilters: ActiveFilter[] = [
    ...(kindFilter !== 'all' ? [{ key: 'kind', label: (TECHNIQUE_KINDS as readonly string[]).includes(kindFilter) ? words.kind(kindFilter as TechniqueKind) : kindFilter, remove: () => setKindFilter('all') }] : []),
    ...(rarityFilter !== 'all' ? [{ key: 'rarity', label: `${rarityFilter}★`, remove: () => setRarityFilter('all') }] : []),
    ...(classFilter !== 'all' ? [{ key: 'class', label: classWord(classFilter), remove: () => setClassFilter('all') }] : []),
    ...(source !== 'all' ? [{ key: 'from', label: t(SOURCE_LABEL[source]), remove: () => setSource('all') }] : []),
  ];
  function resetSheet() {
    for (const filter of activeFilters) filter.remove();
  }
  function resetFilters() {
    setSearch('');
    resetSheet();
  }

  const open = openName ? views.find((v) => v.group.name === openName) ?? null : null;
  const openGroup = open?.group ?? (openName ? groups.find((g) => g.name === openName) ?? null : null);

  return (
    <>
      <PageMeta title={t('page.title')} description={t('page.description')} path="/techniques" />
      <PageHeader stickyActions
        eyebrow={t('page.eyebrow')}
        title={t('page.heading')}
        sub={<>{t('page.sub', { techniques: groups.length, operators: totalOperators })}</>}
        actions={<div className="roster-controls technique-controls">
          <SearchInput className="roster-search" label={t('page.search')} name="technique-search"
            placeholder={t('page.searchPlaceholder')} value={search} onChange={setSearch} />
          <FilterSheet controlsClassName="roster-controls technique-controls" active={activeFilters} onReset={resetSheet} hold={hold} controls={<>
            {/* Independent pick-one chips, as on /operators: pressing the lit one clears it. */}
            <div className="roster-button-group technique-chip-row" role="group" aria-label={t('page.kind')}>
              {kinds.map((k) => (
                <button type="button" key={k} className="filter-chip" aria-pressed={kindFilter === k}
                  onClick={() => setKindFilter(kindFilter === k ? 'all' : k)}>
                  {words.kind(k)}
                </button>
              ))}
            </div>
            <div className="roster-rarity-class-row">
              <div className="roster-button-group" role="group" aria-label={t('page.rarity')}>
                {rarities.map((r) => (
                  <button type="button" key={r} className="filter-chip" aria-label={t('page.rarityStar', { rarity: r })} aria-pressed={rarityFilter === String(r)}
                    onClick={() => setRarityFilter(rarityFilter === String(r) ? 'all' : String(r))}>
                    {r}★
                  </button>
                ))}
              </div>
              {classes.length > 0 && (
                <div className="roster-button-group" role="group" aria-label={t('page.class')}>
                  {classes.map((c) => {
                    const icon = getClassIconPath(c);
                    return (
                      <button type="button" key={c} className="filter-chip roster-icon-chip" aria-label={classWord(c)} aria-pressed={classFilter === c}
                        onClick={() => setClassFilter(classFilter === c ? 'all' : c)}>
                        {icon && <OperatorGameIcon src={icon} label={classWord(c)} size={24} />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="roster-filter-row">
              <StyledSelect className="technique-source-select" label={t('page.where')} value={source}
                options={SOURCES.map((value) => ({ value, label: t(SOURCE_LABEL[value]) }))} onChange={(v) => setSource(v)} />
              <span className="toolbar-spacer" aria-hidden="true" />
              <SegmentedControl label={t('page.sortBy')} value={sort}
                options={[{ value: 'kind', label: t('page.sortKind') }, { value: 'count', label: t('page.sortCount') }, { value: 'name', label: t('page.sortName') }]}
                onChange={setSort} />
              <button type="button" className={`ghost ${INLINE_RESET}`} onClick={resetFilters}>{t('page.reset')}</button>
            </div>
          </>} />
        </div>}
      />

      <main>
        <div ref={hold.ref} style={hold.style}>
          {views.length === 0 ? (
            <div className="waiting-box">
              <h2>{t('page.none')}</h2>
              <p className="hint">{t('page.noneHint')}</p>
            </div>
          ) : (
            <>
              <p className="hint technique-tally">
                {views.length === groups.length ? t('page.all', { count: groups.length }) : t('page.some', { shown: views.length, count: groups.length })}
                {operatorFilters.length > 0 && t('page.operatorFilters', { filters: operatorFilters.join(' · ') })}
              </p>
              <ul className="directory-grid">
                {views.slice(0, visible).map(({ group, kind, shown: ops }) => (
                  <li key={group.name}>
                    <button type="button" className="btn-bare directory-card technique-card lift" aria-haspopup="dialog"
                      onClick={(event) => {
                        opener.current = { name: group.name, button: event.currentTarget, closing: false };
                        setOpenName(group.name);
                      }}>
                      <span className="technique-card-head">
                        <span className="entity-title entity-title-sm entity-title-name" lang={words.name(group.name).lang}>{words.name(group.name).text}</span>
                        <span className="technique-card-count">
                          {ops.length}{ops.length < group.entries.length && <span className="technique-card-of">/{group.entries.length}</span>}
                          <span className="visually-hidden">{t('page.operatorsHidden')}</span>
                        </span>
                      </span>
                      <span className="technique-card-kind">{[words.kind(kind), ...group.umbrellaNames.map(name => words.name(name).text)].join(' · ')}</span>
                      {group.definition && <span className="technique-card-definition" lang={words.definition(group.name, group.definition).lang}>{words.definition(group.name, group.definition).text}</span>}
                      <OperatorFaces faces={ops} max={7} />
                    </button>
                  </li>
                ))}
              </ul>
              <LoadOnScroll shown={visible} total={views.length} onMore={() => setShown({ key: listKey, count: visible + PAGE })} />
            </>
          )}
        </div>
      </main>

      {openGroup && (
        <TechniqueRecord
          key={openGroup.name}
          group={openGroup}
          kind={techniqueKind(openGroup.name, openGroup.umbrellaNames)}
          shown={open?.shown ?? []}
          filterSummary={(() => {
            const parts = [...operatorFilters, ...(query && open && !open.nameHit ? [t('page.quoted', { query })] : [])];
            return parts.length && open ? parts.join(' · ') : null;
          })()}
          branchClasses={branchClasses}
          onClose={closeRecord}
        />
      )}
    </>
  );
}

/** Each branch's class, from the roster. */
async function readBranchClasses(): Promise<Record<string, string>> {
  const { getAllOperators } = await import('@/lib/operators/operators');
  const out: Record<string, string> = {};
  for (const op of getAllOperators()) if (op.branch && op.class) out[op.branch] = op.class;
  return out;
}

TechniquesPage.restorePageProps = restoreTechniquePage;

export const getStaticProps = withPageTransport(withContentPage<Props>('/techniques', async () => {
  return { props: { groups: buildTechniqueDirectory(), branchClasses: await readBranchClasses() } };
}, {
  // A release compiled before the Class filter has no branchClasses: read them where the
  // roster is on disk, else leave the map empty and the filter hidden.
  finalize: async (props) => {
    if (!props.groups.some(group => group.name === 'Passive')) {
      const { passive } = await shippedOperatorDirectory();
      if (passive) props = { ...props, groups: [...props.groups, passive] };
    }
    return props.branchClasses ? props : { ...props, branchClasses: await readBranchClasses().catch(() => ({})) };
  },
}), packTechniquePage);
