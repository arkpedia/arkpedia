import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';

/**
 * A material's or other item's name as the reader's own game client prints it (Japanese,
 * Korean, Simplified Chinese), marked with that language, and the English name otherwise.
 *
 * Display only: `name` stays the site's English name for every lookup, icon path, sort and
 * stored key; nothing reads the name this prints. A title, alt or aria-label takes the
 * same name as a string from `useOfficialRecordNames().itemName(name)`.
 */
export default function ItemName({ name }: { name: string }) {
  const names = useOfficialRecordNames();
  const official = names.item(name);
  return official ? <span lang={names.lang}>{official}</span> : <>{name}</>;
}

/** An event reward's name, which is an operator's or an item's, the same way. */
export function RewardName({ name }: { name: string }) {
  const names = useOfficialRecordNames();
  const official = names.reward(name);
  return official ? <span lang={names.lang}>{official}</span> : <>{name}</>;
}
