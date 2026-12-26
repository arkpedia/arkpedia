import type { RewardSummary } from './rewardSummary';
import type { ResolvedRewardStore } from './rewardTotals';
import { tableRewardStores, TABLE_REWARD_LABEL, type TableRewardGroup } from './tableRewards';

const event = '[Side Story ‐ Crossover] Sur le lac lune vivante';
// Replayed by the event-mail importer from Hypergryph's notice, section four.
// A staging build can read the live catalogue while the first mail import is pending.
const previewMail: TableRewardGroup = {
  kind: 'mail',
  title: 'Daily mail rewards',
  region: 'CN',
  source: 'https://ak.hypergryph.com/news/9681',
  items: [{ name: 'Full Moon Headhunting Permit', count: 10, kind: 'permit', id: 'LINKAGE_TKT_GACHA_7701' }],
  lines: ['One permit per day for 10 days. Each permit is valid only on Some Evening of White and Mystic Blue.'],
};
const permitIcon = '/material-icons/Headhunting%20Permit.webp';

export function withPreviewEventMail<T extends { name: string; rewardStores: ResolvedRewardStore[]; summary?: RewardSummary | null }>(props: T): T {
  if (props.name !== event || props.rewardStores.some(store => store.type === TABLE_REWARD_LABEL.mail)) return props;
  const rewardStores = [...props.rewardStores, ...tableRewardStores([previewMail], () => permitIcon)];
  if (!props.summary) return { ...props, rewardStores };

  const items = previewMail.items.map(({ name, count }) => ({ name, count, iconPath: permitIcon }));
  const summary = {
    sources: [...props.summary.sources, TABLE_REWARD_LABEL.mail],
    rows: props.summary.rows.some(row => row.label === 'Headhunting')
      ? props.summary.rows.map(row => row.label === 'Headhunting' ? { ...row, items: [...row.items, ...items] } : row)
      : [...props.summary.rows, { label: 'Headhunting', items }],
  };
  return { ...props, rewardStores, summary };
}
