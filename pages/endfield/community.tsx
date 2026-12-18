import { useEffect, useState } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import ScrollRow from '@/components/ui/ScrollRow';
import SearchInput from '@/components/ui/SearchInput';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { TwitchCard, VideoCard } from '@/components/community/StreamCards';
import { WORLD_TEXT } from '@/components/world/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import StyledSelect from '@/components/ui/StyledSelect';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { siteTablesStaticProps } from '@/lib/content/server';
import { useLiveTwitchStreams } from '@/lib/community/useLiveTwitchStreams';
import { ENDFIELD_TWITCH_URL } from '@/lib/community/twitchConfig';
import type { YouTubeVideo } from '@/lib/music/youtube';
import styles from '@/components/community/EndfieldCommunity.module.css';

const defaults = { q: '', creator: '' };

interface Videos { videos: YouTubeVideo[]; available: boolean }

function useEndfieldVideos() {
  const [feed, setFeed] = useState<Videos | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let active = true;
    async function load() {
      try {
        const response = await fetch('/api/endfield/community-videos', { signal: controller.signal });
        if (!response.ok) throw new Error();
        const data: Videos = await response.json();
        if (!Array.isArray(data.videos)) throw new Error();
        if (active) setFeed(data);
      } catch {
        if (active) setFeed({ videos: [], available: false });
      } finally {
        clearTimeout(timeout);
      }
    }
    void load();
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, []);
  return feed;
}

export default function EndfieldCommunity() {
  const t = useSiteText(WORLD_TEXT);
  const { streams, loading, available } = useLiveTwitchStreams('endfield');
  const feed = useEndfieldVideos();
  const [filters, update] = useQueryRecord(defaults);
  const hold = useSwitchHold('endfield-community');
  const change = (patch: Partial<typeof defaults>) => { hold.capture(); update(patch); };
  const creators = [...new Set(feed?.videos.map(video => video.channelLabel))].sort((a, b) => a.localeCompare(b));
  const creator = creators.includes(filters.creator) ? filters.creator : '';
  const needle = filters.q.trim().toLowerCase();
  const videos = feed?.videos.filter(video => (!creator || video.channelLabel === creator)
    && (!needle || video.title.toLowerCase().includes(needle) || video.channelLabel.toLowerCase().includes(needle)));
  const searchable = !!feed?.videos.length;
  return <>
    <PageMeta title={t('endfield.title')} path="/endfield/community" description={t('endfield.description')} />
    <PageHeader slim title={t('endfield.title')} eyebrow={t('endfield.eyebrow')} />
    <main id="main">
      <section aria-labelledby="live-heading" className={styles.live}>
        <div className={styles.heading}>
          <h2 id="live-heading" className="section-title">{t('twitchPage.heading')}</h2>
          <a href={ENDFIELD_TWITCH_URL} className="ghost btn-sm" target="_blank" rel="noopener noreferrer">
            {t('endfield.twitch')} <ExternalLinkIcon />
          </a>
        </div>
        {available && streams.length ? <div className={styles.rail}>
          <ScrollRow className={styles.streams} label={t('twitch.all')} controls persistentScrollbar>
            {streams.map(stream => <TwitchCard key={stream.userLogin} s={stream} />)}
          </ScrollRow>
        </div> : <p className="hint" role="status">{t(loading ? 'twitch.checking' : available ? 'twitch.none' : 'live.unavailableNote')}</p>}
      </section>
      <section aria-labelledby="videos-heading">
        <div className={styles.heading}>
          <h2 id="videos-heading" className="section-title">{t('endfield.videos')}</h2>
          {searchable ? <>
            <StyledSelect label={t('endfield.creator')} value={creator} onChange={creator => change({ creator })}
              className={styles.creator} align="end" options={[{ value: '', label: t('endfield.all') },
                ...creators.map(label => ({ value: label, label }))]} />
            <SearchInput label={t('youtube.search')} placeholder={t('youtube.searchPlaceholder')}
              value={filters.q} onChange={q => change({ q })} className={styles.search} />
          </> :
            <a className="ghost btn-sm" target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/results?search_query=Arknights+Endfield">
              {t('endfield.browse')} <ExternalLinkIcon />
            </a>}
        </div>
        <div ref={hold.ref} style={hold.style}>
          {videos?.length ? <div className={`video-grid ${styles.videos}`}>
            {videos.map(video => <VideoCard key={video.videoId} v={video} />)}
          </div> : <p className="hint" role="status">
            {t(!feed ? 'endfield.loading' : searchable ? 'endfield.noResults' : feed.available ? 'endfield.empty' : 'endfield.unavailable')}
          </p>}
        </div>
      </section>
    </main>
  </>;
}

export const getStaticProps = siteTablesStaticProps;
