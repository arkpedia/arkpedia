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
import { usePageVisibility } from '@/lib/page-visibility/usePageVisibility';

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
  const listed = usePageVisibility().includes('home-screen');
  const router = useRouter();
  const panelId = useId();
  const handle = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  const bgmEnabled = useRef(false);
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
    function outside(event: MouseEvent) {
      if (!(event.target instanceof Node) || drawer.current?.contains(event.target) || handle.current?.contains(event.target)) return;
      setOpen(false);
    }
    document.addEventListener('click', outside, true);
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('click', outside, true);
      document.removeEventListener('keydown', dismiss);
    };
  }, [open]);

  // Check a radio immediately, even while the shallow URL update is in flight.
  const [pending, setPending] = useState<{ background: string; theme: string }>();
  const background = pending?.background ?? backgrounds.find(item => item.id === router.query.background)?.id ?? catalogue.defaultBackgroundId;
  const theme = pending?.theme ?? (router.query.theme === 'none' ? 'none' :
    themes.find(item => item.id === router.query.theme)?.id ?? catalogue.defaultThemeId);
  const preview = getHomePreview(background, theme === 'none' ? undefined : theme);

  function select(next: { background: string } | { theme: string }) {
    const selection = { background, theme, ...next };
    setPending(selection);
    void router.replace({ pathname: router.pathname, query: { ...router.query, ...selection } },
      undefined, { shallow: true, scroll: false }).finally(() => {
      setPending(current => current === selection ? undefined : current);
    });
  }

  return <>
    <PageMeta title={t('title')} description={t('description')} path="/home-screen" noindex={!listed} />
    <PageHeader slim compact eyebrow={t('eyebrow')} title={t('title')} />
    <main>
      <div className={styles.frame}>
        {preview && <HomeCosmeticPreview inline key={background} bgmEnabled={bgmEnabled} preview={preview} />}
        <button ref={handle} type="button" data-home-picker="handle" className={`primary btn-icon ${styles.handle}`}
          aria-label={t(open ? 'hide' : 'customize')} title={t(open ? 'hide' : 'customize')}
          aria-expanded={open} aria-controls={panelId} onClick={() => open ? hidePicker() : setOpen(true)}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round">
            <path d="M3 7h4m5 0h9M3 17h9m5 0h4" />
            <circle cx="9.5" cy="7" r="2.5" />
            <circle cx="14.5" cy="17" r="2.5" />
          </svg>
          <Chevron right={open} />
        </button>
        <div ref={drawer} data-home-picker="drawer" className={styles.drawer} id={panelId} inert={!open}>
          <SegmentedControl<PickerMode> className={styles.modes} label={t('picker')} value={mode}
            options={(['background', 'theme'] as const).map(value => ({ value, label: t(value) }))}
            onChange={setMode} />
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
