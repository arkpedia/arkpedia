import DataLink from './DataLink';
import SegmentedControl from '@/components/ui/SegmentedControl';
import type { AccountRecord, OwnedFilter as Filter } from '@/lib/account/accountStore';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { ACCOUNT_TEXT } from './strings';

/** How many of the listed items the account owns and does not, under every other filter. */
export interface OwnedCounts { owned: number; missing: number }

export function countOwned<T>(items: readonly T[], isOwned: (item: T) => boolean): OwnedCounts {
  const owned = items.reduce((n, item) => n + (isOwned(item) ? 1 : 0), 0);
  return { owned, missing: items.length - owned };
}

/*
 * All / Owned / Not owned, from the imported account (lib/account/accountStore): one
 * pick-one control, drawn in the same place on the roster, the skins gallery and the Skin
 * Planner. Without an import, open the shared Import / export dialog rather than disabled
 * filter choices. Each option counts what it would show,
 * under the list's other filters: what is left of a 6★ Guard search, not of the whole roster.
 */
export default function OwnedFilter({ value, onChange, account, label, counts }: {
  value: Filter;
  /** Required, so every list that draws the filter counts for it (countOwned over the list
   *  with every filter but this one applied). */
  counts: OwnedCounts;
  onChange: (value: Filter) => void;
  account: AccountRecord | null;
  /** The group's accessible name: "Operators you own". */
  label: string;
}) {
  const text = useSiteText(ACCOUNT_TEXT);
  if (!account) {
    return <DataLink />;
  }
  const options = [
    { value: 'all', label: text('owned.all'), count: counts.owned + counts.missing },
    { value: 'owned', label: text('owned.owned'), count: counts.owned },
    { value: 'missing', label: text('owned.missing'), count: counts.missing },
  ] as const;
  return <SegmentedControl className="owned-filter" label={label} value={value} options={options} onChange={onChange} />;
}
