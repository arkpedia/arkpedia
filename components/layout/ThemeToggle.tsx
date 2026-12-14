import { useEffect, useState } from 'react';
import Image from '@/components/content/ContentImage';
import { THEME_COLOR } from '@/lib/nav/themeColor';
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

  function toggle() {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    if (next === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    try {
      localStorage.setItem('theme', next);
    } catch {
      // localStorage unavailable (private browsing, etc.) -- theme
      // just won't persist across visits, not worth failing over.
    }
    // Keep browser chrome (mobile URL bar etc.) on the theme's --bg; the boot
    // script in _document does the same for the initial paint.
    document.querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_COLOR[next === 'light' ? 'light' : 'dark']);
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
          second name from alt made screen readers announce it twice. In Settings the row
          says what it does, with the half-lit disc the Endfield site's Settings uses
          (the owner preferred that menu, 2026-12-14); the standalone toggle keeps Suzuran. */}
      {menu ? <>
        <svg className="theme-toggle-disc" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
          <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M10 2a8 8 0 0 0 0 16Z" fill="currentColor" />
        </svg>
        <span>{theme === 'light' ? t('theme.toDark') : t('theme.toLight')}</span>
      </> : <Image src="/six-star-icons/Suzuran - Base.webp" alt="" width={22} height={22} />}
    </button>
  );
}
