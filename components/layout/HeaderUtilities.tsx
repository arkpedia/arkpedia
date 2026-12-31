import { useRouter } from 'next/router';
import ProfileMenu, { AccountSettingsItems } from './ProfileMenu';
import MusicVisualizerSetting from '@/components/music/MusicVisualizerSetting';
import Link from 'next/link';
import { ICONS } from './NavIcons';
import ActionPopover, { SETTINGS_MENU_CAP } from '@/components/ui/ActionPopover';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { setSetting } from '@/lib/settings/siteSettings';
import { useSiteSetting } from '@/lib/settings/useSiteSetting';
import ThemeToggle from './ThemeToggle';
import LanguageSetting from './LanguageSetting';
import ServerSetting from './ServerSetting';
import EventMusicSetting from '@/components/music/EventMusicSetting';
import ServerClock from './ServerClock';
import { SiteSearchTrigger, type SiteSearchControl } from './SiteSearch';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { CHROME_TEXT } from './strings';

export default function HeaderUtilities({ search, mobile = false, onOpen }: { search: SiteSearchControl; mobile?: boolean; onOpen?: () => void }) {
  const router = useRouter();
  const nav = useSiteSetting('desktopNav');
  const motion = useSiteSetting('ambientMotion');
  const t = useSiteText(CHROME_TEXT);
  const icon = (name: string) => <span className="site-nav-icon" aria-hidden="true">{ICONS[name]}</span>;
  return <div className="header-utilities">
    <div className="header-utility-actions">
    <SiteSearchTrigger variant={mobile ? 'mobile' : 'bar'} control={search} />
    <ActionPopover navigation label={t('settings.title')} onOpen={onOpen} width={344} cap={SETTINGS_MENU_CAP} align="end" trigger={ICONS.settings}>
      <div className="settings-title">{icon('settings')}{t('settings.title')}</div>
      <ServerSetting />
      {!mobile && <>
        <p className="label-tag">{t('settings.navigation')}</p>
        <SegmentedControl className="settings-layout" label={t('settings.navigation')} value={nav}
          onChange={value => setSetting('desktopNav', value)} options={[
            { value: 'top', label: t('settings.top'), icon: <LayoutIcon /> },
            { value: 'left', label: t('settings.left'), icon: <LayoutIcon side /> },
          ]} />
      </>}
      <p className="label-tag">{t('settings.appearance')}</p><ThemeToggle menu />
      <div className="settings-motion">
        <span>{t('settings.motion')}</span>
        <SegmentedControl label={t('settings.motion')} value={motion} onChange={value => setSetting('ambientMotion', value)}
          options={[{ value: 'system', label: t('settings.system') }, { value: 'off', label: t('settings.reduced') }]} />
      </div>
      <p className="settings-motion-help">{t('settings.motionHelp')}</p>
      <p className="label-tag">{t('settings.audio')}</p><EventMusicSetting /><MusicVisualizerSetting menu />
      <LanguageSetting />
      <p className="label-tag">{t('settings.data')}</p>
      <AccountSettingsItems />
      <Link prefetch={false} className="site-nav-popitem" href="/cookies">{icon('privacy')}{t('settings.privacy')}</Link>
      {typeof window !== 'undefined' && window.location.hostname === 'admin.arkpedia.net' && (
        <Link prefetch={false} className="site-nav-popitem" href="/dashboard/campaigns" aria-current={router.pathname === '/dashboard/campaigns' ? 'page' : undefined}>
          {icon('grid')}{t('settings.admin')}
        </Link>
      )}
    </ActionPopover>
    </div>
    <ServerClock variant={mobile ? 'mobile' : 'bar'} />
    <div className="header-utility-actions">
    <ProfileMenu onOpen={onOpen} />
    </div>
  </div>;
}

function LayoutIcon({ side = false }: { side?: boolean }) {
  return <svg width="20" height="18" viewBox="0 0 20 18" fill="none" aria-hidden="true">
    <rect x="1" y="2" width="18" height="14" rx="2" stroke="currentColor" />
    <rect x="3" y="4" width={side ? 3 : 14} height={side ? 10 : 3} rx=".5" fill="currentColor" />
  </svg>;
}
