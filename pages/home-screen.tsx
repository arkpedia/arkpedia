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

type PickerMode = 'background' | 'theme';

function Chevron({ right }: { right: boolean }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <path d={right ? 'M9 5l7 7-7 7' : 'M15 5l-7 7 7 7'} />
  </svg>;
}

export default function HomeScreenPage() {
  const t = useSiteText(HOME_SCREEN_TEXT);
  const router = useRouter();
  const panelId = useId();
  const handle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<PickerMode>('background');

  function hidePicker() {
    setOpen(false);
    handle.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!open) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return;
      hidePicker();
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
    <PageHeader slim compact eyebrow={t('eyebrow')} title={t('title')} actions={
      <button ref={handle} type="button" data-home-picker="handle" className={`primary ${styles.handle}`}
        aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
        <Chevron right={open} />
        {t('customize')}
      </button>
    } />
    <main className={styles.workspace}>
      <div className={styles.frame}>
        {preview && <HomeCosmeticPreview inline key={pair} preview={preview} />}
        <div data-home-picker="drawer" className={styles.drawer} id={panelId} inert={!open}>
          <div className={styles.toolbar}>
            <SegmentedControl<PickerMode> className={styles.modes} label={t('picker')} value={mode}
              options={(['background', 'theme'] as const).map(value => ({ value, label: t(value) }))}
              onChange={setMode} />
            <button type="button" className="ghost btn-icon" aria-label={t('hide')} title={t('hide')} onClick={hidePicker}>
              <Chevron right />
            </button>
          </div>
          {mode === 'background'
            ? <HomePicker key="background" label={t('background')} items={backgrounds} selected={background}
              onSelect={id => select({ background: id })} />
            : <HomePicker key="theme" label={t('theme')} items={[{ id: 'none', name: t('none') }, ...themes]} selected={theme}
              onSelect={id => select({ theme: id })} />}
        </div>
      </div>
    </main>
  </>;
}
