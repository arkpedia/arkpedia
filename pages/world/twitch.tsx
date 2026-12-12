import { withSiteTables } from '@/lib/content/server';
import { GetStaticProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import { useLiveTwitchStreams } from '@/lib/community/useLiveTwitchStreams';
import { TwitchCard } from '@/components/community/StreamCards';
import WorldFeedLinks from '@/components/world/WorldFeedLinks';
import PageHeader from '@/components/ui/PageHeader';
import { WORLD_TEXT } from '@/components/world/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';

type Props = Record<string, never>;

export default function TwitchLivePage() {
  const { streams: twitchStreams, available: hasTwitchCreds, loading } = useLiveTwitchStreams();
  const t = useSiteText(WORLD_TEXT);
  return (
    <>
      <PageMeta title={t('twitchPage.title')} description={t('twitchPage.description')} path="/community/twitch" />

      <PageHeader actions={<WorldFeedLinks />} trail={[{ href: '/world', label: t('page.heading') }]} title={t('twitchPage.heading')}
        sub={loading ? t('twitchPage.checking') : hasTwitchCreds ? t('twitchPage.live', { count: twitchStreams.length }) : t('twitchPage.fallback')} />

      <main className="world-feed">
        {twitchStreams.length === 0 ? (
          <div className="waiting-box world-feed-empty">
            <div>
              <h2>{t(loading ? 'twitch.checking' : hasTwitchCreds ? 'twitchPage.none' : 'live.unavailable')}</h2>
              {!hasTwitchCreds && <p className="hint">{t('live.unavailableNote')}</p>}
            </div>
            <a href="https://www.twitch.tv/directory/category/arknights" className="ghost" target="_blank" rel="noopener noreferrer">{t('twitchPage.browse')}</a>
          </div>
        ) : (
          <div className="video-grid">
            {twitchStreams.map((s) => (
              <TwitchCard key={s.userLogin} s={s} />
            ))}
          </div>
        )}
      </main>
    </>
  );
}

export const getStaticProps: GetStaticProps<Props> = async () => {
  return {
    props: await withSiteTables({}),
    revalidate: 1500,
  };
};
