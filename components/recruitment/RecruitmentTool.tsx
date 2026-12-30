import { useReleaseTable } from '@/lib/content/context';
import SegmentedControl from '@/components/ui/SegmentedControl';
import Head from 'next/head';
import Image from '@/components/content/ContentImage';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { memo, useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import PipWindow, { isOperaBrowser, pipSupported, usePipWindow } from '@/components/ui/PipWindow';
import ThemeToggle from '@/components/layout/ThemeToggle';
import InfoPopover from '@/components/ui/InfoPopover';
import PageHeader from '@/components/ui/PageHeader';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import SearchInput from '@/components/ui/SearchInput';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { computeTagCombos, getRecruitmentTagCategories, RECRUITMENT_TIMES, recruitmentTimers, type GuaranteedCombo, type RecruitableOperator, type TagCombo } from '@/lib/gacha/recruitmentCalc';
import type { RecruitmentProps } from '@/lib/gacha/recruitmentPageData';
import { DEFAULT_RECRUITMENT_VIEW, MAX_RECRUITMENT_TAGS, readRecruitmentView, recruitmentViewHash, type RecruitmentViewState } from '@/lib/gacha/recruitmentViewState';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import type { OperatorPreviewItem } from '@/components/operators/OperatorPreview';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import { RECRUITMENT_TEXT } from './strings';
import { useFresh } from '@/lib/ui/useFresh';

/** The site languages whose official game client the tag table has. */
const CLIENT_TAGS: Record<string, 'jp' | 'kr' | 'cn'> = { ja: 'jp', ko: 'kr', 'zh-CN': 'cn' };

/** How long a press's marks stay on (styles/core/motion.css): past the third rare row's glint. */
const ARRIVAL_MS = 700;
/** The rows that light up as they arrive: the guaranteed 6★ and 5★ (an all-4★ is too common to). */
const RARE_ROWS = new Set(['recruit-rarity-6', 'recruit-rarity-5']);
const OperatorPreview = dynamic(() => import('@/components/operators/OperatorPreview').then(module => module.OperatorPreview), { ssr: false });

const POPOUT_SIZE = { width: 480, height: 760 };

/** Opera GX opens a Document PiP window that does not stay on top (isOperaBrowser). */
export default function RecruitmentTool({ operators, guaranteedCombos4, guaranteedCombos5, compact = false }: RecruitmentProps & { compact?: boolean }) {
  const t = useSiteText(RECRUITMENT_TEXT);
  const [view, setView] = useState(DEFAULT_RECRUITMENT_VIEW);
  /** The tags as the reader's last press left them, which arms the rare-tag moment below. */
  const [toggled, setToggled] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [supportsPinnedWindow, setSupportsPinnedWindow] = useState(false);
  const [operaBrowser, setOperaBrowser] = useState(false);
  const [operaPopoutAttempted, setOperaPopoutAttempted] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pipRef = useRef<Window | null>(null);
  const pip = usePipWindow(POPOUT_SIZE, 'recruit-pip-body');
  const [preview, setPreview] = useState<{ item: OperatorPreviewItem; inPip: boolean } | null>(null);
  const closePreview = useCallback(() => setPreview(null), []);
  useEffect(() => { if (!pip.isOpen) setPreview(current => current?.inPip ? null : current); }, [pip.isOpen]);
  /* The Anti-Page Jump hold for the view tabs (useSwitchHold): the calculator is half the
     cheat sheet's height, and Guarantee cheat sheet -> Calculator from the tab row clamped
     the reader 143px up at 1440. The page's own copy only: the pop-out window scrolls on
     its own, and one ref cannot follow two copies. */
  const viewHold = useSwitchHold('recruitment');

  useEffect(() => {
    // Opera is offered the regular window even though it has the API: its pinned
    // window does not stay on top, so the notice below says so instead.
    const opera = isOperaBrowser(navigator);
    setOperaBrowser(opera);
    setSupportsPinnedWindow(!opera && pipSupported() && !window.matchMedia('(pointer: coarse)').matches);
  }, []);

  useEffect(() => {
    if (pip.error) setSupportsPinnedWindow(false);
  }, [pip.error]);
  const { selectedTags, showAllPossibilities, activeSection, cheatSheetSearch } = view;
  const TAG_LABELS = useReleaseTable<{ tags: Record<string, Record<string, string>> }>('recruitment-tag-labels');
  // Tags read in the game client's words of the site's language, until the reader picks a tag
  // language of their own: the official client's (ja, ko, zh-CN), else Global's English.
  const { lang } = useContext(SiteTextContext);
  const tagLanguage = view.language ?? CLIENT_TAGS[lang] ?? 'en';
  const tagLabel = useCallback((tag: string) => (TAG_LABELS.tags as Record<string, Record<string, string>>)[tag]?.[tagLanguage] ?? tag, [tagLanguage, TAG_LABELS]);
  const categories = useMemo(() => getRecruitmentTagCategories(operators), [operators]);
  const allowedTags = useMemo(() => Object.values(categories).flat(), [categories]);

  useEffect(() => {
    const restore = () => setView(readRecruitmentView(window.location.hash, allowedTags));
    restore();
    setReady(true);
    window.addEventListener('hashchange', restore);
    return () => window.removeEventListener('hashchange', restore);
  }, [allowedTags]);

  useEffect(() => {
    if (!ready) return;
    const hash = recruitmentViewHash(view);
    if (window.location.hash !== hash) {
      // Preserve Next's history entry. Replacing avoids a Back step for every tag.
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}${hash}`);
    }
  }, [view, ready]);

  useEffect(() => {
    pipRef.current = pip.win;
    if (!pip.win) return;
    const doc = pip.win.document;
    doc.title = t('head.title');
    doc.documentElement.lang = 'en';
    const syncTheme = () => {
      const theme = document.documentElement.getAttribute('data-theme');
      if (theme) doc.documentElement.setAttribute('data-theme', theme);
      else doc.documentElement.removeAttribute('data-theme');
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, [pip.win, t]);

  useEffect(() => () => { pipRef.current?.close(); }, []);

  /* A chip's press paints before the combinations are recomputed from it: the chips read
     selectedTags, the results the deferred copy (328 ms per press in the field, 2026-10-27). */
  const shownTags = useDeferredValue(selectedTags);
  const combos = useMemo(() => computeTagCombos(shownTags, operators), [shownTags, operators]);
  const {visibleCombos,multiTagCombos,singleTagCombos}=useMemo(()=>{
    const visibleCombos=showAllPossibilities?combos:combos.filter(combo=>!comboShouldBeHidden(combo.operators));
    return {
      visibleCombos,
      multiTagCombos:sortByRarityPriority(visibleCombos.filter(combo=>combo.tags.length>1)),
      singleTagCombos:sortByRarityPriority(visibleCombos.filter(combo=>combo.tags.length===1)),
    };
  },[combos,showAllPossibilities]);
  /* The game's rare-tag moment (styles/core/motion.css): a 5★ or 6★ combination that the
     reader's own tag press brings in arrives lit, and the tag's slot locks in. Only the tags a
     press made count, so restored tags, the pop-out opening and a tab coming back play
     nothing, and a combination already shown never plays again. */
  const freshCombos = useFresh(Object.fromEntries([...multiTagCombos, ...singleTagCombos].filter((combo) => RARE_ROWS.has(getComboRarityInfo(combo.operators).colorClass)).map((combo) => [combo.tags.join('|'), 1])), toggled === shownTags.join('|'), ARRIVAL_MS);
  const freshTags = useFresh(Object.fromEntries(selectedTags.map((tag) => [tag, 1])), toggled === selectedTags.join('|'), ARRIVAL_MS);
  const openPreview=useCallback((operator:RecruitableOperator,inPip:boolean)=>setPreview({inPip,item:{name:operator.name,rarity:operator.rarity??6,icon:getOperatorIconPath(operator)}}),[]);

  const cheatSheetGroups = useMemo(() => {
    // Each target floor has its own minimal combinations; merge by tag set.
    const unique = new Map<string, GuaranteedCombo>();
    for (const combo of [...guaranteedCombos4, ...guaranteedCombos5]) {
      const tags = [...combo.tags].sort((a, b) => a.localeCompare(b));
      if (!unique.has(tags.join('|'))) unique.set(tags.join('|'), { ...combo, tags });
    }
    const groups = new Map<string, GuaranteedCombo[]>();
    const query = cheatSheetSearch.trim().toLowerCase();
    for (const combo of unique.values()) {
      if (query && !combo.tags.some((tag) => `${tag} ${tagLabel(tag)}`.toLowerCase().includes(query))) continue;
      const primary = combo.tags[0];
      if (!groups.has(primary)) groups.set(primary, []);
      groups.get(primary)!.push(combo);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([tag, entries]) => ({
      tag,
      entries: entries.sort((a, b) => cheatSheetTier(a) - cheatSheetTier(b) || a.operatorCount - b.operatorCount),
    }));
  }, [guaranteedCombos4, guaranteedCombos5, cheatSheetSearch, tagLabel]);

  function updateView(update: Partial<RecruitmentViewState>) {
    setView((current) => ({ ...current, ...update }));
  }

  function toggleTag(tag: string) {
    const next = selectedTags.includes(tag)
      ? selectedTags.filter((value) => value !== tag)
      : selectedTags.length < MAX_RECRUITMENT_TAGS ? [...selectedTags, tag] : selectedTags;
    setToggled(next.join('|'));
    setView((current) => ({ ...current, selectedTags: next }));
  }

  function openPopout() {
    setPopupBlocked(false);
    if (operaBrowser) setOperaPopoutAttempted(true);
    if (pip.win && !pip.win.closed) { pip.win.focus(); return; }
    if (popupRef.current && !popupRef.current.closed) { popupRef.current.focus(); return; }
    if (supportsPinnedWindow) {
      void pip.open();
      return;
    }
    // Keep this synchronous with the click so browsers can grant the popup.
    try {
      popupRef.current = window.open(`/recruitment/popout${recruitmentViewHash(view)}`, 'arkpedia-recruitment', 'popup,width=480,height=760,resizable=yes,scrollbars=yes');
      if (popupRef.current) {
        pip.clearError();
        popupRef.current.focus();
      }
      else setPopupBlocked(true);
    } catch {
      setPopupBlocked(true);
    }
  }

  function returnToPage() {
    pip.close();
    window.focus();
  }

  function renderTool(isCompact: boolean, inPip = false) {
    const otherPage = `${isCompact ? '/recruitment' : '/recruitment/popout'}${recruitmentViewHash(view)}`;
    return (
      <div className={`recruit-page${isCompact ? ' recruit-page-compact' : ''}`} style={{ '--recruit-text-size': `${view.textSize ?? 14}px` } as CSSProperties}>
        {isCompact ? (
          /* The pop-out and the always-on-top window are full-bleed by design: a
             narrow window beside the game, so they keep a compact header of their own. */
          <header className="recruit-header">
            <div className="recruit-heading">
              <Image src="/item-icons/recruitment_permit.png" alt="" width={30} height={30} />
              <div>
                <h1>{t('compact.title')}</h1>
                <p>Arkpedia</p>
              </div>
            </div>
            <div className="recruit-window-actions">
              {inPip ? <button type="button" className="ghost btn-sm" onClick={returnToPage}>{t('compact.returnToPage')}</button> : (
                <>
                  <ThemeToggle />
                  <Link prefetch={false} className="ghost btn-sm" href={otherPage}>{t('compact.fullPage')}</Link>
                </>
              )}
            </div>
          </header>
        ) : (
          <PageHeader
            eyebrow={t('eyebrow')}
            title={t('title')}
            sub={t('sub')}
          />
        )}

        <main className="recruit-main">
          {!isCompact && operaPopoutAttempted && (
            <p className="recruit-window-notice" role="status">{t('window.opera')}</p>
          )}
          {!isCompact && popupBlocked && (
            <p className="recruit-window-notice" role="status">
              {withSlots(t('window.blocked', { link: slot('link') }), { link: <a href={otherPage} target="_blank" rel="noopener noreferrer">{t('window.blockedLink')}</a> })}
            </p>
          )}
          {!isCompact && pip.error && !popupBlocked && (
            <p className="recruit-window-notice" role="status">
              {withSlots(t('window.fallback', { error: slot('error'), button: slot('button') }), { error: pip.error, button: <button type="button" className="recruit-text-button" onClick={openPopout}>{t('window.openRegular')}</button> })}
            </p>
          )}
          {!isCompact && pip.isOpen && (
            <p className="recruit-window-notice" role="status">
              {t('window.open')}{' '}
              <button type="button" className="recruit-text-button" onClick={returnToPage}>{t('window.close')}</button>
            </p>
          )}
          {isCompact && !inPip && (operaBrowser
            ? <p className="recruit-window-notice" role="status">{t('window.opera')}</p>
            : <p className="recruit-compact-note">{t('compact.note')}</p>)}

          <div className="recruit-preferences">
            <SegmentedControl label={t('tagLanguage')} value={tagLanguage} options={['en', 'jp', 'kr', 'cn'].map(value => ({ value: value as 'en' | 'jp' | 'kr' | 'cn', label: value.toUpperCase() }))} onChange={language => updateView({ language: language === (CLIENT_TAGS[lang] ?? 'en') ? undefined : language })} />
            <label>{t('textSize')} <input type="range" aria-label={t('textSizeLabel')} min="12" max="22" step="1" value={view.textSize ?? 14} onChange={e => updateView({ textSize: Number(e.target.value) })} />{t('textSizeValue', { size: view.textSize ?? 14 })}</label>
            {!isCompact && <button type="button" className="ghost btn-sm recruit-popout-button" onClick={openPopout}
              title={t(pip.isOpen ? 'popout.focus' : supportsPinnedWindow ? 'popout.onTop' : 'popout.regular')}>
              <PopoutIcon /> {t('popout.button')}
            </button>}
          </div>
          <div className="recruit-toolbar">
            <Tabs
              label={t('view')}
              id="recruit-view"
              value={activeSection}
              onChange={(section) => { if (!inPip) viewHold.capture(); updateView({ activeSection: section }); }}
              options={[{ value: 'calculator', label: t('view.calculator') }, { value: 'cheatsheet', label: t('view.cheatsheet') }]}
            />
            {!isCompact && <span className="recruit-pool-count">{t('poolCount', { count: operators.length })}</span>}
          </div>

          <div ref={inPip ? undefined : viewHold.ref} style={inPip ? undefined : viewHold.style}>
          {activeSection === 'calculator' ? (
            <div className="recruit-workspace" {...tabPanelProps('recruit-view', 'calculator')}>
              <section className="panel recruit-picker op-section" aria-labelledby="recruit-picker-title">
                <div className="recruit-section-heading">
                  <div className="recruit-help-heading"><h2 id="recruit-picker-title">{t('picker.title')} {isCompact && <span className="recruit-selection-count">{selectedTags.length}/5</span>}</h2><RecruitmentHelp /></div>
                  <button type="button" className="ghost btn-sm" disabled={!selectedTags.length} title={selectedTags.length ? undefined : t('picker.clearNothing')} onClick={() => updateView({ selectedTags: [] })}>{t('picker.clear')}</button>
                </div>
                <p className="recruit-help" id="recruit-selection-help">
                  {t(selectedTags.length === MAX_RECRUITMENT_TAGS ? 'picker.full' : 'picker.help')}
                </p>
                {!isCompact && <div className="recruit-selection" role="group" aria-label={t('picker.selected', { count: selectedTags.length, max: MAX_RECRUITMENT_TAGS })}>
                  {Array.from({ length: MAX_RECRUITMENT_TAGS }, (_, index) => selectedTags[index] ? (
                    <button type="button" key={index} data-slot-in={freshTags.mark(selectedTags[index])} onClick={() => toggleTag(selectedTags[index])} aria-label={t('picker.remove', { tag: selectedTags[index] })}>
                      <span>{tagLabel(selectedTags[index])}</span><span aria-hidden="true">×</span>
                    </button>
                  ) : <span key={index} className="recruit-empty-slot" aria-hidden="true">+</span>)}
                </div>}
                <div className="recruit-tag-groups" aria-describedby="recruit-selection-help">
                  <TagRow label={t('picker.qualification')} options={categories.qualifications} selectedTags={selectedTags} onToggle={toggleTag} tagLabel={tagLabel} />
                  <TagRow label={t('picker.position')} options={categories.positions} selectedTags={selectedTags} onToggle={toggleTag} tagLabel={tagLabel} />
                  <TagRow label={t('picker.class')} options={categories.classes} selectedTags={selectedTags} onToggle={toggleTag} tagLabel={tagLabel} />
                  <TagRow label={t('picker.traits')} options={categories.tags} selectedTags={selectedTags} onToggle={toggleTag} tagLabel={tagLabel} />
                </div>
                <p className="recruit-picker-footnote">{t('picker.footnote')}</p>
              </section>

              <section className="recruit-results op-section" aria-labelledby="recruit-results-title">
                <div className="recruit-section-heading">
                  <h2 id="recruit-results-title">{t('results.title')}</h2>
                  <span className="recruit-result-count" role="status">{t('results.count', { count: visibleCombos.length })}</span>
                </div>
                <label className="check recruit-results-filter">
                  <input type="checkbox" checked={!showAllPossibilities} onChange={(event) => updateView({ showAllPossibilities: !event.target.checked })} />
                  {t('results.priority')}
                </label>
                {!selectedTags.length ? (
                  <div className="recruit-empty-state">
                    <Image src="/item-icons/recruitment_permit.png" alt="" width={72} height={72} />
                    <h3>{t('results.startTitle')}</h3>
                    <p>{t('results.startLead')}</p>
                    <button type="button" className="ghost btn-sm" onClick={() => updateView({ activeSection: 'cheatsheet' })}>{t('results.browse')}</button>
                  </div>
                ) : !visibleCombos.length ? (
                  <div className="recruit-empty-state">
                    <h3>{t(combos.length ? 'results.noPriority' : 'results.noMatch')}</h3>
                    <p>{t(combos.length ? 'results.noPriorityLead' : 'results.noMatchLead')}</p>
                    {combos.length > 0 && <button type="button" className="ghost btn-sm" onClick={() => updateView({ showAllPossibilities: true })}>{t('results.showAll')}</button>}
                  </div>
                ) : (
                  <>
                    {multiTagCombos.length > 0 && <ComboGroup title={t('results.combined')} combos={multiTagCombos} hideTwoStars={!showAllPossibilities} onPreview={openPreview} tagLabel={tagLabel} inPip={inPip} arriving={freshCombos.keys} letter={freshCombos.letter} />}
                    {singleTagCombos.length > 0 && <ComboGroup title={t('results.single')} combos={singleTagCombos} hideTwoStars={!showAllPossibilities} onPreview={openPreview} tagLabel={tagLabel} inPip={inPip} arriving={freshCombos.keys} letter={freshCombos.letter} />}
                  </>
                )}
              </section>
            </div>
          ) : (
            <section className="panel recruit-cheatsheet op-section" {...tabPanelProps('recruit-view', 'cheatsheet')}>
              <div className="recruit-section-heading">
                <div className="recruit-help-heading"><h2 id="recruit-sheet-title">{t('sheet.title')}</h2><RecruitmentHelp /></div>
                <span className="recruit-sheet-legend"><span className="recruit-rarity-5">5★</span><span className="recruit-rarity-4">4★+</span></span>
              </div>
              <p className="recruit-help">{t('sheet.help')}</p>
              <SearchInput id="recruit-sheet-search" label={t('sheet.search')} className="recruit-search" placeholder={t('sheet.searchPlaceholder')} value={cheatSheetSearch} onChange={(value) => updateView({ cheatSheetSearch: value.slice(0, 100) })} />
              <p className="recruit-sheet-count" role="status">{t('sheet.count', { count: cheatSheetGroups.reduce((count, group) => count + group.entries.length, 0) })}</p>
              {cheatSheetGroups.length ? cheatSheetGroups.map(({ tag, entries }) => (
                <div key={tag} className="recruit-sheet-row">
                  <h3>{tagLabel(tag)}</h3>
                  <div className="recruit-sheet-pairings">
                    {entries.map((entry) => (
                      <button key={entry.tags.join('|')} type="button" className={`btn-bare recruit-sheet-pairing ${entry.minRarity >= 5 ? 'recruit-rarity-5' : 'recruit-rarity-4'}`} aria-label={t(entry.minRarity >= 5 ? 'sheet.show5' : 'sheet.show4', { tags: entry.tags.map(tagLabel).join(' + '), time: RECRUITMENT_TIMES.standard })} onClick={() => updateView({ selectedTags: entry.tags, activeSection: 'calculator', showAllPossibilities: false })}>
                        <span>{entry.tags.length === 1 ? t('sheet.alone') : t('sheet.with', { tags: entry.tags.slice(1).map(tagLabel).join(' + ') })}</span>
                        <span>{entry.minRarity >= 5 ? '5★' : '4★+'} <RecruitmentTime time={RECRUITMENT_TIMES.standard} /></span>
                      </button>
                    ))}
                  </div>
                </div>
              )) : (
                <div className="recruit-empty-state">
                  <h3>{t('sheet.noneTitle')}</h3>
                  <p>{t('sheet.noneLead')}</p>
                  <button type="button" className="ghost btn-sm" onClick={() => updateView({ cheatSheetSearch: '' })}>{t('sheet.clear')}</button>
                </div>
              )}
              <p className="recruit-picker-footnote">{t('sheet.footnote')}</p>
            </section>
          )}
          </div>
        </main>
        {preview?.inPip === inPip && <OperatorPreview key={preview.item.name} item={preview.item} onClose={closePreview} nativeModal />}
      </div>
    );
  }

  return (
    <>
      <Head>
        <title>{t(compact ? 'head.popoutTitle' : 'head.title')}</title>
        <meta name="description" content={t('head.description')} />
        {compact && <meta name="robots" content="noindex" />}
      </Head>
      {renderTool(compact)}
      {pip.isOpen && <PipWindow host={pip.host}>{renderTool(true, true)}</PipWindow>}
    </>
  );
}

function RecruitmentHelp() {
  const t = useSiteText(RECRUITMENT_TEXT);
  return (
    <InfoPopover label={t('help.title')}>
      <div className="recruit-guide">
        <strong>{t('help.title')}</strong>
        <p>{t('help.tags')}</p>
        <p>{t('help.drops')}</p>
        <p>
          <strong>{t('help.longest')}</strong><br />
          {t('help.robot', { time: RECRUITMENT_TIMES.robot })}<br />
          {t('help.starter', { time: RECRUITMENT_TIMES.starter })}<br />
          {t('help.standard', { time: RECRUITMENT_TIMES.standard })}
        </p>
        <p>{t('help.time')}</p>
        <p>{t('help.guarantee')}</p>
      </div>
    </InfoPopover>
  );
}

function RecruitmentTime({ time }: { time: string }) {
  return (
    <span className="recruit-time">
      <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <circle cx="8" cy="8" r="6.5" /><path d="M8 4v4l3 2" />
      </svg>
      {time}
    </span>
  );
}

// Preserve the calculator's existing priorities: 3★ risk hides the combination;
// Robots remain useful, and a pool made entirely of hidden 2★ has nothing to show.
function comboShouldBeHidden(operators: RecruitableOperator[]): boolean {
  return operators.some((operator) => operator.rarity === 3) || operators.every((operator) => operator.rarity === 2);
}

function cheatSheetTier(combo: GuaranteedCombo): number {
  return combo.minRarity >= 5 ? 0 : combo.maxRarity >= 5 ? 1 : 2;
}

function getComboRarityInfo(operators: RecruitableOperator[]): { colorClass: string; priority: number } {
  const rarities = operators.map((operator) => operator.rarity).filter((rarity): rarity is number => rarity != null);
  const allSame = (rarity: number) => rarities.length > 0 && rarities.every((value) => value === rarity);
  if (rarities.includes(6)) return { colorClass: 'recruit-rarity-6', priority: 0 };
  if (allSame(5)) return { colorClass: 'recruit-rarity-5', priority: 1 };
  if (allSame(4)) return { colorClass: 'recruit-rarity-4', priority: 2 };
  if (allSame(1)) return { colorClass: 'recruit-rarity-1', priority: 3 };
  if (allSame(3)) return { colorClass: 'recruit-rarity-3', priority: 4 };
  if (allSame(2)) return { colorClass: 'recruit-rarity-2', priority: 5 };
  return { colorClass: '', priority: 6 };
}

function sortByRarityPriority(combos: TagCombo[]): TagCombo[] {
  return [...combos].sort((a, b) => getComboRarityInfo(a.operators).priority - getComboRarityInfo(b.operators).priority);
}

function TagRow({ label, options, selectedTags, onToggle, tagLabel }: { tagLabel: (tag: string) => string; label: string; options: string[]; selectedTags: string[]; onToggle: (tag: string) => void }) {
  return (
    <fieldset className="recruit-tag-row">
      <legend>{label}</legend>
      <div className="recruit-tag-picker">
        {options.map((tag) => (
          <button key={tag} type="button" className="filter-chip" aria-pressed={selectedTags.includes(tag)} disabled={!selectedTags.includes(tag) && selectedTags.length >= MAX_RECRUITMENT_TAGS} onClick={() => onToggle(tag)}>
            {tagLabel(tag)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const ComboGroup=memo(function ComboGroup({ title, combos, hideTwoStars, onPreview, tagLabel, inPip, arriving, letter }: { tagLabel: (tag: string) => string; title: string; combos: TagCombo[]; hideTwoStars: boolean; onPreview: (operator: RecruitableOperator,inPip:boolean) => void; inPip:boolean; /** The combinations the reader's last tag press brought in (useFresh), in order. */ arriving: readonly string[]; letter: 'a' | 'b' }) {
  return (
    <div className="recruit-combo-block">
      <h3 className="recruit-combo-heading">{title}</h3>
      {combos.map((combo) => {
        const key = combo.tags.join('|');
        const order = arriving.indexOf(key);
        return <ComboRow key={key} combo={combo} hideTwoStars={hideTwoStars} onPreview={operator=>onPreview(operator,inPip)} tagLabel={tagLabel} arriving={order < 0 ? undefined : letter} order={order} />;
      })}
    </div>
  );
});

function ComboRow({ combo, hideTwoStars, onPreview, tagLabel, arriving, order }: { tagLabel: (tag: string) => string; combo: TagCombo; hideTwoStars: boolean; onPreview: (operator: RecruitableOperator) => void; /** Brought in by the reader's last tag press (useFresh). */ arriving?: 'a' | 'b'; order: number }) {
  const t = useSiteText(RECRUITMENT_TEXT);
  const { colorClass } = getComboRarityInfo(combo.operators);
  const sorted = combo.operators.filter((operator) => !hideTwoStars || operator.rarity !== 2).sort((a, b) => (a.rarity || 0) - (b.rarity || 0));
  return (
    <div className={`recruit-combo-row ${colorClass}`} data-combo-in={arriving} style={arriving ? { '--combo-i': order } as CSSProperties : undefined}>
      <div className="recruit-combo-summary">
        <div className="recruit-combo-tags">
          {combo.tags.map((tag, index) => <span key={tag}>{index > 0 && <span className="recruit-combo-plus">+</span>}{tagLabel(tag)}</span>)}
        </div>
        <span className="recruit-combo-range">
          {recruitmentTimers(sorted).map(({ target, time }) => (
            <span key={time} title={t('results.timer', { target })}>
              <span className="visually-hidden">{t('results.timer', { target })} </span>
              <span aria-hidden="true">{target}</span> <RecruitmentTime time={time} />
            </span>
          ))}
        </span>
      </div>
      <div className="recruit-combo-operators">
        {sorted.map((operator) => (
          <button type="button" key={operator.name} className="btn-bare recruit-combo-op" data-rarity={operator.rarity ? rarityLevel(operator.rarity) : undefined} aria-label={t('results.view', { name: operator.name })} aria-haspopup="dialog" onClick={() => onPreview(operator)}>
            <Image src={getOperatorIconPath(operator)} alt="" width={28} height={28} />
            <span>{operator.name}</span>
            {operator.rarity ? <Rarity n={rarityLevel(operator.rarity)} className="recruit-combo-op-rarity" /> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

function PopoutIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M14 3h7v7m0-7L11 13" /><path d="M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" /></svg>;
}
