import { PlannerStateLabel } from "./PromotionIcon";
import Image from '@/components/content/ContentImage';
import { getEssentialIconPath, getMaterialIconPath } from '@/lib/operators/operatorIconPaths';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import type { CostGroup, PlannerOperatorSummary } from '@/lib/operators/operatorTypes';
import type { BuildPlan } from '@/lib/planner/build';
import { compactBadge } from '@/lib/planner/format';
import { goalPhrase, type Goal } from '@/lib/planner/goals';
import type { Phrase } from '@/lib/planner/phrase';
import { usePlannerText } from './usePlannerText';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import XButton from '@/components/ui/XButton';
import { slot, withSlots } from '@/components/pulls/withSlots';
import ModalDialog from '@/components/ui/ModalDialog';

/**
 * Building, as its own screen.
 *
 * It began as a block at the bottom of the operator editor, under the four
 * state blocks and the bill, and that was the wrong place twice over: you had
 * to open the editor -- a screen for CHANGING what you want -- to do the thing
 * that spends your depot, and by the time you had scrolled to it the costs were
 * a run-on line of text, "20,000 LMD · 4 Vanguard Chip · 5 Polyester · 3
 * Oriron", which is a sentence to read rather than a bill to check.
 *
 * So: its own dialog, reachable from the plan row, and the costs are PICTURES.
 * Krooster's goal list is the reference -- one row per upgrade, the materials
 * as icons with the count on the corner -- because recognising four icons is a
 * glance and reading four names is a paragraph. The same reason the depot is a
 * grid of faces rather than a list of names.
 *
 * Every row is here, in the game's order of prerequisites, whether or not it
 * can be pressed. One that the game will not allow yet says what it is waiting
 * for; one the depot cannot pay for says what is short. That is the same
 * argument the editor's four blocks make: a screen that hides what you cannot
 * do yet cannot teach you the order things come in.
 */

export interface BuildStep {
  goal: Goal;
  /** The game allows this next. */
  ready: boolean;
  /** Why not, when it does not -- "After E0 Lv50", "After rank 2". */
  blocker: Phrase | null;
  cost: CostGroup;
  /** The depot's answer, worked out only for a goal that is ready. */
  plan: BuildPlan | null;
}

/**
 * The picture that leads a row.
 *
 * A promotion and a mastery have emblems of their own in `essential-icons/`;
 * everything else is led by the first material it actually costs, which for a
 * level run is LMD and for a skill rank is the summary tier it wants. Nothing
 * here is drawn for the occasion -- and nothing reaches `Image` unless the
 * catalogue says the file is on disk, because `getMaterialIconPath` builds a
 * path whether or not one exists and a wrong name is a blank square.
 */
function leadIcon(goal: Goal, cost: CostGroup, held: (name: string) => boolean): { src: string; emblem: boolean } | null {
  if (goal.kind === 'elite') {
    const src = getEssentialIconPath(`Elite ${goal.elite}`);
    return src ? { src, emblem: true } : null;
  }
  if (goal.kind === 'mastery') {
    const src = getEssentialIconPath(`M${goal.mastery}`);
    return src ? { src, emblem: true } : null;
  }
  const first = cost.find((c) => c.name !== 'EXP' && c.name !== 'LMD' && held(c.name))
    ?? cost.find((c) => held(c.name));
  const src = first ? getMaterialIconPath(first.name) : null;
  /* `emblem` is what tells the stylesheet this is white line art rather than a
     full-colour material, so only the emblems get inverted on the light theme. */
  return src ? { src, emblem: false } : null;
}

/** One material and how many of it. The count is on the corner, as the game
 *  and Krooster both put it; the exact figure is in the title for the ones
 *  that get shortened. */
function CostChip({ name, count, held }: { name: string; count: number; held: boolean }) {
  const { t } = usePlannerText();
  const shown = useOfficialRecordNames().itemName(name);
  const icon = held ? getMaterialIconPath(name) : null;
  return (
    <span className="cost-chip" title={t('build.chip', { count: Math.ceil(count).toLocaleString(), name: shown })}>
      {icon
        ? <Image src={icon} alt={shown} width={34} height={34} />
        /* EXP is a number an operator needs rather than a thing you hold, so it
           has no icon and gets its name instead. */
        : <span className="cost-chip-noart">{name === 'EXP' ? t('build.exp') : name.slice(0, 3)}</span>}
      <b>{compactBadge(count)}</b>
    </span>
  );
}

export function BuildDialog({
  name,
  op,
  fromLabel,
  toLabel,
  steps,
  note,
  canUndo,
  held,
  turn = { seq: 0, dir: null },
  onBuild,
  onUndo,
  onClose,
}: {
  name: string;
  op: PlannerOperatorSummary;
  fromLabel: string;
  toLabel: string;
  steps: BuildStep[];
  /** What the last build did, worded by the page. */
  note: string | null;
  /** How many notes the dialog has had since it opened, and whether the last was a build
   *  ('next') or its undo ('back'), for the motion that acknowledges them. */
  turn?: { seq: number; dir: 'next' | 'back' | null };
  canUndo: boolean;
  /** Whether a material has a picture on disk -- the depot catalogue. */
  held: (name: string) => boolean;
  onBuild: (goal: Goal) => void;
  onUndo: () => void;
  onClose: () => void;
}) {
  const { t, say } = usePlannerText();
  const { operatorName } = useOfficialRecordNames();
  const ready = steps.filter((s) => s.ready && s.plan?.ok).length;

  return (
    <ModalDialog className="build-box" ariaLabel={t('build.label', { name })} onClose={onClose}>
      <div className="build-head">
          {/* A band of light across the head as a build lands, back the other way for an undo
              (styles/core/motion.css). Its own clipped box, so the head's controls keep their
              focus rings. */}
          {turn.dir && <span key={turn.seq} className="build-band" data-dir={turn.dir} aria-hidden="true" />}
          <span className="planner-buildface">
            <Image src={getOperatorIconPath(op)} alt="" width={44} height={44} />
            <span className={`planner-buildrarity tier-${op.rarity || 1}`} />
          </span>
          <span className="planner-buildwho">
            <span className="label-pair"><h2 className="entity-title entity-title-sm">{operatorName(name)}</h2></span>
            <span className="planner-buildfromto">
              <i>{t('build.from')}</i>
              <b data-build-stamp={turn.dir ? (turn.seq % 2 ? 'a' : 'b') : undefined}><PlannerStateLabel label={fromLabel} /></b>
              <em aria-hidden="true">&rarr;</em>
              <span className="visually-hidden">{t('plan.to')}</span>
              <b className="planner-buildto"><PlannerStateLabel label={toLabel} /></b>
            </span>
          </span>
          <XButton className="wizard-close" label={t('build.close')} onClick={onClose} />
        </div>

        <div className="build-body">
          {steps.length === 0 ? (
            <p className="hint plan-hint">
              {withSlots(t('build.allDone', { name: slot('name') }), { name: <b>{operatorName(name)}</b> })}
            </p>
          ) : (
            <>
              {/* Derived from the rows below, not asserted. */}
              <p className="hint plan-hint build-lede">
                {t(ready > 0 ? 'build.stepsReady' : 'build.stepsNone', { count: steps.length, ready })}
              </p>
              <div className="build-steps">
                {steps.map(({ goal, ready: canDo, blocker, cost, plan }) => {
                  const ok = !!plan && plan.ok;
                  const lead = leadIcon(goal, cost, held);
                  const blocked = blocker ? say(blocker) : '';
                  const goalName = say(goalPhrase(goal));
                  const state = !canDo
                    ? blocked
                    : ok
                      ? t(Object.keys(plan.made).length ? 'build.crafting' : 'build.covered')
                      : t('build.shortOf', { materials: (plan as { short: string[] }).short.join(', ') });
                  return (
                    <div key={goal.label} className={`build-step${!canDo ? ' locked' : ok ? ' ready' : ' short'}`}>
                      <span className={`build-lead${lead?.emblem ? ' emblem' : ''}`}>
                        {lead && <Image src={lead.src} alt="" width={34} height={34} />}
                      </span>
                      <span className="build-goal"><b>{goalName}</b></span>
                      <span className="build-cost">
                        {cost.filter((c) => Number(c.quantity) > 0).length === 0
                          ? <i>{t('build.free')}</i>
                          : cost
                            .filter((c) => Number(c.quantity) > 0)
                            .map((c) => (
                              <CostChip key={c.name} name={c.name} count={Number(c.quantity)} held={held(c.name)} />
                            ))}
                      </span>
                      <span className="build-state">{state}</span>
                      <button
                        type="button"
                        className="primary btn-sm"
                        disabled={!ok}
                        title={!canDo ? t('build.notYet', { blocker: blocked }) : ok ? t('build.spend', { goal: goalName }) : state}
                        onClick={() => onBuild(goal)}
                      >
                        {t('build.build')}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="wizard-foot">
          {/* The live region stays put, and only its text is new, so it is read out; the
              text fades in after the dialog's first note. */}
          <p className="hint plan-hint build-note" role="status">
            <span key={turn.seq} data-build-note={turn.seq ? '' : undefined}>{note ?? t('build.note')}</span>
          </p>
          <span className="wizard-foot-acts">
            {canUndo && <button type="button" className="ghost" onClick={onUndo}>{t('build.undo')}</button>}
            <button type="button" className="primary" onClick={onClose}>{t('build.done')}</button>
          </span>
        </div>
    </ModalDialog>
  );
}
