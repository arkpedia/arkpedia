import { Fragment } from 'react';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';

/** The displayed names only. Callers retain the underlying faction keys. */
export default function FactionNames({ names }: { names: readonly string[] }) {
  const official = useOfficialRecordNames();
  return names.map((name, index) => {
    const own = official.faction(name);
    return <Fragment key={`${name}-${index}`}>{index > 0 && ', '}<span lang={own ? official.lang : 'en'}>{own ?? name}</span></Fragment>;
  });
}
