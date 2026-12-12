import Image from '@/components/content/ContentImage';
import RecordPopover from '@/components/ui/RecordPopover';
import type { FarmingStage } from '@/lib/farming/farmingTypes';
import type { FarmingSource } from '@/lib/farming/farmingSources';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { FARMING_TEXT } from './strings';

const EVENT_STORE = 'Event Store';

export default function FarmingSourceChip({ stage, source }: { stage: FarmingStage; source?: FarmingSource }) {
  const t = useSiteText(FARMING_TEXT);
  const classes = `farming-stage-chip farming-kind-${stage.kind}`;
  // The record's "Event Store" is a label for the event shop, not a stage code: worded here.
  const label = stage.label === EVENT_STORE ? t('eventStore') : stage.label;
  if (!source) return <span className={classes} title={stage.fullLabel || label}>{label}</span>;
  return <RecordPopover label={t('showSource', { stage: label })} name={source.name} trigger={label} className={classes}>
    {source.art && <Image src={source.art} alt={source.name} width={640} height={360} className="record-popover-art" />}
  </RecordPopover>;
}
