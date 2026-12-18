import { useRouter } from 'next/router';
import ProfileMenu, { AccountSettingsItems } from './ProfileMenu';
import MusicVisualizerSetting from '@/components/music/MusicVisualizerSetting';
import Link from 'next/link';
import { ICONS } from './NavIcons';
import ActionPopover, { SETTINGS_MENU_CAP } from '@/components/ui/ActionPopover';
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
  const t = useSiteText(CHROME_TEXT);
  const icon = (name: string) => <span className="site-nav-icon" aria-hidden="true">{ICONS[name]}</span>;
  return <div className="header-utilities">
    <div className="header-utility-actions">
    <SiteSearchTrigger variant={mobile ? 'mobile' : 'bar'} control={search} />
    <ActionPopover navigation label={t('settings.title')} onOpen={onOpen} width={288} cap={SETTINGS_MENU_CAP} align="end" trigger={ICONS.settings}>
      <ServerSetting />
      <p className="label-tag">{t('settings.appearance')}</p><ThemeToggle menu />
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
