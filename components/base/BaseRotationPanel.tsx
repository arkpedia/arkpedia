import NumberInput from '@/components/ui/NumberInput';
import StyledSelect from '@/components/ui/StyledSelect';
import type { SavedBasePreset } from '@/lib/base/baseSavedPresets';
import { analyzeRotation, rotationClock, type BaseRotationPlan, type RotationStage } from '@/lib/base/baseRotationPlan';
import { noteId, uniqueNotes, type BaseNote } from '@/lib/base/note';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { BASE_TEXT } from './strings';
import { useBaseNote } from './useBaseText';

type Warning = { line: BaseNote; nextCycle: boolean };
/** Combine operators that exhaust at the same time without hiding any names. */
function groupWarnings(warnings: Warning[]) {
  const groups = new Map<string, { nextCycle: boolean; hours: string; names: string[] }>();
  const other: Warning[] = [];
  for (const warning of warnings) {
    const { line, nextCycle } = warning;
    if (line.key !== 'rotation.exhausted') { other.push(warning); continue; }
    const hours = String(line.params?.hours), key = `${nextCycle}|${hours}`;
    const group = groups.get(key) ?? { nextCycle, hours, names: [] };
    group.names.push(String(line.params?.name)); groups.set(key, group);
  }
  return { other, groups: [...groups.values()] };
}
export default function BaseRotationPanel({ plan, onChange, presets, onLoad, initialMorale, owned, stages: calculatedStages }: {
  plan: BaseRotationPlan; onChange: (plan: BaseRotationPlan) => void; presets: SavedBasePreset[];
  onLoad: (id: string) => void; initialMorale: Record<string, number>; owned?: ReadonlySet<string>; imported: boolean;
  stages?: RotationStage[];
}) {
  const t = useSiteText(BASE_TEXT), word = useBaseNote();
  const stages = calculatedStages ?? analyzeRotation(plan, presets, initialMorale, owned), duration = plan.shifts.reduce((n, s) => n + s.hours, 0);
  const nextCycle = (text: string, next: boolean) => next ? t('rotation.nextCycle', { warning: text }) : text;
  return <section className="base-rotation-plan" aria-label={t('rotation.label')}>
    <div className="base-rotation-heading"><label>{t('rotation.startsAt')} <StyledSelect label={t('rotation.startTime')} value={String(plan.startHour)} onChange={v => onChange({ ...plan, startHour: Number(v) })} options={Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: t('rotation.hour', { hour: String(h).padStart(2, '0') }) }))} /></label><span className="hint">{t('rotation.repeats', { hours: duration || '—' })}</span></div>
    <p className="hint">{t('rotation.intro')}</p>
    {!presets.length && <p className="base-empty-message">{t('rotation.empty')}</p>}
    {plan.shifts.map((shift, index) => {
      const stage = stages[index], repeat = stages[index + plan.shifts.length];
      const warnings = groupWarnings([...uniqueNotes(stage?.warnings ?? []).map(line => ({ line, nextCycle: false })), ...uniqueNotes(repeat?.warnings ?? []).map(line => ({ line, nextCycle: true }))]);
      const warningCount = warnings.other.length + warnings.groups.length;
      return <div className="base-rotation-shift" key={shift.id}>
        <div className="base-rotation-time"><strong>{rotationClock(plan.startHour, stage.start)}</strong><span>{t('rotation.until', { time: rotationClock(plan.startHour, stage.end) })}</span></div>
        <StyledSelect label={t('rotation.shiftSetup', { n: index + 1 })} placeholder={t('rotation.chooseSetup')} value={shift.presetId} onChange={v => onChange({ ...plan, shifts: plan.shifts.map(s => s.id === shift.id ? { ...s, presetId: v } : s) })} options={presets.map(p => ({ value: p.id, label: p.name }))} />
        <label>{t('rotation.hours')} <NumberInput aria-label={t('rotation.shiftHours', { n: index + 1 })} min="0.25" max="48" step="0.25" value={shift.hours} onChange={e => { const hours = Number(e.target.value); if (hours >= 0.25 && hours <= 48) onChange({ ...plan, shifts: plan.shifts.map(s => s.id === shift.id ? { ...s, hours } : s) }); }} /></label>
        <button type="button" className="ghost" disabled={!presets.some(p => p.id === shift.presetId)} onClick={() => onLoad(shift.presetId)}>{t('rotation.view')}</button>
        <button type="button" className="ghost btn-icon" disabled={index === 0} aria-label={t('rotation.earlier', { n: index + 1 })} onClick={() => { const shifts = [...plan.shifts]; [shifts[index - 1], shifts[index]] = [shifts[index], shifts[index - 1]]; onChange({ ...plan, shifts }); }}>↑</button>
        <button type="button" className="ghost" aria-label={t('rotation.removeShift', { n: index + 1 })} onClick={() => onChange({ ...plan, shifts: plan.shifts.filter(s => s.id !== shift.id) })}>{t('rotation.remove')}</button>
        <p className="base-rotation-team">{t('rotation.working', { names: stage.working.join(', ') || '—' })}<br />{t('rotation.resting', { names: stage.resting.join(', ') || '—' })}</p>
        {warningCount > 0 && <ul className="base-rotation-warnings">
          {warnings.other.map(w => <li key={`${w.nextCycle}${noteId(w.line)}`}>{nextCycle(word(w.line), w.nextCycle)}</li>)}
          {warnings.groups.map(g => <li key={`${g.nextCycle}|${g.hours}`}>{nextCycle(t('rotation.exhaustedTogether', { names: g.names.join(', '), count: g.names.length, hours: g.hours }), g.nextCycle)}</li>)}
        </ul>}
      </div>;
    })}
    <button type="button" className="primary" disabled={!presets.length || plan.shifts.length >= 24} onClick={() => onChange({ ...plan, shifts: [...plan.shifts, { id: crypto.randomUUID(), presetId: presets[0]?.id ?? '', hours: 12 }] })}>{t('rotation.add')}</button>
  </section>;
}
