import type { Holdings } from '@/lib/pulls/pulls';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { RewardAmount } from './RewardAmount';
import { PULLS_TEXT } from './strings';

export default function PullResourceAmounts({ amounts, useOP }: { amounts: Holdings; useOP: boolean }) {
  const text = useSiteText(PULLS_TEXT);
  return <span className="pulls-breakdown-resources">
    <RewardAmount resource="orundum" amount={amounts.orundum} />
    <span className={useOP ? undefined : 'pulls-report-uncounted'} title={useOP ? undefined : text('resources.opNotCounted')}><RewardAmount resource="op" amount={amounts.originitePrime} /></span>
    <RewardAmount resource="permits" amount={amounts.permits} />
  </span>;
}
