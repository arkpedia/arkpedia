import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Image from '@/components/content/ContentImage';
import { THEME_COLOR } from '@/lib/nav/themeColor';
import { CLOUD_RESTORED_EVENT } from '@/lib/cloud-account/events';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { CHROME_TEXT } from './strings';

export default function ThemeToggle({ menu = false }: { menu?: boolean }) {
  const [theme, setTheme] = useState<'dark' | 'light' | null>(null);
  const t = useSiteText(CHROME_TEXT);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const read = () => setTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
    read();
    window.addEventListener(CLOUD_RESTORED_EVENT, read);
    return () => window.removeEventListener(CLOUD_RESTORED_EVENT, read);
  }, []);

  /* The new theme opens out of the button as a circle (motion.css, theme-reveal): a View
     Transition holds the old page still while the new one is drawn over it. Where the
     browser has none, or the reader asked for less motion, the theme simply changes. */
  function toggle() {
    const doc = document as Document & { startViewTransition?: (update: () => void) => { finished: Promise<unknown> } };
    if (!doc.startViewTransition || !button.current || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      apply();
      return;
    }
    const box = button.current.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const root = document.documentElement;
    root.style.setProperty('--theme-x', `${x}px`);
    root.style.setProperty('--theme-y', `${y}px`);
    root.style.setProperty('--theme-r', `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`);
    root.setAttribute('data-theme-switch', '');
    doc.startViewTransition(() => flushSync(apply)).finished.finally(() => root.removeAttribute('data-theme-switch'));
  }

  function apply() {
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
      ref={button}
      onClick={toggle}
      aria-label={theme === 'light' ? t('theme.toDark') : t('theme.toLight')}
      title={theme === 'light' ? t('theme.toDark') : t('theme.toLight')}
    >
      {/* Decorative -- the button's aria-label already names the action, and a
          second name from alt made screen readers announce it twice. */}
      <Image src="/six-star-icons/Suzuran - Base.webp" alt="" width={22} height={22} />
      {menu && <span>{theme === 'light' ? t('theme.light') : t('theme.dark')}</span>}
    </button>
  );
}
