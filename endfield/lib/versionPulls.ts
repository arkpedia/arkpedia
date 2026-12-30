import { COST } from './gacha';
import type { RewardList } from './versions';

// Sign-in permits have their own names, distinct from the banner titles.
const permitOperators: Record<string, string> = {
  'Blood Unbound Headhunting Permit': 'Warfarin',
  'Sprout the Goldtassels Headhunting Permit': 'Namtch',
};

/** Count only the individual drops in the visible list, never a headline or a
 * description. Missing icons leave the same item names in both renderers. */
export function versionPulls(rows: (RewardList & { title: string })[]) {
  let currency = 0, estimate = 0, basic = 0, minimum = false;
  const limited = new Map<string, number>();
  const estimates: string[] = [], unknown: string[] = [];
  for (const { title, items } of rows) {
    for (const { label, amount } of items ?? []) {
      const match = /^(≈|Up to )?(\d+)(\+)?$/.exec(amount.replaceAll(',', ''));
      if (label === 'Oroberyl') {
        if (!match) unknown.push(title);
        else if (match[1] === '≈') {
          estimate += Number(match[2]);
          estimates.push(title);
        } else {
          currency += Number(match[2]);
          minimum ||= !!match[3];
        }
      } else if (match && !match[1] && label.endsWith(' Headhunting Permit')) {
        if (label === 'Basic Headhunting Permit') basic += Number(match[2]);
        else limited.set(label, (limited.get(label) ?? 0) + Number(match[2]));
      }
    }
  }

  // Pool remainders across sources before converting to whole pulls.
  const converted = Math.floor(currency / COST.oroberyl);
  const permits = [...limited.values()].reduce((sum, count) => sum + count, basic);
  const total = converted + permits;
  if (!total) return null;
  const plus = minimum ? '+' : '';
  const withEstimates = Math.floor((currency + estimate) / COST.oroberyl) + permits;
  return {
    label: 'Total pulls', value: total + plus, condition: 'With all rewards claimed',
    breakdown: [
      currency && `${converted} from ${currency.toLocaleString('en-US')}${plus} Oroberyl`,
      ...Array.from(limited, ([item, count]) => `${count} ${permitOperators[item] ?? item.replace(/ Headhunting Permit$/, '')}`),
      basic && `${basic} basic permits`,
    ].filter(Boolean).map((part, i) => i ? `+ ${part}` : String(part)),
    note: [
      estimate && `≈${withEstimates} with ${estimates.join(' and ')}`,
      unknown.length && `Excludes ${unknown.join(' and ')}`,
    ].filter(Boolean).join(' · '),
  };
}
