import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import ReorderHandle from '@/components/ui/ReorderHandle';
import { useListReorder } from '@/components/ui/useListReorder';
import { useEffect, useState } from 'react';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { usePlannerText } from './usePlannerText';
import { PlannerStateLabel } from "./PromotionIcon";
import Image from '@/components/content/ContentImage';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import type { PlannerOperatorSummary } from '@/lib/operators/operatorTypes';
import { useHeightFloor } from '@/components/ui/useHeightFloor';
import XButton from '@/components/ui/XButton';

/**
 * Who you are building.
 *
 * A row per operator rather than a card, because a row can hold the whole
 * sentence -- who, how many goals, where they are, where they are going, how
 * covered it is and what is next -- on one line, and that sentence is the
 * screen. A grid of cards had room for the face and the badges and then put the
 * from-and-to somewhere else.
 *
 * The operators with goals appear in the reader’s saved plan order.
 */

export interface PlanRowView {
  name: string;
  op: PlannerOperatorSummary;
  /** Discrete upgrades between where they are and the target. */
  goals: number;
  /** The first of those, in upgrade order. */
  next: string | null;
  fromLabel: string;
  /** null when nothing is targeted yet. */
  toLabel: string | null;
  /** Share of this operator's own bill the depot already covers, 0 to 1. */
  covered: number;
  /** How many materials in that bill the plan is short of. */
  blocked: number;
  /** When the events being counted (the Farming method) will have given the last material this
   *  operator's bill lacks (YYYY-MM-DD); null when nothing comes from events or something is still short. */
  readyBy: string | null;
  /**
   * True while this operator's build data is still on the wire.
   *
   * It matters because everything else on the row is computed FROM that data:
   * with it missing, the goal count comes out as the promotions and level runs
   * alone (Texas read 3 instead of 9) and the bill comes out empty, which the
   * coverage meter reads as 100% -- a full green bar on an operator whose
   * materials are in the shortfall above. So the row says it is working rather
   * than answering from nothing.
   */
  pending: boolean;
}

function Row({
  view,
  reorder,
  index,
  drag,
  open,
  onEdit,
  onBuild,
  onRemove,
  included,
  onInclude,
}: {
  view: PlanRowView;
  reorder: React.ReactNode;
  index: number;
  drag: ReturnType<typeof useListReorder>;
  open: boolean;
  onEdit: () => void;
  /** Only for a row with a target: there is nothing to build towards without
   *  one, and a button that opens an empty dialog is worse than no button. */
  onBuild?: () => void;
  onRemove?: () => void;
  included: boolean;
  onInclude: (included: boolean) => void;
}) {
  const { t } = usePlannerText();
  const official = useOfficialRecordNames();
  const rarity = view.op.rarity || 1;
  const pct = Math.round(view.covered * 100);
  const dropSide = drag.dropSide(index);
  return (
    <div data-plan-name={view.name} data-display-pos={index} draggable={Boolean(reorder)}
      onDragStart={reorder ? event => drag.startNative(event, index, view.name) : undefined}
      onDragEnd={drag.cancel}
      className={`plan-row reorder-row${drag.dragPos === index ? ' dragging' : ''}${dropSide ? ` drop-${dropSide}` : ''}${open ? ' open' : ''}${included ? '' : ' is-excluded'}`}>
      <div className="plan-row-controls">
        <label className="check plan-row-check"><input type="checkbox" checked={included} onChange={event => onInclude(event.target.checked)} /><span className="visually-hidden">{t('plan.include', { name: official.operatorName(view.name) })}</span></label>
      </div>
      <span className="plan-face">
        <Image src={getOperatorIconPath(view.op)} alt="" width={46} height={46} />
        {/* Rarity is a 3px edge, and it comes from the folder the portrait was
            read out of rather than being stored a second time. */}
        <span className={`tier-${rarity}`} />
      </span>

      <span className="plan-who">
        <b title={official.operatorName(view.name)} lang={official.operator(view.name) ? official.lang : undefined}>{official.operatorName(view.name)}</b>
        <i>
          {!view.toLabel
            ? t('plan.noGoals')
            : view.pending
              ? t('plan.counting')
              : t('plan.goals', { count: view.goals })}
        </i>
      </span>

      <span className="plan-arrow">
        <b><PlannerStateLabel label={view.fromLabel} /></b>
        {view.toLabel ? (
          <>
            <em aria-hidden="true">&rarr;</em>
            <span className="visually-hidden">{t('plan.to')}</span>
            <span className="to"><PlannerStateLabel label={view.toLabel} /></span>
          </>
        ) : (
          <span className="unset">{t('plan.nothingTargeted')}</span>
        )}
      </span>

      <span className="plan-progress">
        {view.toLabel && !view.pending && (
          <>
            <span className="meter plan-progress-meter">
              <span className="meter-fill" style={{ width: `${pct}%` }} />
            </span>
            <span className="pct">{pct}%</span>
          </>
        )}
        {/* Which note shows is the useful part: what to do next, or what is
            stopping you. Amber only for the second. */}
        <span className={`note${view.blocked > 0 && !view.pending ? ' blocked' : ''}`}>
          {!view.toLabel
            ? t('plan.setTarget')
            : view.pending
              ? t('plan.working')
              : view.blocked > 0
                ? t('plan.blocked', { count: view.blocked })
                : view.next
                  ? t('plan.next', { goal: view.next })
                  : t('plan.done')}
        </span>
        {/* Only once nothing is short: the date the events finish covering the bill. */}
        {view.readyBy && view.blocked === 0 && !view.pending && (
          <span className="plan-ready-by" title={t('farming.operatorReadyTitle', { date: view.readyBy })}>{t('farming.operatorReady', { date: view.readyBy })}</span>
        )}
      </span>

      <span className="plan-row-acts">
        {/* Building is the errand this row exists for once a target is set, so
            it leads -- and it is reachable without opening the editor, which is
            for changing what you want rather than spending what you have. */}
        {onBuild && (
          <button
            type="button"
            className="primary btn-sm"
            disabled={view.pending}
            title={view.pending ? t('plan.working') : t('plan.buildTitle', { name: official.operatorName(view.name) })}
            onClick={onBuild}
          >
            {t('plan.build')}
          </button>
        )}
        <button type="button" className="ghost" aria-expanded={open} onClick={onEdit}>
          {t(open ? 'plan.close' : 'plan.edit')}
        </button>
        {onRemove && (
          <XButton label={t('plan.drop', { name: official.operatorName(view.name) })} title={t('plan.drop', { name: official.operatorName(view.name) })} onClick={onRemove} />
        )}
        {reorder}
      </span>
    </div>
  );
}

export function PlanRows({
  clearControl,
  planned,
  onMove,
  openName,
  onEdit,
  onBuild,
  onRemove,
  onRoster,
  onAddGoal,
  rosterCount,
  excluded,
  onInclude,
  selectionControl,
}: {
  clearControl?: React.ReactNode;
  planned: PlanRowView[];
  onMove: (name: string, to: string) => void;
  openName: string | null;
  onEdit: (name: string) => void;
  onBuild: (name: string) => void;
  onRemove: (name: string) => void;
  /** Opens the roster window: every operator, yours lit, for recording what you
   *  have and how far along it is. */
  onRoster: () => void;
  /** Opens the goal window: the operators you HAVE, for aiming one somewhere. */
  onAddGoal: () => void;
  rosterCount: number;
  excluded: ReadonlySet<string>;
  onInclude: (name: string, included: boolean) => void;
  selectionControl: React.ReactNode;
}) {
  /**
   * WHO YOU ARE BUILDING, and nobody else.
   *
   * Three things went from this panel, all of them saying something the reader
   * could already get somewhere better:
   *
   *   - The operators in the roster with no goals set, folded behind a
   *     "Show them" bar. The roster grid IS that list, in colour, one press
   *     away on the button in this head -- so the bar was a second, worse copy
   *     of it, and the one that could shove four hundred pixels of rows under
   *     a reader who had scrolled past.
   *   - A search box that filtered these rows. It narrowed a list you can see
   *     all of.
   *   - A keyboard strip explaining the `/` shortcut for that search box.
   *
   * The reserve stays, because opening and closing an operator's editor still
   * changes this panel's height.
   */
  const { t } = usePlannerText();
  const official = useOfficialRecordNames();
  const floor = useHeightFloor(planned.length);

  const [chosen, setPicked] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const drag = useListReorder((from, to) => {
    const source = planned[from];
    const target = planned[to];
    if (source && target) onMove(source.name, target.name);
  }, planned, { scrollPage: true, onActivate: () => setPicked(null) });
  const picked = planned.length > 1 && planned.some(row => row.name === chosen) ? chosen : null;

  useEffect(() => {
    if (!picked) return;
    const cancel = () => setPicked(null);
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel(); };
    const outside = (event: globalThis.PointerEvent) => {
      if (!(event.target instanceof Element && event.target.closest('.plan-grip'))) cancel();
    };
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', escape);
      window.removeEventListener('blur', cancel);
    };
  }, [picked]);

  function move(from: number, to: number) {
    setPicked(null);
    if (from === to || from < 0 || to < 0 || to >= planned.length) return;
    drag.move(from, to);
    setAnnouncement(t('plan.moved', { name: official.operatorName(planned[from].name), position: to + 1 }));
  }

  function reorderHandle(name: string, index: number) {
    if (planned.length < 2) return null;
    const label = picked && picked !== name ? t('plan.moveTo', { name: official.operatorName(picked), position: index + 1 }) : t('plan.reorder', { name: official.operatorName(name) });
    return <ReorderHandle className="plan-grip" aria-label={label}
      aria-pressed={drag.dragPos === index || picked === name} aria-describedby="plan-reorder-help"
      title={t('plan.handleTitle', { label })}
      onPointerDown={event => drag.startPointer(event, index, name)}
      onClick={event => {
        if (event.detail && drag.draggedHandle.current) return;
        if (picked) move(planned.findIndex(row => row.name === picked), index);
        else setPicked(name);
      }}
      onMoveUp={() => move(index, index - 1)}
      onMoveDown={() => move(index, index + 1)} />;
  }

  return (
    <>
      <div className="plan-panel-head">
        {/* The title and its count: .plan-panel-lead hangs the dot in the gap between them
            and hides it where the count wraps under the title (planner.css). */}
        <span className="plan-panel-lead">
          <span className="label-pair">
            <span className="label-tag plan-panel-tag">{t('plan.tag')}</span>
            <h2 className="section-title">{t('plan.title')}</h2>
          </span>
          {/* Derived from the rows beneath it, which is now all this panel holds. */}
          <span className="hint plan-hint">
            <span className="plan-sep" aria-hidden="true">&middot;</span>
            {picked ? t('plan.choosePosition', { name: official.operatorName(picked) }) : t('plan.count', { count: planned.length })}
          </span>
        </span>
        <span className="plan-panel-acts plan-panel-acts-fill">{clearControl}
          {selectionControl}
          {/* Two errands, two buttons. `Your roster` is where you say what you
              HAVE -- a transcription job, done once for a hundred and fifty
              operators. `Add a goal` is where you say what you are AIMING AT,
              a decision you make for the four you are building, and it offers
              the operators you have already recorded. */}
          <button type="button" className="ghost btn-sm" onClick={onRoster}>
            {t('plan.roster')}
          </button>
          <button type="button" className="primary btn-sm" onClick={onAddGoal}>
            {t('plan.addGoal')}
          </button>
        </span>
      </div>

      <div className="plan-panel-body" ref={floor.ref}>
        <span className="visually-hidden" id="plan-reorder-help">{t('plan.reorderHelp')}</span>
        <span className="visually-hidden" role="status">
          {picked ? t('plan.placeHelp', { name: official.operatorName(picked) }) : announcement}
        </span>
        {planned.length === 0 ? (
          <p className="hint plan-hint">
            {withSlots(t('plan.empty', { roster: slot('roster'), addGoal: slot('addGoal') }), { roster: <b>{t('plan.roster')}</b>, addGoal: <b>{t('plan.addGoal')}</b> })}
          </p>
        ) : (
          <div className="plan-rows" data-reorder-list ref={drag.list}>
            {planned.map((v, index) => (
              <Row key={v.name} view={v} reorder={reorderHandle(v.name, index)}
                index={index} drag={drag}
                included={!excluded.has(v.name)} onInclude={included => onInclude(v.name, included)} open={openName === v.name} onEdit={() => onEdit(v.name)} onBuild={() => onBuild(v.name)} onRemove={() => onRemove(v.name)} />
            ))}
          </div>
        )}

        {rosterCount === 0 && planned.length > 0 && (
          <p className="hint plan-hint">
            {withSlots(t('plan.noRoster', { edit: slot('edit') }), { edit: <b>{t('plan.edit')}</b> })}
          </p>
        )}
        {drag.feedback}
        {floor.spacer}
      </div>
    </>
  );
}
