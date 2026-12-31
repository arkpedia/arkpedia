import Link from 'next/link';
import { useRouter } from 'next/router';
import { useAccountActions } from '@/components/account/AccountActions';
import ProfileAvatar from '@/components/account/ProfileAvatar';
import ActionPopover from '@/components/ui/ActionPopover';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import { useEditionHref, usePageEdition } from '@/lib/edition/pageEdition';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { PROFILE_LINKS } from '@/lib/nav/navLinks';
import { ICONS } from './NavIcons';
import { CHROME_TEXT } from './strings';

const icon = (name: string) => <span className="site-nav-icon" aria-hidden="true">{ICONS[name]}</span>;

export function AccountSettingsItems() {
  const actions = useAccountActions();
  const t = useSiteText(CHROME_TEXT);
  return <>
    <button type="button" className="btn-bare site-nav-popitem" onClick={() => actions.open('import')}>{icon('transfer')}{t('settings.transfer')}</button>
    <button type="button" className="btn-bare site-nav-popitem" onClick={() => actions.open('settings')}>{icon('settings')}{t('settings.account')}</button>
  </>;
}

/** Both editions use the same Arkpedia identity. Imports and collections belong to Arknights. */
export default function ProfileMenu({ onOpen }: { onOpen?: () => void }) {
  const sync = useCloudSync();
  const actions = useAccountActions();
  const router = useRouter();
  const t = useSiteText(CHROME_TEXT);
  const href = useEditionHref();
  const endfield = usePageEdition() === 'endfield';
  const label = sync.remote ? t('account.mine') : sync.status === 'signed-out' ? t('account.login') : t('account.guest');
  const profile = href(PROFILE_LINKS[0].href);
  const accountLink = (panel: string, text: string, symbol: string) => {
    const active = router.pathname === profile && String(router.query.panel ?? 'profile') === panel;
    return <Link prefetch={false} className={`site-nav-popitem${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined} href={panel === 'profile' ? profile : `${profile}?panel=${panel}`}>{icon(symbol)}{text}</Link>;
  };
  return <ActionPopover navigation width={284} label={label} onOpen={onOpen} trigger={<ProfileAvatar size={36} fallbackSize={20} />} className="profile-avatar-trigger">
    <div className="profile-identity">
      <span className="profile-portrait"><ProfileAvatar size={44} fallbackSize={24} /></span>
      <div>
        <p className="label-tag">{sync.remote ? t('account.mine') : t('account.local')}</p>
        <strong>{sync.remote?.profile?.username ?? t('account.guest')}</strong>
      </div>
    </div>
    {sync.status === 'signed-out' && <button type="button" className="btn-bare site-nav-popitem" onClick={() => actions.open('settings')}>{icon('profile')}{t('account.login')}</button>}
    {accountLink('profile', t('account.profile'), 'profile')}
    {endfield ? <>
      {sync.status !== 'signed-out' && <button type="button" className="btn-bare site-nav-popitem" onClick={() => actions.open('settings')}>{icon('settings')}{t('settings.account')}</button>}
    </> : <>
      {accountLink('pulls', t('account.pulls'), 'history')}
      {accountLink('operators', t('account.operators'), 'roster')}
      {accountLink('skins', t('account.skins'), 'skins')}
      {accountLink('following', t('account.following'), 'friends')}
      <div className="profile-options"><AccountSettingsItems /></div>
    </>}
  </ActionPopover>;
}
