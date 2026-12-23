import { useRouter } from 'next/router';
import { useEffect, useId, useRef, useState } from 'react';
import HomeCosmeticPreview from '@/components/home/HomeCosmeticPreview';
import HomePicker from '@/components/home/HomePicker';
import { HOME_SCREEN_TEXT } from '@/components/home/homeScreenStrings';
import styles from '@/components/home/HomeScreen.module.css';
import SegmentedControl from '@/components/ui/SegmentedControl';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import { siteTablesStaticProps } from '@/lib/content/server';
import { getHomePreview, homePreviewCatalogue } from '@/lib/home/previews';
import { useSiteText } from '@/lib/i18n/useSiteText';

export const getStaticProps = siteTablesStaticProps;

const catalogue = homePreviewCatalogue();
// The curated CN collaborations have English scene titles but no Global cosmetic names.
const backgrounds = catalogue.backgrounds.map(({ id, title }) => ({ id, name: title }));
// Keep the default and Background only together on the first row.
const themes = catalogue.themes.slice().sort((a, b) =>
  Number(b.id === catalogue.defaultThemeId) - Number(a.id === catalogue.defaultThemeId),
).map(({ id, name, backgroundId }) => ({
  id, name: /\p{Script=Han}/u.test(name) ? backgrounds.find(room => room.id === backgroundId)?.name ?? name : name,
}));

type PickerMode = 'both' | 'background' | 'theme';

export default function HomeScreenPage() {
  const t = useSiteText(HOME_SCREEN_TEXT);
  const router = useRouter();
  const panelId = useId();
  const handle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<PickerMode>('both');

  useEffect(() => {
    if (!open) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return;
      setOpen(false);
      handle.current?.focus({ preventScroll: true });
    }
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [open]);

  // Check a radio immediately, even while the shallow URL update is in flight.
  const [pending, setPending] = useState<{ background: string; theme: string }>();
  const background = pending?.background ?? backgrounds.find(item => item.id === router.query.background)?.id ?? catalogue.defaultBackgroundId;
  const theme = pending?.theme ?? (router.query.theme === 'none' ? 'none' :
    themes.find(item => item.id === router.query.theme)?.id ?? catalogue.defaultThemeId);
  const preview = getHomePreview(background, theme === 'none' ? undefined : theme);
  const pair = `${background}:${theme}`;

  function select(next: { background: string } | { theme: string }) {
    const selection = { background, theme, ...next };
    setPending(selection);
    void router.replace({ pathname: router.pathname, query: { ...router.query, ...selection } },
      undefined, { shallow: true, scroll: false }).finally(() => {
      setPending(current => current === selection ? undefined : current);
    });
  }

  return <>
    <PageMeta title={t('title')} description={t('description')} path="/home-screen" />
    <PageHeader slim compact eyebrow={t('eyebrow')} title={t('title')} />
    <main className={styles.workspace}>
      <div className={styles.frame}>
        {preview && <HomeCosmeticPreview inline key={pair} preview={preview} />}
        <button ref={handle} type="button" data-home-picker="handle" className={`primary btn-icon ${styles.handle}`} aria-expanded={open}
          aria-controls={panelId} aria-label={t(open ? 'hide' : 'show')} title={t(open ? 'hide' : 'show')}
          onClick={() => setOpen(!open)}>
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d={open ? 'M9 5l7 7-7 7' : 'M15 5l-7 7 7 7'} />
          </svg>
        </button>
        <div data-home-picker="drawer" className={styles.drawer} id={panelId} inert={!open}>
          <SegmentedControl<PickerMode> className={styles.modes} label={t('picker')} value={mode}
            options={(['background', 'theme', 'both'] as const).map(value => ({ value, label: t(value) }))}
            onChange={setMode} />
          {mode !== 'theme' && <HomePicker label={t('background')} items={backgrounds} selected={background}
            onSelect={id => select({ background: id })} />}
          {mode !== 'background' && <HomePicker label={t('theme')} items={[{ id: 'none', name: t('none') }, ...themes]} selected={theme}
            onSelect={id => select({ theme: id })} />}
        </div>
      </div>
    </main>
  </>;
}
