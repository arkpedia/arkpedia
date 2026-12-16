import { addCostGroup, totalsToCostGroup } from "@/lib/planner/plannerLogic";
import { PromotionIcon } from "./PromotionIcon";
import { useCallback, useMemo, useState } from "react";
import Image from "@/components/content/ContentImage";
import type {
  PlannerOperator,
  PlannerOperatorSummary,
  CostGroup,
} from "@/lib/operators/operatorTypes";
import { getOperatorIconPath } from "@/lib/operators/operatorIcon";
import type { BuilderState } from "@/lib/planner/builderStates";
import { upgradeCostGroups } from "@/lib/planner/upgradeCostGroups";
import { usePlannerContent } from "@/lib/content/planner";
import { sortMaterials } from "@/lib/farming/materialSortOrder";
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

function Materials({ cost, missingShares }: { cost: CostGroup; missingShares?: Map<string, number> }) {
  /* The release's catalogue order, which the page's props carry (usePlannerContent). */
  const { catalogue } = usePlannerContent();
  const { t } = usePlannerText();
  const { itemName } = useOfficialRecordNames();
  const shown = missingShares ? cost.map(item => ({ ...item, quantity: Math.round(Number(item.quantity) * (missingShares.get(item.name) ?? 0)) })) : cost;
  const items = sortMaterials(shown.filter((c) => Number(c.quantity) > 0), catalogue.order);
  return items.length ? (
    <ul className="simple-materials">
      {items.map((c) => (
        <li key={c.name} title={itemName(c.name)} aria-label={t('simple.materialCount', { name: itemName(c.name), count: Math.ceil(Number(c.quantity)).toLocaleString() })}>
          {c.name === "EXP" ? (
            <MaterialIcon name="Strategic Battle Record" size={42} />
          ) : (
            <MaterialIcon name={c.name} size={42} />
          )}
          <span>
            <b>{Math.ceil(Number(c.quantity)).toLocaleString()}</b>
          </span>
        </li>
      ))}
    </ul>
  ) : (
    <p className="simple-no-cost">{t(missingShares ? 'simple.noMissing' : 'simple.noUpgrades')}</p>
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
      {view === 'total' ? <Materials cost={total} missingShares={showAll ? undefined : missingShares} /> : groups.map(g => (
        <section key={g.kind}>
          <h3>{t(`simple.group.${g.kind}`)}</h3>
          <Materials cost={g.cost} missingShares={showAll ? undefined : missingShares} />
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
  operators: PlannerOperatorSummary[];
  selectedNames: string[];
  states: Record<string, BuilderState>;
  details: Record<string, PlannerOperator>;
  bills: Record<string, CostGroup>;
  combinedBill: CostGroup;
  failedNames: Set<string>;
  selected: string | null;
  onSelect: (name: string | null) => void;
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
      src={summary.art || getOperatorIconPath(summary)}
      alt={official.operatorName(name)}
      fill
      sizes="(max-width: 640px) 150px, 300px"
    />
  ) : null;
  const op = name ? details[name] : null;
  const state = name ? states[name] : null;
  const starters = useMemo(() => operators.filter((o) => !o.cnOnly).map((o) => ({ id: o.name, name: o.name, icon: getOperatorIconPath(o) })), [operators]);
  const pending = selectedNames.filter((n) => !bills[n]);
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
        <>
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
              ...selectedNames.map((n) => {
                const o = operators.find((o) => o.name === n);
                return {
                  value: n,
                  label: official.operatorName(n),
                  icon: o ? <Image src={getOperatorIconPath(o)} alt="" width={32} height={32} /> : undefined,
                };
              }),
            ]}
            removable={{
              onRemove: (value) => { viewHold.capture(); onRemove(value); },
              label: (option) => (option.value === ALL_MATERIALS ? null : t('simple.removeTab', { name: official.operatorName(option.value) })),
            }}
          />
          <div ref={viewHold.ref} style={viewHold.style}>
          {name && summary && state ? (
            <article className="simple-dossier panel" {...tabPanelProps("planner-operator", name)}>
              <div className="simple-portrait">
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
                <div className="simple-portrait-caption">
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
            <section className="simple-all panel" {...tabPanelProps("planner-operator", ALL_MATERIALS)}>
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
        </>
      ) : (
        <div className="simple-empty">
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
