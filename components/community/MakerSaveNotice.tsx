import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { TIER_LIST_TEXT } from '@/lib/tier-list/strings';
import styles from './TierList.module.css';

export default function MakerSaveNotice({ shared, labels }: {
  shared: boolean; labels: { saved: string; notSaved: string };
}) {
  const sync = useCloudSync();
  const text = useSiteText(TIER_LIST_TEXT);
  const enabled = sync.status === 'ready' && sync.remote?.personalSync;
  return <p className={`hint ${styles.notice}`} role="status">{shared ? labels.notSaved : enabled ? text('syncEnabled') : labels.saved}</p>;
}
