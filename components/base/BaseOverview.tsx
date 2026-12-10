import Image from '@/components/content/ContentImage';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import type { BaseOperator } from '@/lib/operators/operatorTypes';
import type { BaseAssignments, FacilityDef } from '@/lib/base/baseTypes';
import { PRODUCTION_SPOTS } from '@/lib/base/baseConfig';
import BaseMap from './BaseMap';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { BASE_TEXT } from './strings';
import { useFacilityName } from './useBaseText';

export interface BaseRoomSummary { id: string; metric: string; detail: string; deadline?: number | null; workers: { name: string; morale: number | null; rate: number | null }[] }
export default function BaseOverview({ facilities, assignments, operators, summaries, selected, onSelect, readOnly = false, loginInterval = 12 }: {
  facilities: FacilityDef[]; assignments: BaseAssignments; operators: BaseOperator[]; summaries: BaseRoomSummary[];
  selected: string | null; onSelect: (id: string) => void; readOnly?: boolean; loginInterval?: number;
}) {
  const t = useSiteText(BASE_TEXT), facilityName = useFacilityName();
  const byName = new Map(operators.map(op => [op.name, op]));
  return <BaseMap><div className="base-overview" aria-label={t('overview.label')}>
    <span className="base-overview-elevator" style={{ gridArea: 'elevA' }} aria-hidden="true" />
    <span className="base-overview-elevator" style={{ gridArea: 'elevC' }} aria-hidden="true" />
    {facilities.filter(f => f.kind !== 'elevator').map(f => {
      const slots = assignments[f.id] ?? [], summary = summaries.find(s => s.id === f.id), spot = PRODUCTION_SPOTS.find(s => s.id === f.id);
      const position = spot ? `B${spot.row}0${spot.column}` : f.kind === 'dormitory' ? t('overview.dorm', { n: f.id.slice(-1) }) : '';
      const room = facilityName(f.label, f.kind), label = { room, level: f.level, filled: slots.filter(Boolean).length, capacity: f.capacity };
      return <button key={f.id} type="button" className={`btn-bare base-overview-room base-overview-${f.kind}`} style={{ gridArea: f.gridArea }} aria-pressed={selected === f.id} aria-label={position ? t('overview.roomLabel', { position, ...label }) : t('overview.roomLabelPlain', label)} onClick={() => onSelect(f.id)}>
        <span className="base-overview-room-head"><span>{position || room}</span><span>{f.level ? t('overview.level', { level: f.level }) : t('overview.unbuilt')}</span></span>
        {position && <strong className="base-overview-room-name">{room}</strong>}
        <span className="base-overview-staff">
          {slots.map((slot, index) => {
            const op = slot && byName.get(slot.operatorName);
            return <span key={index} className="base-overview-slot" title={slot?.operatorName ?? t('overview.emptySlot')}>{op ? <Image src={getOperatorIconPath(op)} alt={op.name} width={36} height={36} /> : <span aria-hidden="true">+</span>}</span>;
          })}
          {!f.capacity && <span className="hint">{readOnly ? t('overview.notBuilt') : t('overview.buildRoom')}</span>}
        </span>
        <span className="base-overview-result">{summary?.metric || (f.level ? t('overview.noOperators') : '')}</span>
        <span className="base-overview-detail">{summary?.detail || '\u00a0'}</span>
        {summary?.deadline != null && <span className={`base-overview-deadline${summary.deadline < loginInterval ? ' prod-danger' : ''}`}>{t('overview.untilTired', { hours: summary.deadline.toFixed(1) })}</span>}
      </button>;
    })}
  </div></BaseMap>;
}
