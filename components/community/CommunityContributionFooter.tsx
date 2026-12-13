import Link from 'next/link';
import { useCommunitySharing } from '@/lib/community/SharingProvider';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMUNITY_TEXT } from './strings';

export default function CommunityContributionFooter() {
  const sharing = useCommunitySharing();
  const sync = useCloudSync();
  const text = useSiteText(COMMUNITY_TEXT);
  const contributing = !!sync.remote && !!sharing.state?.stats;

  return <div className="account-shortcuts">
    {contributing && <span>{text('footer.contributing')}</span>}
    <Link prefetch={false} className="ghost btn-sm" href="/account?settings=community">
      {contributing ? text('footer.turnOff') : text('footer.contribute')}
    </Link>
  </div>;
}
