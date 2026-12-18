import { usePageVisibility } from '@/lib/page-visibility/usePageVisibility';
import { stageHref } from '@/lib/stages/stageLinks';
import { useContentUrl } from '@/lib/content/context';
import Image from '@/components/content/ContentImage';
import Link from 'next/link';
import ContentCardLink, { MinistoryMark, NoMapNote } from '@/components/ui/ContentCardLink';
import { useRouter } from 'next/router';
import { useEffect, useMemo, useState } from 'react';
import { MODE_ORDER, StageModeCard, StageSummary } from '@/lib/stages/stageTypes';
import { useStageText } from './useStageText';
import { compareStageSummaries } from '@/lib/stages/stageSort';
import { matchesSearch, searchRelevance } from '@/lib/search/searchNormalize';
import SegmentedControl from '@/components/ui/SegmentedControl';
import SearchInput from '@/components/ui/SearchInput';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import { fetchAsset } from '@/lib/assets/assetRetry';
import { useOfficialEnemyStageNames } from '@/lib/i18n/useOfficialRecordNames';
import { useOfficialContentNames } from '@/lib/i18n/useOfficialStageText';

interface Props {
  cards: StageModeCard[];
  counts: Record<string, number>;
  /** The build's clock in unix seconds, so the first client render agrees with
   *  the markup before an effect re-reads the reader's own. */
  now: number;
}

/** Rounded down to the minute, so re-reading it is a no-op for React unless a
 *  minute has passed. */
const nowSeconds = () => Math.floor(Date.now() / 60000) * 60;

/** Stage hits shown under the cards. A search here is for finding one stage,
 *  not for browsing a chapter -- that is what the cards are for. */
const STAGE_HITS = 30;

/** Cards per press. All 150 at once is 146 banner images, each one a request to
 *  the image optimizer and a decode -- on a phone that is the whole page's
 *  budget spent before you have scrolled. The cap is on what is RENDERED, not on
 *  what is filtered, so the count above the grid still speaks for the whole
 *  set. */
const CARD_PAGE = 24;

/** Which tab the reader is on, remembered across a click into a chapter and
 *  back. */
const STORE_KEY = 'arkpedia.stages.mode';

function year(release: string | null): string {
  return release ? release.slice(0, 4) : '';
}

/**
 * The stages landing page: the game's modes as tabs, and everything the game
 * runs as its own banner, newest first.
 *
 * This replaced a two-pane rail that opened on 600 of 4,130 rows -- a list of
 * stage codes with no way to see what an event was. The rail's one advantage was
 * that it could search every stage from the front page, so the search box here
 * still does that: it filters the cards as you type and, once the index has
 * arrived, lists the stages that match underneath.
 */
export default function StageModeBrowser({ cards, counts, now }: Props) {
  const isListed = usePageVisibility().includes('is');
  const contentName = useOfficialContentNames();
  const words = useStageText();
  const { t } = words;
  const contentUrl = useContentUrl();
  const [mode, setMode] = useState('');
  const [search, setSearch] = useState('');
  const [clock, setClock] = useState(now);
  const { basePath } = useRouter();

  useEffect(() => {
    setClock(nowSeconds());
    try {
      const saved = sessionStorage.getItem(STORE_KEY);
      if (saved && (saved === '' || MODE_ORDER.includes(saved))) setMode(saved);
    } catch {
      // sessionStorage unavailable (private mode) -- the tab simply does not
      // carry across a click.
    }
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORE_KEY, mode);
    } catch {
      // as above
    }
  }, [mode]);

  // The 4,130-row index is 1.98MB, so it is fetched only once someone actually
  // searches -- the same file, and the same one-fetch-per-visit, the stage rail
  // used. Landing on this page downloads none of it.
  const [stages, setStages] = useState<StageSummary[] | null>(null);
  const wanted = search.trim().length > 0;
  /* The stage names, only once stages are listed under the search. */
  const stageNames = useOfficialEnemyStageNames(wanted);
  useEffect(() => {
    if (!wanted || stages) return;
    let live = true;
    fetchAsset(contentUrl(`${basePath}/stages-index.json`))
      .then((r) => (r.ok ? r.json() : null))
      .then((rows) => {
        if (!live || !Array.isArray(rows)) return;
        setStages((rows as StageSummary[]).slice().sort(compareStageSummaries));
      })
      .catch(() => {
        // Offline or blocked: the cards still filter, which is most of what the
        // box is for on this page.
      });
    return () => {
      live = false;
    };
  }, [contentUrl, wanted, stages, basePath]);

  const shown = useMemo(() => {
    const q = search.trim();
    return cards.filter((c) => {
      // A search looks at every mode, not at the tab in view -- the same rule the
      // stage rail follows for its chapter filter. Searching "1-7" from the
      // Annihilation tab found nothing, because the tab was still narrowing it.
      if (!q) return !mode || c.kind === mode;
      return matchesSearch(c.name, q) || matchesSearch(c.label, q) || matchesSearch(words.mode(c.kind), q);
    });
  }, [cards, mode, search, words]);

  const stageHits = useMemo(() => {
    const q = search.trim();
    if (!q || !stages) return [];
    return stages
      .filter((s) => !s.variantOf && (matchesSearch(s.code || '', q) || matchesSearch(s.name || '', q)))
      .sort(
        (a, b) =>
          Math.min(searchRelevance(a.code || '', q), searchRelevance(a.name || '', q)) -
          Math.min(searchRelevance(b.code || '', q), searchRelevance(b.name || '', q))
      );
  }, [stages, search]);

  // Narrowing the set starts the count over: 24 of the 79 side stories is a
  // page you scroll, but 24 of the 3 that match a search is all of them.
  const [cardLimit, setCardLimit] = useState(CARD_PAGE);
  useEffect(() => {
    setCardLimit(CARD_PAGE);
  }, [mode, search]);
  const visible = shown.slice(0, cardLimit);

  const tabs = MODE_ORDER.filter((kind) => counts[kind]);

  return (
    <div className="stage-modes">
      {/* The site's one pick-one control. It was a primary/ghost strip, which paints
          the chosen tab in the teal fill reserved for primary actions. */}
      <SegmentedControl
        className="stage-mode-tabs"
        label={t('modes.mode')}
        value={mode}
        onChange={setMode}
        options={[
          { value: '', label: t('modes.all') },
          ...tabs.map((kind) => ({
            value: kind,
            label: words.modeShort(kind) ?? words.mode(kind),
            ariaLabel: words.mode(kind),
            title: words.mode(kind),
          })),
        ]}
      />

      <div className="stage-mode-searchrow">
        <SearchInput
          className="stage-mode-search"
          label={t('modes.search')}
          placeholder={t('modes.searchPlaceholder')}
          value={search}
          onChange={setSearch}
        />
        <span className="stage-count">
          {t('modes.entries', { count: shown.length })}
        </span>
      </div>

      <div className="stage-mode-grid">
        {visible.map((card) => {
          const live = card.start && card.end && clock >= card.start && clock <= card.end;
          return (
            <ContentCardLink key={card.id} id={card.id} mapless={card.mapless} className="stage-mode-card rise-in">
              <span className="stage-mode-art">
                {card.art ? (
                  <Image
                    src={card.art}
                    alt=""
                    fill
                    sizes="(max-width: 700px) 100vw, (max-width: 1100px) 50vw, 340px"
                    /* The optimizer answers 400 for a filename holding an
                       apostrophe at this version, whatever the encoding, and a
                       400 here is a blank card. */
                    unoptimized={card.artRaw}
                  />
                ) : (
                  <span className="stage-mode-art-none">{card.label || words.modeShort(card.kind) || '--'}</span>
                )}
                {live && <span className="badge-live stage-mode-live">{t('modes.running')}</span>}
                {card.mapless && <NoMapNote />}
                {card.ministory && <MinistoryMark />}
              </span>
              <span className="stage-mode-meta">
                <span className="stage-mode-line">
                  {card.label && <span className="stage-mode-code">{card.label}</span>}
                  <span className="stage-mode-name" lang={contentName(card.id, card.name).lang}>{contentName(card.id, card.name).name}</span>
                </span>
                <span className="stage-mode-sub">
                  {words.mode(card.kind)}
                  {' · '}
                  {t('count.stage', { count: card.count })}
                  {year(card.release) && ` · ${year(card.release)}`}
                </span>
              </span>
            </ContentCardLink>
          );
        })}
        {shown.length === 0 && (
          <p className="hint stage-empty">
            {search.trim() ? t('modes.noMatch') : t('modes.empty')}
          </p>
        )}
      </div>

      <LoadOnScroll shown={visible.length} total={shown.length} onMore={() => setCardLimit((n) => n + CARD_PAGE)} />

      {wanted && (
        <section className="op-section stage-mode-stages">
          <div className="stage-section-head">
            <h2>{t('modes.matching')}</h2>
            <span className="stage-count">
              {stages ? t('count.stage', { count: stageHits.length }) : t('modes.loadingIndex')}
            </span>
          </div>
          <div className="stage-rows">
            {stageHits.slice(0, STAGE_HITS).map((s) => (
              <Link prefetch={false} key={s.slug} href={stageHref(s.slug, isListed)} className="stage-row">
                <span className="stage-row-ident">
                  <span className="stage-row-code">
                    {s.code || s.slug}
                    {s.hasBoss && <span className="stage-boss-badge">{t('list.boss')}</span>}
                  </span>
                  <span className="stage-row-name" lang={stageNames.stage(s.slug) ? stageNames.lang : undefined}>{stageNames.stage(s.slug) ?? s.name}</span>
                  <span className="stage-row-zone">
                    {s.contentLabel ? `${s.contentLabel} · ` : ''}
                    {s.contentName
                      ? <span lang={contentName(s.contentId, s.contentName).lang}>{contentName(s.contentId, s.contentName).name}</span>
                      : s.zoneName || ''}
                  </span>
                </span>
              </Link>
            ))}
            {stages && stageHits.length === 0 && <p className="hint stage-empty">{t('modes.noStage')}</p>}
            {stageHits.length > STAGE_HITS && (
              <p className="hint stage-provenance stage-rail-more">
                {t('modes.capped', { shown: STAGE_HITS, total: stageHits.length })}
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
