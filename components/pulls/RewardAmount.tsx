import Image from '@/components/content/ContentImage';
import { formatNumber } from '@/lib/pulls/format';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { PULLS_TEXT } from './strings';

/** Each resource's picture. Its name and unit are the page's words (`amount.*` in strings.ts). */
const resources = {
  sanity: '/stat-icons/sanity.webp',
  op: '/material-icons/Originite%20Prime.webp',
  permits: '/material-icons/Headhunting%20Permit.webp',
  pulls: '/material-icons/Headhunting%20Permit.webp',
  orundum: '/material-icons/Orundum.webp',
};

export function RewardAmount({ resource, amount, iconOnly = false, icon }: { icon?: string; iconOnly?: boolean; resource: keyof typeof resources; amount: number }) {
  const text = useSiteText(PULLS_TEXT);
  return <span className="pulls-reward-amount" title={text(`amount.${resource}.name`)}>
    <Image src={icon ?? resources[resource]} width={24} height={24} alt="" />
    <span>{formatNumber(amount)} <small className={iconOnly ? 'visually-hidden' : undefined}>{resource === 'pulls' && amount === 1 ? text('amount.pulls.one') : text(`amount.${resource}.unit`)}</small></span>
  </span>;
}
