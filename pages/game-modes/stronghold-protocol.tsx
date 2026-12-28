import { withContentPage, withPageTransport } from '@/lib/content/server';
import PageMeta from '@/components/layout/PageMeta';
import Image from '@/components/content/ContentImage';
import ModeMark from '@/components/stages/ModeMark';
import FilterSheet, { type ActiveFilter } from '@/components/ui/FilterSheet';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { STRONGHOLD_TEXT } from '@/components/gamemodes/strings';
import styles from '@/styles/gamemodes/reference.module.css';
import PageHeader from '@/components/ui/PageHeader';
import StyledSelect, { type SelectOption } from '@/components/ui/StyledSelect';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import SearchInput from '@/components/ui/SearchInput';
import { useNavOffset } from '@/lib/hooks/useNavOffset';
import { ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { alliancesForPicker, strongholdData, strongholdSeason } from '@/lib/gamemodes/stronghold';
import {
  packStrongholdGuide, restoreStrongholdGuide, type StrongholdGuideProps, type StrongholdSource,
} from '@/lib/gamemodes/strongholdPage';
import { strategyRestriction } from '@/lib/gamemodes/strongholdRoster';
import { operatorFunds, tierFunds } from '@/lib/gamemodes/strongholdPrice';
import { Badge, Funds } from '@/components/gamemodes/StrongholdIcons';
import { buildableAlliances } from '@/lib/gamemodes/strongholdPlaybook';
import { ISOMORPH_ITEM, isomorphItem, seasonOpening, type OpeningGuide } from '@/lib/gamemodes/strongholdOpening';
import StrongholdCompanion from '@/components/gamemodes/StrongholdCompanion';
import EnemyRecord from '@/components/enemies/EnemyRecord';
import RecordDialog from '@/components/ui/RecordDialog';
import XButton from '@/components/ui/XButton';
import { useOfficialEnemyStageNames, useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText, type SiteText } from '@/lib/i18n/useSiteText';
import { GAME_MODES_TEXT } from '@/components/game-modes/strings';
import { reducedMotion } from '@/lib/ui/reducedMotion';

// The seven tab shells stay linked to their tabs. Only the active one mounts its
// rows. Search and the facet choices live above them, shared across the whole guide.
const ROSTER = { nation: '', trait: '', tier: '', role: '', inGame: '' };
const LOOKUP = { ...ROSTER, itemTier: '', q: '', tab: 'operators' };

/** The one item whose entry opens its pairings; a record name, so it stays English. */
const ISOMORPH = 'Damazti Isomorph';

function hp(n: number | null, t: SiteText<typeof GAME_MODES_TEXT.messages>): string {
  if (n == null) return '--';
  return n >= 1000 ? t('hp.k', { count: Math.round(n / 1000).toLocaleString('en-GB') }) : t('hp.plain', { count: n });
}

/**
 * One collapsed row: art, name, and the figure it is ranked by. The whole row is the
 * button -- a small chevron would be a smaller target for no gain.
 *
 * `icon` omitted means no art slot at all, which is right for the decision panels where
 * nothing has art; `icon={null}` means the slot is there and draws a monogram, so a
 * panel where only some rows resolved still lines up.
 */
function Row({ name, localizedName, icon, trail, onOpen }: {
  name: string;
  localizedName?: { text: string; lang: string } | null;
  icon?: string | null;
  trail?: ReactNode;
  onOpen: (from: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      className="btn-bare gm-row"
      aria-haspopup="dialog"
      onClick={(e) => onOpen(e.currentTarget)}
    >
      {icon !== undefined && <Badge name={name} icon={icon} />}
      <span className="gm-rowname" lang={localizedName?.lang}>{localizedName?.text ?? name}</span>
      {trail}
    </button>
  );
}

/** Store the pool key and its position relative to the grid. */
interface Open {
  group: string;
  top: number;
  left: number;
  width: number;
}

const SHEET_WIDE = 760;

/** The row's position inside its own list, plus a width worth reading, kept on the
 *  list so it cannot hang off the end of one. */
function place(row: HTMLElement): { top: number; left: number; width: number } | null {
  const host = row.closest('.gm-anchor') as HTMLElement | null;
  if (!host) return null;
  const r = row.getBoundingClientRect();
  const h = host.getBoundingClientRect();
  // The host is the ceiling, with no floor allowed to beat it: on a phone the list is
  // narrower than SHEET_WIDE, and preferring the floor hung the sheet 3px off the panel.
  const width = Math.min(Math.max(r.width, SHEET_WIDE), h.width);
  const left = Math.max(0, Math.min(r.left - h.left, h.width - width));
  return { top: r.bottom - h.top, left, width };
}

const TABS = ['operators', 'alliances', 'strategies', 'items', 'enemies', 'tactical', 'bounty'] as const;
type TabId = typeof TABS[number];

/* Where a change should leave the reader. 'keep' defends the exact position, for a
   change that swaps content of comparable size. 'top' goes no further down than the
   head of the scene, for one that narrows a list to a fraction of itself. */
type Anchor = 'keep' | 'top' | 'section';

/** One choice in a facet dropdown. */
interface PickOption { id: string; name: string; n?: number | null; icon?: string | null; trail?: ReactNode }

/** A facet row on the site's one dropdown: the badge, the count and the price ride
 *  along in the render slots. */
type PickRow = SelectOption & { icon?: string | null; n?: number | null; trail?: ReactNode };

/**
 * One facet of the roster, as a dropdown that picks a single value.
 *
 * This replaced five rows of chips -- 23 alliances, six tiers, five in-game roles and
 * eleven roles, ninety-odd buttons -- which filled the screen with the machinery of
 * looking rather than with anything looked at. A closed dropdown says what it filters
 * and what it is filtered TO, in the width of the words.
 *
 * It is the site's StyledSelect (components/ui), which draws the alliance badges, the
 * counts and the tier prices through its render slots. It was a hand-built listbox of
 * its own, with 25px rows on the page's ground and the pre-token teal for the current
 * row: one of seven dropdowns on the site (2026-09-25 review, UI-13). The "all" row is
 * the first option (value ''), so clearing a facet is one more row of the same list.
 */
function Pick({ label, value, options, onChange }: {
  label: string;
  value: string | null;
  options: PickOption[];
  onChange: (id: string | null) => void;
}) {
  const rows: PickRow[] = [
    { value: '', label },
    ...options.map((o) => ({ value: o.id, label: o.name, icon: o.icon, n: o.n, trail: o.trail })),
  ];
  return (
    <StyledSelect<PickRow>
      /* .set marks a facet that is narrowing the roster, in teal ("on"): the bar has
         to say at a glance which of the five are doing something. */
      className={`gm-pickbox${value ? ' set' : ''}`}
      label={label}
      value={value ?? ''}
      options={rows}
      onChange={(id) => onChange(id || null)}
      menuMinWidth={220}
      renderOption={(o) => (
        <>
          {o.icon && <Badge name={o.label} icon={o.icon} />}
          <span className="gm-pickoptname">{o.label}</span>
          {o.trail}
          {o.n != null && <span className="gm-pick-n">{o.n}</span>}
        </>
      )}
      /* title, because the trigger is an equal share of the row and the longer role
         names ("Other Alliance Stacker") ellipsize inside it. */
      renderValue={(o) => (
        <>
          {o.icon && <Badge name={o.label} icon={o.icon} />}
          <span className="gm-pickbtnname" title={o.label}>{o.label}</span>
        </>
      )}
    />
  );
}

type GuideData = StrongholdGuideProps['data'];

function BossStats({ boss, modes }: { boss: GuideData['bosses'][number]; modes: GuideData['modes'] }) {
  const t = useSiteText(GAME_MODES_TEXT);
  const values = boss.hp_by_mode;
  // The legacy column keys are offset from the difficulty labels used in game.
  // Express and Standard never reach the hidden boss round.
  const rows = values && modes && boss.round_by_mode
    ? modes.flatMap(({ id, name, type }) => {
        const round = boss.round_by_mode?.[id];
        if (!round) return [];
        return [{ id, name, value: values[id], round, type }];
      }).sort((a, b) => a.type.localeCompare(b.type))
    : [
        ...(!boss.hidden ? [{ id: 'standard', name: t('bosses.standard'), value: boss.hp.training }] : []),
        { id: 'perilous', name: t('bosses.perilous'), value: boss.hp.standard },
        { id: 'dire', name: t('bosses.dire'), value: boss.hp.perilous },
        { id: 'ultimate', name: t('bosses.ultimate'), value: boss.hp.ultimate },
      ].map(row => ({ ...row, round: boss.round, type: '' }));
  return <div className="gm-bosshp">
    <p className="eyebrow gm-bosshp-kicker">
      {t(boss.hidden ? 'bosses.hiddenRound' : 'bosses.round', { round: boss.round })}
    </p>
    <div className={styles.hp}>
      {rows.map(row => <div key={row.id}>
        <span>{row.name}{row.round !== boss.round && <> · {t('bosses.atRound', { round: row.round })}</>}</span>
        <span className="gm-hp">{row.value == null ? '—' : t('hp.plain', { count: row.value.toLocaleString('en-US') })}</span>
      </div>)}
    </div>
    {boss.weight != null && <p className="gm-flavour">
      {t(boss.hidden ? 'bosses.hiddenWeight' : 'bosses.weight', { weight: boss.weight })}
    </p>}
  </div>;
}

export default function StrongholdProtocolPage({ data, picker }: StrongholdGuideProps) {
  /* One value each, not a list. The chips these replaced could stack, and in a year
     of the page nothing needed to: an operator has one tier and one in-game role, so
     two of either is a question about the roster rather than about an operator. The
     nation and the trait alliance are split because they were always read as two
     questions -- which Core am I building, which add-on am I feeding -- and one
     combined list of 23 made you find the divider yourself. */
  const officialNames = useOfficialRecordNames();
  const t = useSiteText(GAME_MODES_TEXT);
  const tr = useSiteText(STRONGHOLD_TEXT);
  const [lookup, update] = useQueryRecord(LOOKUP);
  const { nation, trait, tier, role, inGame, itemTier, q: query } = lookup;
  const tab = TABS.find(id => id === lookup.tab) ?? 'operators';
  const [open, setOpen] = useState<Open | null>(null);
  // Keep hidden names and search hits private until the reader asks for them.
  const [spoilers, setSpoilers] = useState(false);
  const [isoOpen, setIsoOpen] = useState(false);
  /** Which creature's handbook record is over the page, if any. */
  const [record, setRecord] = useState<{ slug: string | null; name: string; bossIndex?: number } | null>(null);
  const fromRecord = useRef<HTMLElement | null>(null);
  const fromPool = useRef<HTMLElement | null>(null);
  const dismissRecord = () => {
    setRecord(null);
    setIsoOpen(false);
    fromRecord.current?.focus({ preventScroll: true });
  };
  const enemyNames = useOfficialEnemyStageNames(tab === 'enemies' || !!query || record !== null);
  const localizedEnemyName = (slug: string | null | undefined) => {
    const text = enemyNames.enemy(slug);
    return text ? { text, lang: enemyNames.lang } : null;
  };
  /**
   * Closing a sheet must not yank the page upward.
   *
   * The sheet is absolutely positioned, so it never pushes the rows around, but an
   * absolute box hanging below its container still lengthens the document's scrollable
   * area. Read a long pool at the foot of the Enemies panel and you are scrolled into
   * height that exists only because the sheet is open. Close it and that height goes,
   * the browser clamps the scroll position to whatever is left, and the page appears
   * to jump to somewhere you were not.
   *
   * So the space is kept. On close, whatever height the document loses is added back
   * as padding under the page and the scroll position is restored, which leaves the
   * reader exactly where they were looking with empty space below them. The padding is
   * given up again the moment they scroll far enough up not to be standing on it, so
   * the page does not keep a permanent tail.
   *
   * Applied to the node rather than through state on purpose: it has to be in place in
   * the same frame the sheet leaves, and a re-render is a frame too late.
   */
  const sceneRef = useRef<HTMLElement>(null);
  /** The section bar, which sticks under the site nav, and a marker at its place in
   *  the flow (the bar's own box is wherever it is stuck). */
  const lookupRef = useRef<HTMLDivElement>(null);
  const lookupAnchorRef = useRef<HTMLSpanElement>(null);
  const navOffset = useNavOffset();
  const reserveRef = useRef(0);
  const sectionOffset = useRef({ height: 0, scroll: 0 });
  const basePadRef = useRef(0);
  /** Where the reader was before something shortened the page under them. */
  const heldAt = useRef<{ scroll: number; anchor: Anchor } | null>(null);
  /* Bumped by every hold so the restore runs after whatever render follows it,
     whether that was a tab, a sheet, a search or a filter. Batched with the caller's
     own setState, so it costs no extra render. */
  const [holdTick, setHoldTick] = useState(0);
  const hold = useCallback((anchor: Anchor = 'keep') => {
    heldAt.current = { scroll: window.scrollY, anchor };
    setHoldTick((t) => t + 1);
  }, []);
  const close = useCallback(() => { hold(); setOpen(null); }, [hold]);
  const dismissPool = useCallback(() => {
    close();
    fromPool.current?.focus({ preventScroll: true });
  }, [close]);
  /* The sheet the reader just opened, which unfurls from its row (styles/core/motion.css,
     U7). Set before
     paint, so its first frame is already the start. */
  const sheetRef = useRef<HTMLDivElement>(null);
  const openKey = open?.group ?? null;
  const [unfurling, setUnfurling] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (openKey) sheetRef.current?.focus({ preventScroll: true });
    if (!openKey || reducedMotion()) return;
    setUnfurling(openKey);
    const timer = window.setTimeout(() => setUnfurling(null), 300);
    return () => { window.clearTimeout(timer); setUnfurling(null); };
  }, [openKey]);

  /**
   * Narrowing anchors to the top of the scene rather than to where the reader stands.
   *
   * Defending the exact position is right for a change that swaps content of about the
   * same size, and wrong for one that cuts a hundred and twelve operators down to one.
   * There is nothing left to defend four thousand pixels down, and succeeding at it
   * means reserving four thousand pixels of nothing to stand on.
   *
   * Going to the top of the page instead is not right either, and that is the whole
   * lesson here: the search bar is sticky, so at any position past the top of the scene
   * it is already pinned to the top of the viewport, and the reader sees the bar with
   * results under it. Landing at zero unpins it, drops the heading and the companion
   * card back in above, and pushes everything down the screen. That reads as the page
   * jumping even though it went where it was told.
   *
   * So the anchor is the first position at which the bar is pinned: where the bar
   * sits in the flow, less the height it pins at (under the site nav). From anywhere
   * below, the bar does not move at all and only the results under it change, which
   * is what the reader just asked for. From above it, nothing moves. And it bounds
   * the reserve, which no longer depends on how far down the reader had gone before
   * typing.
   *
   * It used to be the top of the scene, which is 210px short of that: the bar dropped
   * from pinned to 256px down the screen and the companion card came back in above
   * it (2026-09-25 review, UC-10). Read from a zero-height marker in the flow just
   * before the bar, because the bar's own box is wherever it is stuck.
   */
  const narrow = (key: keyof typeof ROSTER | 'itemTier') => (value: string | null) => {
    hold('top');
    update({ [key]: value ?? '' });
  };

  /**
   * Put the reader back where they were, if the page moved them.
   *
   * Two ways to go about it, and only one of them holds.
   *
   * Watching the scroll and putting it back where it was assumes the browser has
   * already clamped by the time this runs, and it has not reliably: the position can
   * survive the layout and be corrected on the next frame, at which point the effect
   * has looked, seen nothing moved, and returned. That is a jump that arrives after
   * the code that was supposed to stop it.
   *
   * So the shortening is prevented instead of undone. The document's height is taken
   * before the change and again after, and whatever it lost is given straight back as
   * padding. There is then no frame in which the page is too short to hold the reader,
   * so nothing has to be clamped and nothing has to be restored. The scroll is put
   * back too, for the case where the browser was quick about it.
   *
   * The amount is worked out fresh every time, never summed. Adding up each shortfall
   * looks equivalent and is not: typing five letters into the search box is five
   * shortenings, so the reserve grew by the whole of the operator grid and the page
   * kept its original height as one long run of nothing to scroll through. What the
   * reader actually needs is for the document to reach the bottom of their viewport and
   * not one pixel further, which is a subtraction, not a running total. It also means
   * the reserve corrects itself: an over-reserve from an earlier change is given back
   * by the next one rather than carried.
   *
   * useLayoutEffect, not useEffect: this runs after the DOM has changed but before the
   * browser paints, so the page is never drawn short. The server runs neither, and the
   * ref guard means the first paint does not either, so there is no hydration mismatch
   * to warn about.
   */
  useLayoutEffect(() => {
    const was = heldAt.current;
    heldAt.current = null;
    if (!was || !sceneRef.current) return;
    /* The scene carries a padding of its own already, and writing a reserve over it
       takes away more than the reserve gives back whenever the shortfall is the smaller
       of the two. Read the real padding once, while nothing is reserved on top of it,
       and add to it from there. */
    if (!reserveRef.current) {
      basePadRef.current = parseFloat(getComputedStyle(sceneRef.current).paddingBottom) || 0;
    }
    /* Where the reader should end up. Read from the scene, which is statically
       positioned, so its offset is the same number whether or not the browser has
       already clamped the scroll out from under us. */
    const sceneTop = sceneRef.current.getBoundingClientRect().top + window.scrollY;
    const marker = lookupAnchorRef.current;
    const pinsAt = marker && lookupRef.current
      ? marker.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(lookupRef.current).top) || 0)
      : sceneTop;
    // Switching sections retains the exact scroll position. Reserve space above
    // the results so even the shortest section starts just below the pinned bar.
    // A fresh search moves back to the natural pin point and needs no spacer.
    if (marker && was.anchor !== 'keep') {
      const height = was.anchor === 'section' ? Math.max(0, was.scroll - Math.round(pinsAt)) : 0;
      sectionOffset.current = { height, scroll: was.scroll };
      marker.style.height = height ? `${height}px` : '';
    }
    const target = was.anchor === 'top' ? Math.min(was.scroll, Math.max(0, Math.round(pinsAt))) : was.scroll;
    /* What the page would measure with nothing reserved on it, and what a reader
       standing at the target needs it to reach. The gap between the two is the whole of
       the answer. Position zero is reachable on any page, so it never needs one. */
    const natural = document.documentElement.scrollHeight - reserveRef.current;
    let reserve = target > 0 ? Math.max(0, target + window.innerHeight - natural) : 0;
    const scene = sceneRef.current;
    const apply = () => {
      reserveRef.current = reserve;
      scene.style.paddingBottom = reserve ? `${basePadRef.current + reserve}px` : '';
    };
    apply();
    /* The page is never shorter than the viewport (a min-height on the layout), and
       that floor swallows the first part of a reserve: narrowed to one operator the
       content is 710px, the document measures its 1,000px floor, and a reserve worked
       out from that measure left the page 250px short of the target -- the reader
       landed at 0 and the pinned bar dropped 250px down the screen (measured
       2026-09-25). So check what the document actually reaches and top up the
       shortfall; once the content clears the floor, padding adds one for one. */
    for (let pass = 0; pass < 3 && target > 0; pass += 1) {
      const short = target + window.innerHeight - document.documentElement.scrollHeight;
      if (short <= 0) break;
      reserve += short;
      apply();
    }
    if (window.scrollY !== target) window.scrollTo(0, target);
  }, [holdTick]);

  // Keep the strip pinned when switching deep in the roster. A short section
  // (like Enemies) would otherwise appear thousands of pixels above the reader.
  const goTab = (id: TabId) => { hold('section'); setOpen(null); update({ tab: id }); };

  /* Handed back as the reader climbs off it. */
  useEffect(() => {
    const onScroll = () => {
      // On the first scroll back towards the header, return the space above
      // the results in one step, keeping the same content under the pointer.
      const { height, scroll } = sectionOffset.current;
      if (height && window.scrollY < scroll && lookupAnchorRef.current) {
        const y = Math.max(0, window.scrollY - height);
        sectionOffset.current = { height: 0, scroll: 0 };
        lookupAnchorRef.current.style.height = '';
        window.scrollTo({ top: y, behavior: 'instant' });
      }
      if (!reserveRef.current || !sceneRef.current) return;
      /* The same subtraction the reserve was set by, so climbing back up hands the
         space back a bit at a time instead of holding all of it until one point where
         it all goes at once. Only ever downward: growing it here would be this
         listener chasing its own scroll. */
      const natural = document.documentElement.scrollHeight - reserveRef.current;
      const wants = window.scrollY + window.innerHeight;
      const reserve = Math.min(reserveRef.current, Math.max(0, wants - natural));
      if (reserve === reserveRef.current) return;
      reserveRef.current = reserve;
      sceneRef.current.style.paddingBottom = reserve ? `${basePadRef.current + reserve}px` : '';
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const togglePool = (group: string, row: HTMLElement) => {
    if (open?.group === group) return close();
    fromPool.current = row;
    const at = place(row);
    setOpen(at ? { group, ...at } : null);
  };

  useEffect(() => {
    if (!open) return undefined;
    /* The record is in front, so Escape is its to answer first -- shutting the pool
       sheet out from under it would leave the record standing over nothing. */
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !record) dismissPool(); };
    // Anything outside the sheet dismisses it, except the row that opened it -- that
    // one toggles, and closing here first would make the toggle open it straight back.
    const onDown = (e: PointerEvent) => {
      const el = e.target as HTMLElement | null;
      /* The record counts as inside: it is opened FROM the sheet and reading it must
         not dismiss the pool it was opened from. */
      if (el?.closest('.gm-sheet') || el?.closest('.gm-pool') || el?.closest('.record-dialog-wrap')) return;
      close();
    };
    // Measured on open, so a resize would leave it hanging off its row. The sideways
    // -scrolling rail that also had to close it went with the alliance grid; every
    // list that still opens a sheet sits in normal page flow.
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', close);
    };
  }, [open, record, close, dismissPool]);

  /** Every role in the roster. Computed over all 112 rather than over a selection:
   *  the facets are how you make a selection, so they cannot depend on having made
   *  one. A role nobody has is still never offered. */
  const offered = useMemo(() => {
    const role = new Set<string>();
    const inGame = new Set<string>();
    for (const op of data.operators) {
      op.role.forEach((r) => role.add(r));
      inGame.add(op.in_game_role);
    }
    return { role: [...role].sort(), inGame: [...inGame].sort() };
  }, [data.operators]);

  /** Read off the items rather than hard-coded: a season that adds a kind of item
   *  should offer it here without anyone remembering to add it. */
  const itemFacets = useMemo(() => {
    const tiers = new Set<string>();
    for (const it of data.items) if (it.tier) tiers.add(it.tier);
    return { tiers: data.tiers.filter((t) => tiers.has(t)) };
  }, [data.items, data.tiers]);

  // The versioned shop carries each pairing, including variants of the same
  // equipment. Only the original shop needs the ID lookup from the opening guide.
  const isomorph = data.items.find(item => item.can_give_bond)
    ?? data.items.find(item => item.name === ISOMORPH);
  const isomorphPairs = useMemo(() => {
    const equipment = data.season?.version
      ? data.items.flatMap(item => item.alliance ? [{ item, alliance: item.alliance }] : [])
      : Object.keys(ISOMORPH_ITEM).flatMap(alliance => {
          const item = isomorphItem(data.items, alliance);
          return item ? [{ item, alliance }] : [];
        });
    return equipment.flatMap(({ item, alliance }) => {
      const row = picker.find(a => a.alliance === alliance);
      return row ? [{ alliance, allianceIcon: row.icon ?? null, item }] : [];
    }).sort((a, b) => a.alliance.localeCompare(b.alliance));
  }, [data.items, data.season?.version, picker]);

  const needle = query.trim().toLowerCase();

  /**
   * Searching the ATTRIBUTE, not just the name.
   *
   * "who hits drones" and "what refunds Funds" are the questions this page is opened
   * with, and neither is answerable from a list of names. The attribute text is where
   * those answers live, so it is part of the haystack.
   */
  const hits = (op: StrongholdGuideProps['data']['operators'][number]) => {
    if (!needle) return true;
    return (
      op.operator.toLowerCase().includes(needle)
      || officialNames.operatorName(op.operator).toLowerCase().includes(needle)
      || op.alliances.some(a => officialNames.factionName(a).toLowerCase().includes(needle))
      || (op.base_attribute || '').toLowerCase().includes(needle)
      || (op.promoted_attribute || '').toLowerCase().includes(needle)
      || op.alliances.some((a) => a.toLowerCase().includes(needle))
      || op.role.some((r) => r.toLowerCase().includes(needle))
      || op.in_game_role.toLowerCase().includes(needle)
    );
  };

  /**
   * The roster, filtered rather than highlighted.
   *
   * The grid this replaced dimmed non-matches instead of dropping them, because
   * removing rows would have broken what the grid was FOR -- reading one tier across
   * several alliance columns. There is no such structure to protect in a flat list:
   * every facet is an AND, a non-match is simply not shown, and the count in the
   * heading says how much of the roster is left.
   *
   * Every facet is an AND across facets and a single value within one, so there is no
   * combination of them that is empty by construction.
   */
  const visible = useMemo(() => {
    const rank = (t: string) => data.tiers.indexOf(t);
    return data.operators
      .filter((op) => {
        if (nation && !op.alliances.includes(nation)) return false;
        if (trait && !op.alliances.includes(trait)) return false;
        if (tier && op.tier !== tier) return false;
        if (inGame && op.in_game_role !== inGame) return false;
        if (role && !op.role.includes(role)) return false;
        return hits(op);
      })
      .sort((a, b) => rank(a.tier) - rank(b.tier) || a.operator.localeCompare(b.operator));
    // `hits` closes over `needle`, which is derived from query -- listed so the filter
    // re-runs on typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.operators, data.tiers, nation, trait, tier, inGame, role, needle, officialNames]);

  /** The alliance list answers the same box. `warning` is in the haystack because
   *  "does not stack" is a thing people search for by its own words. */
  const shownAlliances = useMemo(() => picker.filter((a) => {
    if (!needle) return true;
    return (
      a.alliance.toLowerCase().includes(needle)
      || officialNames.factionName(a.alliance).toLowerCase().includes(needle)
      || (a.effect || '').toLowerCase().includes(needle)
      || (a.warning || '').toLowerCase().includes(needle)
      || a.alliance_type.toLowerCase().includes(needle)
    );
  }), [picker, needle, officialNames]);

  // Search all sections even though only the active section mounts its rows.
  const has = (...parts: (string | null | undefined)[]) =>
    !needle || parts.some((t) => (t || '').toLowerCase().includes(needle));

  const shownStrategies = useMemo(
    () => data.strategies.filter((x) => has(x.leader, x.initiator, x.effect, x.warning, x.how_to_unlock, officialNames.operatorName(x.leader), x.initiator && officialNames.operatorName(x.initiator))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.strategies, needle, officialNames],
  );
  const shownItems = useMemo(
    () => data.items
      .filter((x) => !itemTier || x.tier === itemTier)
      .filter((x) => has(x.name, x.type, x.tier, x.base_effect, x.advanced_effect, x.description)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.items, needle, itemTier],
  );
  /** A pool matches on its own name or on any creature in it, so "Sarkaz" finds the
   *  pool that fields them even though the pool is not called that. */
  const shownGroups = useMemo(
    () => data.enemyGroups.filter((g) => has(g.group, g.description, ...g.enemies.flatMap((e) => [e.name, e.code, enemyNames.enemy(e.slug)]))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.enemyGroups, needle, enemyNames],
  );

  const availableBosses = data.bosses.map((b, i) => ({ b, i })).filter(({ b }) => spoilers || !b.hidden);
  const shownBosses = availableBosses.filter(({ b }) => has(b.name, b.code, enemyNames.enemy(b.slug)));
  const active: ActiveFilter[] = [];
  for (const key of Object.keys(ROSTER) as (keyof typeof ROSTER)[]) {
    const value = lookup[key];
    if (value) active.push({
      key, label: key === 'tier' ? t('roster.tier', { tier: value }) : key === 'nation' || key === 'trait' ? officialNames.factionName(value) : value,
      remove: () => narrow(key)(null),
    });
  }
  const filtersOn = !!(nation || trait || tier || role || inGame || itemTier || needle);
  /** Whether an alliance is one of the two currently picked, for the rows that light
   *  the alliance they were matched on. Two facets now, so it is no longer one list. */
  const litAlliance = (a: string) => a === nation || a === trait;

  /** How many rows each tab would show for the current search -- the badge that says
   *  where the answer lives before any tab is opened. Bosses ride the Enemies tab,
   *  and hidden bosses stay uncounted until spoilers are on, as everywhere. */
  const tabHits: Record<TabId, number> = {
    operators: visible.length,
    alliances: shownAlliances.length,
    strategies: shownStrategies.length,
    items: shownItems.length,
    enemies: shownGroups.length + shownBosses.length,
    tactical: data.tacticalDecisions.filter((d) => has(d.name, d.effect, d.warning, d.enemy, d.affects)).length,
    bounty: data.bountyDecisions.filter((d) => has(d.name, d.effect, d.warning, d.enemy, d.affects)).length,
  };
  const clearAll = () => {
    hold('top');
    update({ ...LOOKUP, tab });
  };
  // Use only art carried by this season. A tactical pledge names the operator
  // whose portrait represents it. The enemy tab must never reveal a hidden boss.
  const pledges = new Set(data.tacticalDecisions.map(d => d.name));
  const core = picker.find(a => a.alliance_type === 'Core' && a.icon);
  const member = data.operators.findLast(op => op.icon && core && op.alliances.includes(core.alliance));
  const art: Record<TabId, string | null | undefined> = {
    operators: data.operators.find(op => op.icon)?.icon,
    alliances: member?.icon ?? core?.icon,
    strategies: data.strategies.find(s => s.icon)?.icon,
    items: data.items.find(item => item.icon)?.icon,
    enemies: data.bosses.find(b => !b.hidden && b.icon)?.icon,
    tactical: data.operators.find(op => op.icon && pledges.has(`${op.operator}'s Pledge`))?.icon,
    bounty: data.bountyDecisions.find(d => d.icon)?.icon,
  };
  const selectedBoss = record?.bossIndex != null ? data.bosses[record.bossIndex] : null;
  const intro = selectedBoss && <BossStats boss={selectedBoss} modes={data.modes} />;

  const sheet = () => {
    if (!open) return null;
    const g = data.enemyGroups.find(group => group.group === open.group);
    if (!g) return null;
    return (
      /* Keyed on the row, so opening another starts afresh from its line. */
      <div
        key={openKey ?? undefined}
        ref={sheetRef} tabIndex={-1}
        data-gm-sheet={unfurling === openKey || undefined}
        className="gm-sheet wide"
        style={{ top: open.top, left: open.left, width: open.width }}
        role="dialog"
        aria-modal="false"
        aria-label={g.group}
      >
        <XButton className="gm-sheetclose" onClick={dismissPool} label={t('sp.close')} />
        <div className="gm-sheethead">
          <Badge name={g.group} icon={g.icon ?? null} />
          <div className="gm-modaltitle">
            <div className="eyebrow">{t('enemies.poolEyebrow')}</div>
            <h3 className="entity-title entity-title-xs">{g.group}</h3>
          </div>
          <span className="gm-tag">{g.enemies.length}</span>
        </div>
        {g.description && <p className="gm-effect">{g.description}</p>}
        {/* Faces, not a table of names. Thirty-five rows of code-plus-name was
            a wall of text for a list whose whole job is "do I recognise this
            thing", and the picture answers that faster than the name does.
            Pressing one opens the handbook's record for it -- the stats, the
            immunities and the stages, which is what you wanted the name FOR. */}
        <div className="enemy-faces">
          {g.enemies.map((e, index) => {
            const localized = localizedEnemyName(e.slug);
            const name = localized?.text ?? e.name;
            return (
              <button
                key={`${e.code}-${index}`}
                type="button"
                className="btn-bare enemy-face"
                title={`${e.code ? `${e.code} · ` : ''}${name}`}
                aria-label={`${name}${e.code ? `, ${e.code}` : ''}`}
                lang={localized?.lang}
                /* A creature with no handbook record cannot open a detail panel. */
                disabled={!e.slug}
                onClick={event => { fromRecord.current = event.currentTarget; if (e.slug) setRecord({ slug: e.slug, name: e.name }); }}
              >
                {e.icon && <Image src={e.icon} alt="" width={72} height={72} unoptimized />}
                <b>{e.code}</b>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <>
      <PageMeta title={t('sp.title')} description={t('sp.description')} path="/gamemodes/stronghold-protocol" />

      <PageHeader slim inlineTrail className={styles.header}
        back={{ href: '/game-modes', label: t('sp.eyebrowLink') }}
        eyebrow={<>
          <ModeMark name="stronghold-protocol.webp" className="head-mark" />
          {data.season ? <>{data.season.name.replace(/^Stronghold Protocol: /, '')} · {data.season.client === 'cn' ? 'CN' : t('sp.global')}
            {data.season.provisional && <> · {tr('season.provisional')}</>}</> : t('sp.eyebrowLink')}
        </>}
        title={t('sp.heading')}
        actions={<StrongholdCompanion data={data} picker={buildableAlliances(picker)} />}
      />

      {/* gm-mode scopes this page's larger icons. It must stay OFF the companion,
          which shares every gm- class with this page and is drawn at 390px. */}
      <main id="main" className="terminal-scene gm-mode" ref={sceneRef}>

      <span className="gm-lookup-anchor" ref={lookupAnchorRef} aria-hidden="true" />
      {/* Sticks under the site nav, measured (lib/hooks/useNavOffset): at `top: 0` it
          spent the page under the fixed nav, and not one of the seven tabs could be
          clicked once it pinned. */}
      <div className="gm-lookup" ref={lookupRef} style={navOffset == null ? undefined : { top: navOffset }}>
        <Tabs
          className={styles.sections}
          label={t('sp.sections')}
          id="gm-section"
          value={tab}
          onChange={goTab}
          options={TABS.map(id => ({
            value: id,
            label: <span className={styles.slice}>
              {art[id] && <Image src={art[id]} alt="" width={180} height={180} unoptimized
                onError={event => { event.currentTarget.hidden = true; }} />}
              {id === 'alliances' && member && core?.icon &&
                <Image className={styles.emblem} src={core.icon} alt="" width={40} height={40} unoptimized />}
              <span className={styles.caption}>{t(`tab.${id}`)}</span>
              {needle && <span className={styles.count}>{tabHits[id]}</span>}
            </span>,
          }))}
        />
        <div className="gm-searchrow">
          {/* The site's one search field (components/ui/SearchInput), which also keeps
              the browser out of it: autocomplete and spellcheck are off there, because
              a remembered string once came back as a suggestion that looked like the
              page rendering markup, and operator names are not words. */}
          <SearchInput
            className="gm-search"
            name="stronghold-search"
            label={t('sp.search')}
            value={query}
            onChange={q => { hold('top'); setOpen(null); update({ q }); }}
            placeholder={t('sp.searchPlaceholder')}
          />
          {tab === 'operators' && <div className={styles.facets}>
            <FilterSheet active={active} onReset={() => update(ROSTER)} hold={{ capture: () => hold() }}
              controlsClassName="gm-filterbar" controls={<>
                <Pick
                  label={t('roster.nations')}
                  value={nation}
                  onChange={narrow('nation')}
                  options={picker.filter((a) => a.alliance_type === 'Core')
                    .map((a) => ({ id: a.alliance, name: officialNames.factionName(a.alliance), n: a.operators, icon: a.icon }))}
                />
                <Pick
                  label={t('roster.traits')}
                  value={trait}
                  onChange={narrow('trait')}
                  options={picker.filter((a) => a.alliance_type === 'Add-on')
                    .map((a) => ({ id: a.alliance, name: officialNames.factionName(a.alliance), n: a.operators, icon: a.icon }))}
                />
                <Pick
                  label={t('roster.tiers')}
                  value={tier}
                  onChange={narrow('tier')}
                  /* The price rides along, because "what does tier V cost" is a question you
                     ask before picking one -- it was on the chips for the same reason. */
                  options={data.tiers.map((tier) => ({
                    id: tier,
                    name: t('roster.tier', { tier }),
                    trail: <Funds n={tierFunds(data.tierCosts, tier)} title={t('roster.tierCost', { tier, funds: String(tierFunds(data.tierCosts, tier)) })} />,
                  }))}
                />
                <Pick
                  label={t('roster.inGameRoles')}
                  value={inGame}
                  onChange={narrow('inGame')}
                  options={offered.inGame.map((r) => ({ id: r, name: r }))}
                />
                <Pick
                  label={t('roster.roles')}
                  value={role}
                  onChange={narrow('role')}
                  options={offered.role.map((r) => ({ id: r, name: r }))}
                />
            </>} />
          </div>}
          <button type="button" className="ghost gm-clear" hidden={!filtersOn} onClick={clearAll}>
            {t('sp.clearAll')}
          </button>
        </div>
      </div>

      {/* --- the roster ------------------------------------------------------- */}
      <section className={styles.section} data-tab="Operators" hidden={tab !== 'operators'} {...tabPanelProps('gm-section', 'operators')}>
        {tab === 'operators' && <>
        <div className="stage-section-head op-section">
          <h2>{t('roster.heading')}</h2>
          {/* The count, as the Items panel says it. "tier - cost - what it does" was a
              key to the columns, which the columns say for themselves. */}
          <span className={styles.results}>
            {filtersOn ? t('sp.of', { shown: visible.length, total: data.operators.length }) : data.operators.length}
          </span>
        </div>
        {visible.length === 0 ? (
          <p className="hint gm-empty">
            {t('roster.none')} <button type="button" className="ghost" onClick={clearAll}>{t('roster.clear')}</button>
          </p>
        ) : (
          <div className="gm-oplist">
            {visible.map((op) => {
              const cost = operatorFunds(op, data.tierCosts);
              return (
                <article key={op.operator} className="gm-oprow">
                  <span className="gm-opwho">
                    <Badge name={op.operator} icon={op.icon} />
                    <span className="gm-opname">
                      <b lang={officialNames.operator(op.operator) ? officialNames.lang : undefined}>{officialNames.operatorName(op.operator)}</b>
                      {/* The game's own class first, then what it is editorially FOR.
                          Both, because "Prep" and "Refund" answer different questions. */}
                      <span className="gm-oproles">
                        {[op.in_game_role, ...op.role].filter(Boolean).join(' \u00b7 ')}
                      </span>
                    </span>
                  </span>

                  {/* Tier and price together: the tier is what the shop sorts by and
                      the price is what it costs, and one without the other is half an
                      answer. `stated` marks the one operator whose price is not its
                      tier's. */}
                  <span className="gm-opcost">
                    <span className="gm-optier" title={t('roster.dispatchTier', { tier: op.tier })}>{op.tier}</span>
                    <Funds
                      n={cost.funds}
                      title={cost.stated
                        ? t('roster.statedCost', { operator: op.operator, funds: String(cost.funds), tier: op.tier })
                        : t('roster.tierCost', { tier: op.tier, funds: String(cost.funds) })}
                    />
                  </span>

                  <span className="gm-opfeeds">
                    {op.alliances.map((a) => (
                      <span
                        key={a}
                        className={`gm-feed${litAlliance(a) ? ' lit' : ''}`}
                        lang={officialNames.faction(a) ? officialNames.lang : undefined}
                      >
                        {officialNames.factionName(a)}
                      </span>
                    ))}
                  </span>

                  {/* The reason the page exists. Not the operator's normal skill --
                      this is the Stronghold attribute, which is the only thing that
                      acts in this mode. Promoted sits under it, dimmer, because it is
                      the same operator later rather than a second operator. */}
                  <div className="gm-opwhat">
                    <p className="gm-effect">{op.base_attribute}</p>
                    {cost.stated && (
                      <p className="gm-flavour">
                        {t('roster.costsInstead', { funds: String(cost.funds), tierFunds: String(tierFunds(data.tierCosts, op.tier)) })}
                      </p>
                    )}
                    {op.promoted_attribute && (
                      <p className="gm-effect promoted">
                        <span className="gm-gainlabel">{t('roster.promoted')}</span> {op.promoted_attribute}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        </>}
      </section>

      {/* --- the alliances ---------------------------------------------------- */}
      <section className={styles.section} data-tab="Alliances" hidden={tab !== 'alliances'} {...tabPanelProps('gm-section', 'alliances')}>
        {tab === 'alliances' && <>
        <div className="stage-section-head op-section">
          <h2>{t('alliances.heading')}</h2>
          <span className={styles.results}>
            {needle ? t('sp.of', { shown: shownAlliances.length, total: picker.length }) : picker.length}
          </span>
        </div>
        {shownAlliances.length === 0 ? (
          <p className="hint gm-empty">{t('alliances.none')}</p>
        ) : (
          <div className="gm-oplist">
            {shownAlliances.map((a) => (
              <article
                key={a.alliance}
                className={`gm-oprow${litAlliance(a.alliance) ? ' lit' : ''}`}
              >
                <span className="gm-opwho">
                  <Badge name={a.alliance} icon={a.icon} />
                  <span className="gm-opname">
                    <b lang={officialNames.faction(a.alliance) ? officialNames.lang : undefined}>{officialNames.factionName(a.alliance)}</b>
                    <span className="gm-oproles">{a.alliance_type}</span>
                  </span>
                </span>

                {/* How many DIFFERENT operators have to be on the field. Without it the
                    bonus text reads as though it were always on. */}
                <span className="gm-opcost">
                  {a.operators_to_activate != null && (
                    <span className="gm-optier" title={t('alliances.needs', { count: a.operators_to_activate })}>
                      {a.operators_to_activate}&times;
                    </span>
                  )}
                  <span className="gm-feed">{t('alliances.ops', { count: a.operators })}</span>
                </span>

                <span className="gm-opfeeds" />

                <div className="gm-opwhat">
                  <p className="gm-effect">{a.effect || t('alliances.noBonus')}</p>
                  {a.warning && <p className="gm-warn">{a.warning}</p>}
                </div>
              </article>
            ))}
          </div>
        )}
        </>}
      </section>

      {/* --- the other five --------------------------------------------------- */}
      <section className={styles.section} data-tab="Strategies" hidden={tab !== 'strategies'} {...tabPanelProps('gm-section', 'strategies')}>
        {tab === 'strategies' && <>
        <div className="stage-section-head op-section">
          <h2>{t('strategies.heading')}</h2>
          <span className={styles.results}>
            {needle ? t('sp.of', { shown: shownStrategies.length, total: data.strategies.length }) : data.strategies.length}
          </span>
        </div>
        {/* Laid out in full, the same shape as an operator's row. These were rows you
            clicked open one at a time, which made comparing two leaders a memory
            exercise -- and what a strategy IS is its effect text. */}
        {shownStrategies.length === 0 && <p className="hint gm-empty">{t('strategies.none')}</p>}
        <div className="gm-oplist">
          {shownStrategies.map((s) => {
            const restriction = strategyRestriction(s.inactive_modes);
            return (
            <article key={s.leader} className="gm-oprow">
              <span className="gm-opwho">
                <Badge name={s.leader} icon={s.icon} />
                <span className="gm-opname">
                  <b lang={officialNames.operator(s.leader) ? officialNames.lang : undefined}>{officialNames.operatorName(s.leader)}</b>
                  {s.initiator && s.initiator !== s.leader && (
                    <span className="gm-oproles">{officialNames.operatorName(s.initiator)}</span>
                  )}
                </span>
              </span>
              <span className="gm-opcost">
                {s.life_points != null && (
                  <span className="gm-optier" title={t('strategies.lifeTitle', { count: s.life_points })}>
                    {t('strategies.life', { count: s.life_points })}
                  </span>
                )}
              </span>
              <span className="gm-opfeeds" />
              <div className="gm-opwhat">
                <p className="gm-effect">{s.effect}</p>
                {restriction && <p className="gm-warn">{tr(restriction)}</p>}
                {s.warning && <p className="gm-warn">{s.warning}</p>}
                {s.how_to_unlock && <p className="gm-flavour">{s.how_to_unlock}</p>}
              </div>
            </article>
          ); })}
        </div>
        </>}
      </section>

      <section className={styles.section} data-tab="Items" hidden={tab !== 'items'} {...tabPanelProps('gm-section', 'items')}>
        {tab === 'items' && <>
        <div className="stage-section-head op-section">
          <h2>{t('items.heading')}</h2>
          <span className={styles.results}>
            {needle ? t('sp.of', { shown: shownItems.length, total: data.items.length }) : data.items.length}
          </span>
        </div>
        {/* The same bar the roster has. Tier only: kind was three Arts pieces against
            fifty-six Equipment, which is not a cut anybody needs to make. */}
        <div className="gm-filterbar gm-itemfilter">
          <Pick
            label={t('roster.tiers')}
            value={itemTier}
            onChange={narrow('itemTier')}
            options={itemFacets.tiers.map((tier) => ({
              id: tier,
              name: t('roster.tier', { tier }),
              n: data.items.filter((x) => x.tier === tier).length,
            }))}
          />
        </div>
        {shownItems.length === 0 && <p className="hint gm-empty">{t('items.none')}</p>}
        <div className="gm-oplist">
          {shownItems.map((it) => (
            <article key={it.gameId ?? it.name} className="gm-oprow">
              {/* The Isomorph is the one item whose entry cannot be read on its own:
                  what it becomes depends on the equipment beside it, and neither the
                  item nor the equipment says so. Its name opens the table instead. */}
              {it === isomorph ? (
                <button
                  type="button"
                  className="btn-bare gm-opwho gm-isoopen"
                  onClick={event => { fromRecord.current = event.currentTarget; setIsoOpen(true); }}
                  title={t('items.pairingsTitle')}
                >
                  <Badge name={it.name} icon={it.icon} />
                  <span className="gm-opname">
                    <b>{it.name}</b>
                    <span className="gm-oproles">{it.type} &middot; {t('items.pairings', { count: isomorphPairs.length })}</span>
                  </span>
                </button>
              ) : (
                <span className="gm-opwho">
                  <Badge name={it.name} icon={it.icon} />
                  <span className="gm-opname">
                    <b>{it.name}</b>
                    <span className="gm-oproles">{it.type}</span>
                  </span>
                </span>
              )}
              <span className="gm-opcost">
                {it.tier && <span className="gm-optier" title={t('items.appears', { tier: it.tier })}>{it.tier}</span>}
                {it.price != null && <Funds n={it.price} title={t('items.price', { funds: it.price })} />}
              </span>
              <span className="gm-opfeeds" />
              <div className="gm-opwhat">
                {it.base_effect && <p className="gm-effect">{it.base_effect}</p>}
                {it.advanced_effect && (
                  <p className="gm-effect promoted">
                    <span className="gm-gainlabel">{t('items.advanced')}</span> {it.advanced_effect}
                  </p>
                )}
                {it.description && <p className="gm-flavour">{it.description}</p>}
              </div>
            </article>
          ))}
        </div>
        </>}
      </section>

      <section className={styles.section} data-tab="Enemies" hidden={tab !== 'enemies'} {...tabPanelProps('gm-section', 'enemies')}>
        {tab === 'enemies' && <>
        <div className="stage-section-head op-section">
          <h2>{t('enemies.heading')}</h2>
          <span className={styles.results}>
            {needle ? t('sp.of', { shown: shownGroups.length, total: data.enemyGroups.length }) : data.enemyGroups.length}
          </span>
        </div>
        {shownGroups.length === 0 && <p className="hint gm-empty">{t('enemies.none')}</p>}
        {/* The pool's OWN glyph, at the size the game draws it, and no name beside it.
            Seven pools whose names are all "Tactical Training/<something>" spent most
            of a row repeating the two words they share; the glyph is what the mode's
            selector shows and what a player recognises. The name is not lost -- it is
            the tooltip, the label a screen reader reads, and the heading of the sheet
            that opens on a press. */}
        <div className="gm-pools gm-anchor">
          {shownGroups.map((g) => (
            <button
              key={g.group}
              type="button"
              className={`gm-pool${open?.group === g.group ? ' open' : ''}`}
              aria-expanded={open?.group === g.group}
              aria-label={t('enemies.pool', { name: g.group, count: g.enemies.length })}
              title={g.group}
              onClick={(e) => togglePool(g.group, e.currentTarget)}
            >
              {g.icon && <Image src={g.icon} alt="" width={96} height={96} unoptimized />}
              <span className="gm-tag">{g.enemies.length}</span>
            </button>
          ))}
          {sheet()}
        </div>
        </>}
      </section>

      <section className={styles.section} data-tab="Bosses" hidden={tab !== 'enemies'}>
        {tab === 'enemies' && <>
        <div className="stage-section-head op-section">
          <h2>{t('bosses.title')}</h2>
          <span className={styles.results}>{tr('setup.hpMode')}</span>
          {needle && <span className={styles.results}>{t('sp.of', { shown: shownBosses.length, total: availableBosses.length })}</span>}
        </div>
        <div className="gm-list gm-anchor">
          {shownBosses
            .map(({ b, i }) => (
              <Row
                key={`${b.name}-${i}`}
                name={b.name}
                localizedName={localizedEnemyName(b.slug)}
                icon={b.icon}
                onOpen={from => {
                  fromRecord.current = from;
                  setRecord({ slug: b.slug ?? null, name: b.name, bossIndex: i });
                }}
                trail={(
                  <>
                    {b.hidden && <span className="gm-tag">{t('bosses.hidden')}</span>}
                    <span className="gm-hp" title={tr('setup.hpMode')}>
                      <span className="visually-hidden">{tr('setup.hpMode')} </span>
                      {hp(b.hp.standard, t)}
                    </span>
                  </>
                )}
              />
            ))}
        </div>
        {/* Always laid out, so revealing does not also move the button under the
            cursor. Closes any open sheet, which might belong to a row being hidden. */}
        <button
          type="button"
          className="ghost gm-spoiler"
          aria-pressed={spoilers}
          onClick={() => { setSpoilers((v) => !v); close(); }}
        >
          {spoilers
            ? t('bosses.hideAll')
            : t('bosses.show', { count: data.bosses.filter((b) => b.hidden).length })}
        </button>
        </>}
      </section>

      {([
        { id: 'tactical', title: 'Tactical', blurb: t('decisions.tactical'), rows: data.tacticalDecisions },
        { id: 'bounty', title: 'Bounty', blurb: t('decisions.bounty'), rows: data.bountyDecisions },
      ] as const).map((group) => (
        <section
          key={group.title}
          className={styles.section}
          data-tab={group.title}
          hidden={tab !== group.id}
          {...tabPanelProps('gm-section', group.id)}
        >
          {tab === group.id && <>
          <div className="stage-section-head op-section">
            <h2>{group.blurb}</h2>
            <span className={styles.results}>
              {needle
                ? t('sp.of', { shown: group.rows.filter((d) => has(d.name, d.effect, d.warning, d.enemy, d.affects)).length, total: group.rows.length })
                : group.rows.length}
            </span>
          </div>
          {group.rows.every((d) => !has(d.name, d.effect, d.warning, d.enemy, d.affects))
            && <p className="hint gm-empty">{t('decisions.none')}</p>}
          <div className="gm-oplist">
            {/* Keyed by position, not name: two tactical decisions are both "Flawless". */}
            {group.rows.map((d, i) => ({ d, i }))
              .filter(({ d }) => has(d.name, d.effect, d.warning, d.enemy, d.affects))
              .map(({ d, i }) => (
                <article key={`${d.name}-${i}`} className="gm-oprow">
                  {/* Pressable when the decision fields one nameable creature, which is
                      123 of the 129 bounties -- the same handbook record a pool's face
                      opens, since "adds 1 Wraith Leader" is worth knowing the stats of
                      before you take it. The six that field an OpFor faction rather
                      than a creature stay a plain row: there is no one record to open.
                      The button is .gm-opwho itself rather than something inside it, so
                      it keeps the flex layout and the .gm-mode gap already written for
                      that class. */}
                  {(() => {
                    const who = (
                      <>
                        {d.icon && <Badge name={d.name} icon={d.icon} />}
                        <span className="gm-opname">
                          <b>{d.name}</b>
                          {d.enemy && <span className="gm-oproles">{d.enemy}</span>}
                        </span>
                      </>
                    );
                    const rec = d.handbookEnemy ?? null;
                    return rec ? (
                      <button
                        type="button"
                        className="btn-bare gm-opwho gm-opwho-rec"
                        title={t('decisions.record', { name: rec.name })}
                        onClick={event => { fromRecord.current = event.currentTarget; setRecord(rec); }}
                      >
                        {who}
                      </button>
                    ) : (
                      <span className="gm-opwho">{who}</span>
                    );
                  })()}
                  <span className="gm-opcost">
                    {d.affects && <span className="gm-affects">{d.affects}</span>}
                    {d.pointing_stick && <span className="gm-tag">{t('decisions.pointingStick')}</span>}
                  </span>
                  <span className="gm-opfeeds" />
                  <div className="gm-opwhat">
                    <p className="gm-effect">{d.effect}</p>
                    {d.warning && <p className="gm-warn">{d.warning}</p>}
                  </div>
                </article>
              ))}
          </div>
          </>}
        </section>
      ))}

      </main>

      {/* Outside <main>, because it lies over the whole page rather than in the flow
          of any one section, and it must not be clipped by the sheet it was opened
          from. Keyed on the slug so a second creature gets a fresh panel instead of
          the last one's open tab and chosen level. */}
      {isoOpen && isomorph && (
        <RecordDialog label={t('isomorph.label')} className="gm-isorecord" onClose={dismissRecord}>
            <div className="gm-sheethead">
              <Badge name={isomorph.name} icon={isomorph.icon} />
              <div className="gm-modaltitle">
                <div className="eyebrow">{t('isomorph.eyebrow')}</div>
                <h3 className="entity-title entity-title-xs">{isomorph.name}</h3>
              </div>
            </div>
            <p className="gm-effect">{t('isomorph.note')}</p>
            <div className="gm-isogrid">
              {isomorphPairs.map((p) => (
                <div key={p.item.gameId ?? p.item.name} className="gm-isorow" title={t('isomorph.pairTitle', { isomorph: isomorph.name, item: p.item.name, alliance: p.alliance })}>
                  <Badge name={isomorph.name} icon={isomorph.icon} />
                  <b aria-hidden="true">+</b>
                  <Badge name={p.item.name} icon={p.item.icon} />
                  <b aria-hidden="true">=</b>
                  <Badge name={p.alliance} icon={p.allianceIcon} />
                  <span className="gm-pair" aria-hidden="true">{p.item.name}<strong>{p.alliance}</strong></span>
                  <span className="visually-hidden">
                    {t('isomorph.pairSay', { isomorph: isomorph.name, item: p.item.name, alliance: p.alliance })}
                  </span>
                </div>
              ))}
            </div>
        </RecordDialog>
      )}

      {record && (record.slug ? (
        <EnemyRecord key={record.slug} slug={record.slug}
          name={localizedEnemyName(record.slug)?.text ?? record.name}
          intro={intro} onClose={dismissRecord} />
      ) : (
        <RecordDialog label={record.name} onClose={dismissRecord}>
          <h2 className="entity-title">{record.name}</h2>
          {intro}
        </RecordDialog>
      ))}
    </>
  );
}

StrongholdProtocolPage.restorePageProps = restoreStrongholdGuide;

export const getStaticProps = withPageTransport(withContentPage<StrongholdSource>("/gamemodes/stronghold-protocol", async () => {
  const data = strongholdData();
  return { props: { data, picker: alliancesForPicker(data) } };
}, {
  tables: {
    /* The same guide the companion page gets: another season's guide arrives empty. */
    'stronghold-opening': async () => seasonOpening(strongholdData(), (await import('@/data/stronghold-opening.json')).default as OpeningGuide, strongholdSeason()),
  },
}), packStrongholdGuide);
