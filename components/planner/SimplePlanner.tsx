import { addCostGroup, totalsToCostGroup } from "@/lib/planner/plannerLogic";
import { PromotionIcon } from "./PromotionIcon";
import { useCallback, useMemo, useRef, useState } from "react";
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import Image from "@/components/content/ContentImage";
import type {
  PlannerOperator,
  CostGroup,
} from "@/lib/operators/operatorTypes";
import { getOperatorIconPath } from "@/lib/operators/operatorIcon";
import type { BuilderState } from "@/lib/planner/builderStates";
import { upgradeCostGroups } from "@/lib/planner/upgradeCostGroups";
import { usePlannerContent } from "@/lib/content/planner";
import { sortMaterials } from "@/lib/farming/materialSortOrder";
import { plannerEliteArt, type OperatorPlannerProps } from "@/lib/planner/operatorPlannerPage";
import { plannerModules } from "@/lib/planner/build";
import { MaterialIcon } from "./MaterialIcon";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Tabs, { tabId, tabPanelProps } from "@/components/ui/Tabs";
import { useSwitchHold } from "@/components/ui/useSwitchHold";
import SearchInput from "@/components/ui/SearchInput";
import Rarity, { rarityLevel } from "@/components/ui/Rarity";
import { LazyOperatorPreview } from "@/components/operators/LazyOperatorPreview";
import OperatorShortcuts from "@/components/operators/OperatorShortcuts";
import type { OperatorPreviewItem } from "@/components/operators/OperatorPreview";
import { usePlannerOperatorSearch, usePlannerText } from "./usePlannerText";
import { useOfficialRecordNames } from "@/lib/i18n/useOfficialRecordNames";

function Materials({ cost, missingShares, showAll = false }: { cost: CostGroup; missingShares?: Map<string, number>; showAll?: boolean }) {
  const { catalogue } = usePlannerContent();
  const { t } = usePlannerText();
  const { itemName } = useOfficialRecordNames();
  // This is the operator's share of the plan-wide shortfall. A crafted item
  // can be covered even if none are held directly in the depot.
  const short = (item: CostGroup[number]) => Math.round(Number(item.quantity) * (missingShares?.get(item.name) ?? 0));
  const items = sortMaterials(cost.filter(c => Number(c.quantity) > 0 && (showAll || !missingShares || short(c) > 0)), catalogue.order);
  return items.length ? (
    <ul className="simple-materials">
      {items.map(c => {
        const total = Math.ceil(Number(c.quantity));
        const needed = short(c);
        const count = missingShares && !showAll ? needed : total;
        return (
          <li key={c.name} title={itemName(c.name)}>
            <MaterialIcon name={c.name === "EXP" ? "Strategic Battle Record" : c.name} size={42} />
            <span>
              <small>{itemName(c.name)}</small>
              <span className="simple-material-numbers">
                <b>{count.toLocaleString()}</b>
                {missingShares && <small>{t(showAll ? 'simple.total' : 'need.missing')}</small>}
              </span>
              {missingShares && <>
                <span className="simple-progress" aria-hidden="true">
                  <span style={{ width: (100 * Math.max(0, total - needed) / total) + '%' }} />
                </span>
                <small className="simple-covered">
                  {(total - needed).toLocaleString()} / {total.toLocaleString()} {t('need.covered')}
                </small>
              </>}
            </span>
          </li>
        );
      })}
    </ul>
  ) : (
    <p className="simple-no-cost">{t(missingShares && !showAll ? 'simple.noMissing' : 'simple.noUpgrades')}</p>
  );
}

export function SimpleMaterialGroups({
  op,
  state,
  missingShares,
}: {
  missingShares?: Map<string, number>;
  op: PlannerOperator;
  state: BuilderState;
}) {
  const { t } = usePlannerText();
  const [showAll, setShowAll] = useState(false);
  const [view, setView] = useState<'total' | 'separate'>('total');
  const { levels } = usePlannerContent();
  const groups = useMemo(() => upgradeCostGroups(op, state, levels), [op, state, levels]);
  const total = useMemo(() => {
    const quantities = new Map<string, number>();
    groups.forEach(group => addCostGroup(quantities, group.cost));
    return totalsToCostGroup(quantities);
  }, [groups]);
  return (
    <div className="simple-cost-groups">
      <div className="simple-material-toolbar">
        <SegmentedControl
          label={t('simple.display')}
          value={view}
          onChange={setView}
          options={[{ value: 'total', label: t('simple.total') }, { value: 'separate', label: t('simple.separate') }]}
        />
        {missingShares && <SegmentedControl label={t('simple.which')} value={showAll ? 'all' : 'missing'} onChange={value => setShowAll(value === 'all')} options={[{ value: 'missing', label: t('need.missing') }, { value: 'all', label: t('need.all') }]} />}
      </div>
      {view === 'total' ? <Materials cost={total} missingShares={missingShares} showAll={showAll} /> : groups.map(g => (
        <section key={g.kind}>
          <h3>{t(`simple.group.${g.kind}`)}</h3>
          <Materials cost={g.cost} missingShares={missingShares} showAll={showAll} />
        </section>
      ))}
    </div>
  );
}

/** The All tab's value: no operator is named "". */
const ALL_MATERIALS = "";

function Level({ elite, level }: { elite: number; level: number }) {
  const { t } = usePlannerText();
  return (
    <>
      <PromotionIcon elite={elite} size={26} /> {t('simple.level', { level })}
    </>
  );
}

export function SimplePlanner({
  levelsLocked,
  operators,
  selectedNames,
  states,
  details,
  bills,
  combinedBill,
  selected,
  onSelect,
  onMove,
  onDepot,
  onEdit,
  onRemove,
  onRetry,
  failedNames,
  clearControl,
  materialsPanel,
  materialsControls,
  missingShares,
}: {
  missingShares?: Map<string, number>;
  clearControl?: React.ReactNode;
  materialsPanel?: React.ReactNode;
  materialsControls?: React.ReactNode;
  operators: OperatorPlannerProps["operators"];
  selectedNames: string[];
  states: Record<string, BuilderState>;
  details: Record<string, PlannerOperator>;
  bills: Record<string, CostGroup>;
  combinedBill: CostGroup;
  failedNames: Set<string>;
  selected: string | null;
  onSelect: (name: string | null) => void;
  onMove: (name: string, to: string) => void;
  onDepot: () => void;
  onEdit: (name: string, step?: "current" | "goal") => void;
  /** The starting levels' lock (pages/operator-planner.tsx): "Set current" reads "Locked". */
  levelsLocked: boolean;
  onRemove: (name: string) => void;
  onRetry: (name: string) => void;
}) {
  const { t } = usePlannerText();
  const [query, setQuery] = useState("");
  const { official, classWord, rank, searchLoading } = usePlannerOperatorSearch(operators, query);
  /* An operator's dossier is taller than All materials, so switching back to All (or
     removing the operator on show) from the foot of a dossier can shorten the page
     under the reader: the Anti-Page Jump hold, taken in the handler before the switch.
     (A 249px clamp on a phone was seen in one test run; it did not reproduce.) */
  const viewHold = useSwitchHold("planner-simple");
  const matches = useMemo(
    () => {
      return operators
        .filter((op) => Number.isFinite(rank(op)))
        .sort(
          (a, b) =>
            rank(a) - rank(b) ||
            (b.rarity || 0) - (a.rarity || 0) ||
            a.name.localeCompare(b.name),
        )
        .slice(0, 20);
    },
    [operators, rank],
  );
  const name = selected && selectedNames.includes(selected) ? selected : null;
  const summary = operators.find((o) => o.name === name);
  const [preview, setPreview] = useState<OperatorPreviewItem | null>(null);
  const closePreview = useCallback(() => setPreview(null), []);
  const art = name && summary ? (
    <Image
      src={getOperatorIconPath(summary)}
      alt={official.operatorName(name)}
      fill
      sizes="(max-width: 700px) 120px, 176px"
    />
  ) : null;
  const op = name ? details[name] : null;
  const state = name ? states[name] : null;
  const starters = useMemo(() => operators.filter((o) => !o.cnOnly).map((o) => ({ id: o.name, name: o.name, icon: getOperatorIconPath(o) })), [operators]);
  const pending = selectedNames.filter((n) => !bills[n]);
  // Keep the six starters' footprint while the first operator's bill loads
  // behind the wizard. Focus returns to the search in its original position.
  const [starterHeight, setStarterHeight] = useState<number>();
  const rail = useRef<HTMLDivElement>(null);
  const vertical = useMediaQuery('(min-width: 1050px)');
  useClientLayoutEffect(() => {
    const list = rail.current?.querySelector<HTMLElement>('[role="tablist"]');
    if (!list) return;
    list.setAttribute('aria-orientation', vertical ? 'vertical' : 'horizontal');
    if (!vertical) return;
    const tab = list.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!tab) return;
    const delta = tab.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (delta < 0) list.scrollTop += delta;
    else if (delta + tab.offsetHeight > list.clientHeight) list.scrollTop += delta + tab.offsetHeight - list.clientHeight;
  }, [name, selectedNames, vertical]);
  return (
    <div>
      <div className="simple-search-row">
      {/* The site's search field with its suggestion list: it was a hand-built
          input and list of its own. Enter still takes the first match. */}
      <SearchInput
        id="planner-search"
        className="simple-search"
        label={t('roster.search')}
        placeholder={t('simple.searchPlaceholder')}
        value={query}
        onChange={setQuery}
        suggestions={matches}
        getKey={(o) => o.name}
        suggestLabel={t('simple.matching')}
        emptyText={searchLoading ? t('roster.loading') : t('simple.noneFound')}
        renderSuggestion={(o) => (
          <>
            <Image src={getOperatorIconPath(o)} alt="" width={36} height={36} className={o.rarity ? `tier-${rarityLevel(o.rarity)}` : undefined} />
            <span className="simple-search-text">
              <b lang={official.operator(o.name) ? official.lang : undefined}>{official.operatorName(o.name)}</b>
              {/* Not on Global yet (plannerOperators): plannable all the same, and says CN. */}
              <small>{o.rarity ? <Rarity n={rarityLevel(o.rarity)} /> : null} {o.cnOnly ? t('simple.classCn', { className: classWord(o.className ?? '') }) : classWord(o.className)}</small>
            </span>
            <span className="simple-search-add">{selectedNames.includes(o.name) ? t('plan.edit') : "+"}</span>
          </>
        )}
        onPick={(o) => { setQuery(""); onEdit(o.name); }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.defaultPrevented && matches[0]) {
            e.preventDefault();
            onEdit(matches[0].name);
            setQuery("");
          }
        }}
      />
      {clearControl}</div>
      {selectedNames.length > 0 ? (
        <div className="simple-workspace" style={{ minHeight: starterHeight }}>
          <div className="simple-queue section-rule" ref={rail} onKeyDown={event => {
            if (!vertical || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
            const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
            const index = tabs.findIndex(tab => tab === event.target);
            if (index < 0) return;
            event.preventDefault();
            const next = tabs[(index + (event.key === 'ArrowUp' ? -1 : 1) + tabs.length) % tabs.length];
            next.focus({ preventScroll: true });
            next.click();
          }}>
          <h2 className="section-title">{t('plan.title')}</h2>
          {/* The site's tabs: All, then one per planned operator, each removable.
              A tab may not hold a button, so the × is the mouse's way to remove
              one and Delete (or Backspace) on the focused tab is the keyboard's. */}
          <Tabs
            label={t('simple.viewFor')}
            id="planner-operator"
            className="simple-operator-tabs"
            value={name ?? ALL_MATERIALS}
            onChange={(value) => { viewHold.capture(); onSelect(value === ALL_MATERIALS ? null : value); }}
            options={[
              { value: ALL_MATERIALS, label: t('simple.all') },
              ...selectedNames.map((n, index) => {
                const o = operators.find((o) => o.name === n);
                return {
                  value: n,
                  ariaLabel: official.operatorName(n),
                  label: <span className="simple-tab-label">{official.operatorName(n)}
                    <small>{classWord(o?.className ?? '')} · {t('simple.level', { level: states[n]?.level ?? 1 })}</small>
                  </span>,
                  icon: o ? <><span className="simple-tab-order">{String(index + 1).padStart(2, '0')}</span>
                    <Image src={getOperatorIconPath(o)} alt="" width={44} height={44} /></> : undefined,
                };
              }),
            ]}
            removable={{
              onRemove: (value) => { viewHold.capture(); onRemove(value); },
              label: (option) => (option.value === ALL_MATERIALS ? null : t('simple.removeTab', { name: official.operatorName(option.value) })),
            }}
          />
          {name && selectedNames[0] !== name && <button className="ghost btn-sm" type="button" onClick={() => {
            onMove(name, selectedNames[0]);
            document.getElementById(tabId('planner-operator', name))?.focus({ preventScroll: true });
          }}>{t('simple.moveFirst')}</button>}
          </div>
          <div className="simple-detail" ref={viewHold.ref} style={viewHold.style}>
          {name && summary && state ? (
            <article className="simple-dossier panel" {...tabPanelProps("planner-operator", name)}>
              <div className="simple-portrait">
                {summary.art && <Image
                  className="simple-portrait-backdrop"
                  src={summary.hasEliteArt ? plannerEliteArt(summary) : summary.art}
                  alt=""
                  fill
                  sizes="(max-width: 1050px) 100vw, 980px"
                />}
                {/* The artwork opens the operator's quick preview, the gacha simulator's
                    pop-up (LazyOperatorPreview); the button is the art's own frame, so the
                    picture still fills it. */}
                {summary.rarity ? (
                  <button
                    type="button"
                    className="btn-bare simple-portrait-art"
                    aria-haspopup="dialog"
                    aria-label={t('simple.preview', { name: official.operatorName(name) })}
                    onClick={() => setPreview({ name, icon: getOperatorIconPath(summary), rarity: rarityLevel(summary.rarity!) })}
                  >
                    {art}
                  </button>
                ) : (
                  <div className="simple-portrait-art">{art}</div>
                )}
                <div className="simple-portrait-caption art-meta-ink">
                  <span>
                    {summary.rarity ? <Rarity n={rarityLevel(summary.rarity)} /> : null} {classWord(summary.className)}
                  </span>
                  <h2 className="entity-title" lang={official.operator(name) ? official.lang : undefined}>{official.operatorName(name)}</h2>
                </div>
              </div>
              <div className="simple-dossier-content">
                <div className="simple-build-overview">
                  <div className="simple-build-summary">
                    <button type="button" className="btn-bare simple-state-link" onClick={() => onEdit(name, "current")}>
                      <small>{t('simple.current')}</small>
                      <b>
                        <Level
                          elite={state.startingElite}
                          level={state.startingLevel}
                        />
                      </b>
                      <span className="simple-state-action">{t(levelsLocked ? 'simple.locked' : 'simple.setCurrent')}</span>
                    </button>
                    <span aria-hidden="true">→</span>
                    <button type="button" className="btn-bare simple-state-link" onClick={() => onEdit(name, "goal")}>
                      <small>{t('simple.goal')}</small>
                      <b>
                        <Level elite={state.elite} level={state.level} />
                      </b>
                      <span className="simple-state-action">{t('wizard.setGoal')}</span>
                    </button>
                  </div>
                  <div className="simple-upgrade-labels">
                    <span>
                      {t('simple.skillRank', { from: state.startingSkillLevel, to: state.skillLevel })}
                    </span>
                    {Object.entries(state.masteryTargets)
                      .filter(([, m]) => m > 0)
                      .map(([i, m]) => (
                        <span key={i}>
                          {t('simple.mastery', { skill: Number(i) + 1, from: state.startingMasteryLevels[Number(i)] || 0, to: m })}
                        </span>
                      ))}
                    {Object.entries(state.moduleStageTargets).map(([i, s]) => (
                      <span key={`module-${i}`}>
                        {t('simple.module', {
                          module: op ? /-([^:]+):/.exec(plannerModules(op)[Number(i)]?.name || '')?.[1]?.trim() || plannerModules(op)[Number(i)]?.badgeText || '…' : '…',
                          from: (state.startingModuleStages?.[Number(i)] ?? -1) + 1,
                          to: s + 1,
                        })}
                      </span>
                    ))}
                  </div>
                  <button type="button" className="ghost btn-sm" onClick={onDepot}>{t('depot.open')}</button>
                  {/* The one way to remove the operator on show that every reader has:
                      the tab's × is a mouse shortcut (aria-hidden, a tab may not hold a
                      button) and Delete needs a keyboard, so a touch screen reader or
                      voice control reaches removal here. It was a 36x44 button of its own
                      beside each tab before the strip became Tabs. Focus goes to All,
                      the tab that takes this panel's place. */}
                  <button
                    type="button"
                    className="ghost btn-sm"
                    onClick={() => {
                      viewHold.capture();
                      onRemove(name);
                      requestAnimationFrame(() => document.getElementById(tabId("planner-operator", ALL_MATERIALS))?.focus({ preventScroll: true }));
                    }}
                  >
                    {t('simple.remove')}
                  </button>
                </div>
                {op ? (
                  <SimpleMaterialGroups op={op} state={state} missingShares={missingShares} />
                ) : (
                  <div role="status">
                    {t(failedNames.has(name) ? 'simple.loadFailed' : 'simple.loading')}{" "}
                    <button
                      type="button"
                      className="ghost"
                      onClick={() => onRetry(name)}
                    >
                      {t('simple.retry')}
                    </button>
                  </div>
                )}
              </div>
            </article>
          ) : (
            <section className="simple-all panel section-rule" {...tabPanelProps("planner-operator", ALL_MATERIALS)}>
              <div className="simple-all-heading"><h2 className="section-title">{t('simple.allMaterials')}</h2>{materialsControls}</div>
              {pending.length ? (
                <p role="status">
                  {t(pending.some((n) => failedNames.has(n)) ? 'simple.loadFailedFor' : 'simple.loadingFor', { names: pending.map(official.operatorName).join(", ") })}{" "}
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => pending.forEach(onRetry)}
                  >
                    {t('simple.retry')}
                  </button>
                </p>
              ) : (
                materialsPanel ?? <Materials cost={combinedBill} />
              )}
            </section>
          )}
          </div>
        </div>
      ) : (
        <div className="simple-empty panel section-rule" onClickCapture={event => setStarterHeight(event.currentTarget.offsetHeight)}>
          <h2 className="section-title">{t('simple.emptyTitle')}</h2>
          <p>{t('simple.emptyLead')}</p>
          <OperatorShortcuts label={t('simple.emptyTitle')} choices={starters} pick={(name, keyboard) => {
            // The six leave with the pick: by key, focus waits at the search, where the form hands it back.
            if (keyboard) document.getElementById("planner-search")?.focus({ preventScroll: true });
            onEdit(name);
          }} />
        </div>
      )}
      {preview && <LazyOperatorPreview key={preview.name} item={preview} onClose={closePreview} nativeModal />}
    </div>
  );
}
