import { useEffect, useState } from 'react';
import Image from '@/components/content/ContentImage';
import { THEME_COLOR } from '@/lib/nav/themeColor';
import { switchTheme } from '@/lib/ui/themeSwitch';
import { CLOUD_RESTORED_EVENT } from '@/lib/cloud-account/events';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { CHROME_TEXT } from './strings';

export default function ThemeToggle({ menu = false }: { menu?: boolean }) {
  const [theme, setTheme] = useState<'dark' | 'light' | null>(null);
  const t = useSiteText(CHROME_TEXT);

  useEffect(() => {
    const read = () => setTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
    read();
    window.addEventListener(CLOUD_RESTORED_EVENT, read);
    return () => window.removeEventListener(CLOUD_RESTORED_EVENT, read);
  }, []);

  // The wipe, the stored choice and the browser chrome's colour (the boot script in
  // _document does the same for the first paint) are lib/ui/themeSwitch.ts's.
  function toggle() {
    const next = theme === 'light' ? 'dark' : 'light';
    switchTheme(next, { themeColor: THEME_COLOR[next], render: () => setTheme(next) });
  }

  // Avoid a server/client mismatch -- render nothing until mounted,
  // since the real theme can only be known client-side. Disabled so the
  // placeholder isn't a dead control in the tab order for that moment.
  if (!theme) return <button type="button" className={menu ? 'theme-toggle theme-toggle-menu btn-bare site-nav-popitem' : 'theme-toggle'} aria-label={t('theme.toggle')} disabled />;

  return (
    <button
      type="button"
      className={menu ? 'theme-toggle theme-toggle-menu btn-bare site-nav-popitem' : 'theme-toggle'}
      onClick={toggle}
      aria-label={theme === 'light' ? t('theme.toDark') : t('theme.toLight')}
      title={theme === 'light' ? t('theme.toDark') : t('theme.toLight')}
    >
      {/* Decorative -- the button's aria-label already names the action, and a
          second name from alt made screen readers announce it twice. Suzuran is Arkpedia's
          theme switch, in the bar and in Settings alike; in Settings the row also says what
          pressing it does. */}
      <Image src="/six-star-icons/Suzuran - Base.webp" alt="" width={22} height={22} />
      {menu && <span>{theme === 'light' ? t('theme.toDark') : t('theme.toLight')}</span>}
    </button>
  );
}
