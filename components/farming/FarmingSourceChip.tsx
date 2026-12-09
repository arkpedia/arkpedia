import Image from '@/components/content/ContentImage';
import RecordPopover from '@/components/ui/RecordPopover';
import type { FarmingStage } from '@/lib/farming/farmingTypes';
import type { FarmingSource } from '@/lib/farming/farmingSources';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { FARMING_TEXT } from './strings';

export default function FarmingSourceChip({ stage, source }: { stage: FarmingStage; source?: FarmingSource }) {
  const t = useSiteText(FARMING_TEXT);
  const classes = `farming-stage-chip farming-kind-${stage.kind}`;
  if (!source) return <span className={classes} title={stage.fullLabel || stage.label}>{stage.label}</span>;
  return <RecordPopover label={t('showSource', { stage: stage.label })} name={source.name} trigger={stage.label} className={classes}>
    {source.art && <Image src={source.art} alt={source.name} width={640} height={360} className="record-popover-art" />}
  </RecordPopover>;
}
