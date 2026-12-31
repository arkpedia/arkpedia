import { useTimingLabel } from '@/components/ui/useTimingQualifier';
import { bannerDisplayName } from '@/lib/gacha/bannerDisplayName';
import ImportDialog from '@/components/account/ImportDialog';
import type { BudgetRow } from '@/lib/pulls/plan';
import { formatDayMonthYear, formatNumber, pullTiming } from '@/lib/pulls/format';
import type { Holdings } from '@/lib/pulls/pulls';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { RewardAmount } from './RewardAmount';
import PullResourceAmounts from './PullResourceAmounts';
import { PULLS_TEXT } from './strings';

export default function AvailablePullsDialog({ row, holdings, income, rewards, reserved, packGain, bought, includePast, resources, reservedOP, useOP, stageClearOP, hasPastClears, onClose }: {
  packGain: number; bought: Holdings & { predictedPricing?: true };
  row: BudgetRow; holdings: number; income: number; rewards: number; reserved: number;
  resources: { held: Holdings; income: Holdings; rewards: Holdings }; reservedOP: number; useOP: boolean; stageClearOP: number; hasPastClears: boolean;
  includePast: boolean; onClose: () => void;
}) {
  const text = useSiteText(PULLS_TEXT);
  const timingLabel = useTimingLabel();
  const locale = useSiteLocale();
  const timing = pullTiming(row.banner);
  const sources = [
    { id: 'held', name: text('available.held'), amounts: <PullResourceAmounts amounts={resources.held} useOP={useOP} />, detail: text('available.heldDetail'), value: holdings },
    { id: 'income', name: text('available.income'), amounts: <PullResourceAmounts amounts={resources.income} useOP={useOP} />, detail: text('available.incomeDetail'), value: income },
    ...(bought.orundum || bought.originitePrime || bought.permits ? [{ id: 'packs', name: text(bought.predictedPricing ? 'packs.forecast' : 'packs.title'), amounts: <PullResourceAmounts amounts={bought} useOP={useOP} />, detail: text('packs.available'), value: packGain }] : []),
    { id: 'rewards', name: includePast ? text('rewards.eventAndPast') : text('rewards.event'), amounts: <PullResourceAmounts amounts={resources.rewards} useOP={useOP} />,
      detail: text(includePast ? 'available.rewardsDetailPast' : 'available.rewardsDetail', { op: formatNumber(stageClearOP) }), value: rewards },
    { id: 'skins', name: text('available.skins'), amounts: <RewardAmount resource="op" amount={reservedOP} />, detail: useOP ? text('available.skinsDetail') : text('available.skinsDetailOff'), value: -reserved, deduction: true },
    { id: 'earlier', name: text('available.earlier'), amounts: <RewardAmount resource="pulls" amount={row.spentBefore} />, detail: text('available.earlierDetail'), value: -row.spentBefore, deduction: true },
    { id: 'free', name: text('available.free'), amounts: <RewardAmount resource="pulls" amount={row.free} />, detail: text('available.freeDetail'), value: row.free },
    ...(row.packTickets ? [{ id: 'packTickets', name: text('packs.tickets'), amounts: <RewardAmount resource="pulls" amount={row.packTickets} />, detail: text('packs.ticketDetail', { banner: bannerDisplayName(row.goal.banner) }), value: row.packTickets }] : []),
  ];
  return <ImportDialog title={text('available.title')} className="pulls-available-dialog" onClose={onClose}>
    <div className="pulls-income-body">
      <p className="pulls-breakdown-context"><strong>{bannerDisplayName(row.goal.banner)}</strong><span>{[text('available.through', { date: formatDayMonthYear(row.goal.spendOn, locale) }), timingLabel(timing), text('available.atClose')].filter(Boolean).join(' · ')}</span></p>
      {!useOP && <p className="hint">{text('available.opOff')}</p>}
      <table className="pulls-report pulls-available-report">
        <thead><tr><th scope="col">{text('report.source')}</th><th scope="col">{text('available.details')}</th><th scope="col">{text('report.pulls')}</th></tr></thead>
        <tbody>
          {sources.map(source => <tr key={source.id}><th scope="row">{source.name}</th><td><span className="pulls-breakdown-detail">{source.amounts}<span>{source.detail}</span></span></td><td>{source.deduction || source.value < 0 ? '−' : '+'}{formatNumber(Math.abs(source.value))}</td></tr>)}
          <tr className="pulls-report-sum"><th scope="row">{text('available.sum')}</th><td>{text('available.sumDetail')}</td><td>{formatNumber(row.available)}</td></tr>
        </tbody>
      </table>
      <p className="hint">{text('available.wholePulls')}</p>
      {hasPastClears && <p className="hint">{includePast ? text('available.pastIncluded') : text('available.pastExcluded')}</p>}
    </div>
  </ImportDialog>;
}
