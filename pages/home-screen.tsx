import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import HomeCosmeticPreview from '@/components/home/HomeCosmeticPreview';
import HomePicker from '@/components/home/HomePicker';
import { HOME_SCREEN_TEXT } from '@/components/home/homeScreenStrings';
import styles from '@/components/home/HomeScreen.module.css';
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

function CopyLink({ background, theme }: { background: string; theme: string }) {
  const t = useSiteText(HOME_SCREEN_TEXT);
  const [status, setStatus] = useState<'copied' | 'failed'>();
  useEffect(() => {
    if (!status) return;
    const timeout = window.setTimeout(() => setStatus(undefined), 3500);
    return () => window.clearTimeout(timeout);
  }, [status]);

  async function copy() {
    const url = new URL('/home-screen', window.location.origin);
    url.search = new URLSearchParams({ background, theme }).toString();
    try {
      await navigator.clipboard.writeText(url.href);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }

  return <div className={styles.share}>
    <button className="ghost" type="button" onClick={copy} aria-label={t('copy')}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M10 13a5 5 0 0 0 7.5.5l4-4a5 5 0 0 0-7-7L12 5M14 11a5 5 0 0 0-7.5-.5l-4 4a5 5 0 0 0 7 7L12 19" />
      </svg>
      <span aria-live="polite">{t(status === 'copied' ? 'copied' : 'copy')}</span>
    </button>
    {status === 'failed' && <span role="alert" className={styles.error}>{t('failed')}</span>}
  </div>;
}

export default function HomeScreenPage() {
  const t = useSiteText(HOME_SCREEN_TEXT);
  const router = useRouter();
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
    <PageHeader slim compact eyebrow={t('eyebrow')} title={t('title')}
      actions={<CopyLink key={pair} background={background} theme={theme} />} />
    <main className={styles.workspace}>
      {preview && <HomeCosmeticPreview inline key={pair} preview={preview} />}
      <div className={styles.pickers}>
        <HomePicker label={t('background')} items={backgrounds} selected={background}
          onSelect={id => select({ background: id })} />
        <HomePicker label={t('theme')} items={[{ id: 'none', name: t('none') }, ...themes]} selected={theme}
          onSelect={id => select({ theme: id })} />
      </div>
    </main>
  </>;
}
