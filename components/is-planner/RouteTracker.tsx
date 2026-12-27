import type { RunData } from '@/lib/is-planner/runTypes';
import { routeEncounter, type GuideSection, type RouteStatus } from '@/lib/is-planner/guide';
import { ContentImg } from '@/components/content/ContentImage';
import StyledSelect from '@/components/ui/StyledSelect';
import { GUIDE as T } from './guideStrings';
import { TEXT } from './strings';
import css from './RouteTracker.module.css';

interface Props {
  compact?: boolean;
  run: RunData;
  route?: RouteStatus;
  owned: string[];
  pin: (id: string) => void;
  visit: (section: GuideSection, ending?: string) => void;
  open: (id: string) => void;
  complete: (id: string, key: string) => void;
}

export function RouteTracker({ compact, run, route, pin, visit, open, owned, complete }: Props) {
  const { next, conflict } = route ?? {};
  const conflictItem = run.artifacts.find(item => item.id === conflict?.id);
  const linked = next && route && run.guide && routeEncounter(run.guide.encounters, route.ending.id, next.index);
  return <section className={css.tracker} aria-label={T.sections}>
    <div className={css.tools}>
      <StyledSelect label={T.target} className={css.target} value={route?.ending.id ?? ''} onChange={pin}
        renderValue={item => item.value ? item.label : T.target}
        options={[{ value: '', label: T.none }, ...run.endings.map(({ id, name }) => ({ value: id, label: name }))]} />
      {route && <button className="btn ghost btn-sm" onClick={() => visit('endings', route.ending.id)}>
        {T.checklist} · {route.completed}/{route.required.length}
      </button>}
      {!compact && run.guide && <>
        <button className="btn ghost btn-sm" onClick={() => visit('basics')}>{T.basics}</button>
        <button className="btn ghost btn-sm" onClick={() => visit('encounters')}>{T.encounters}</button>
        <button className="btn ghost btn-sm" onClick={() => visit('bosses')}>{T.bosses}</button>
      </>}
    </div>
    {route && <div className={css.route}>
      <div className={css.step} aria-live="polite">
        {conflictItem ? <button className={`btn-bare ${css.block}`} onClick={() => open(conflictItem.id)}>
          {conflictItem.icon && <ContentImg src={conflictItem.icon} alt="" width={36} height={36} />}
          {conflictItem.name} · {T.conflict} {route.ending.name}
        </button> : next ? <>
          <strong>{T.next}</strong><span>{next.title}</span>
          <button className="btn btn-sm" onClick={() => complete(route.ending.id, next.key)}>{T.done}</button>
        </> : <strong>{T.complete}</strong>}
      </div>
      {!compact && <div className={css.tools}>
        {route.steps.map(step => {
          if (!step.items.length) return null;
          const have = step.items.filter(item => owned.includes(item.id)).length;
          return <div key={step.key} className={css.group} data-avoid={!!step.conflict || undefined}>
            <span>{step.items[0].kind === 'avoid' ? TEXT.avoid : step.optional ? T.optional + ' ' + have + '/' + step.items.length :
              step.needed.length > 1 ? T.alternative : T.needed}</span>
            {step.items.map(({id}) => {
              const item = run.artifacts.find(row => row.id === id);
              return item && <button key={id} className={`btn-bare ${css.item}`} data-owned={owned.includes(id) || undefined}
                title={item.name} onClick={() => open(id)}>
                {item.icon && <ContentImg src={item.icon} alt="" width={28} height={28} />}
                {owned.includes(id) && <span aria-label={T.owned}>✓</span>}{item.name}
              </button>;
            })}
            {step.manual && !!step.needed.length && !have && <span className={css.warning}>{T.missing}</span>}
          </div>;
        })}
        {linked && !conflict && <button className="btn btn-sm ghost" onClick={() => visit('encounters', linked.id)}>{linked.name.en} ↗</button>}
      </div>}
    </div>}
  </section>;
}

export function routeLabel(route: RouteStatus, id: string, held: boolean) {
  const step = route.steps.find(row => row.items.some(item => item.id === id));
  const item = step?.items.find(row => row.id === id);
  if (!step || !item) return;
  const label = item.kind === 'avoid' ? (held ? T.conflict : TEXT.avoid) : step.optional ? T.optional :
    step.needed.length > 1 ? T.alternative : T.needed;
  return <span className={item.kind === 'avoid' ? css.warning : css.related}>{label} · {route.ending.name}</span>;
}
