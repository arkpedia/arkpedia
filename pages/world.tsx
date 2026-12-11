import { useEffect, useState } from 'react';
import { useReleaseTable } from '@/lib/content/context';
import type { YouTubeChannelConfig } from '@/lib/music/youtubeConfig';
import PageMeta from '@/components/layout/PageMeta';
import { REGIONAL_MATERIAL } from '@/lib/i18n/regionalMaterial';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import SearchInput from '@/components/ui/SearchInput';
import StickyControls from '@/components/ui/StickyControls';
import { useQueryState } from '@/lib/hooks/useQueryState';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import StyledSelect from '@/components/ui/StyledSelect';
import { ContentImg } from '@/components/content/ContentImage';
import { currentWebEvents, mergeWebEvents, webEventServer, WORLD_CATEGORIES, type WorldCategory, type WorldDirectory, type WorldWebEvent } from '@/lib/community/worldDirectory';
import { SERVER_IDS } from '@/lib/account-import/yostar';
import { useReaderClock } from '@/lib/time/readerClock';
import { GetStaticProps, type GetStaticPropsContext } from 'next';
import { withContentPage } from '@/lib/content/server';
import Link from 'next/link';
import { placedCommunityVideos } from '@/lib/dashboard/readerVideoPlacements';
import { enrichWithLiveStatus, YouTubeVideo } from '@/lib/music/youtube';
import { getLatestVideos } from '@/lib/music/youtubeFeedsServer';
import { resolvedYouTubeChannels, VIDEOS_PER_CHANNEL } from '@/lib/music/youtubeConfig';
import { filterDiscoveryVideos } from '@/lib/music/youtubeDiscovery';
import { loadVideoDiscoveryContext } from '@/lib/music/youtubeContextServer';
import { readLocalVideoArchive } from '@/lib/music/youtubeArchiveServer';
import { readLocalVideoTopics, loadVideoTopics } from '@/lib/music/youtubeTopicsServer';
import { applyVideoTopicAssignments, type VideoTopicAssignments } from '@/lib/music/youtubeTopicAssignments';
import type { VideoDiscoveryContext } from '@/lib/music/youtubeRelevance';
import { useLiveTwitchStreams } from '@/lib/community/useLiveTwitchStreams';
import { EVENTS } from '@/lib/schedule/eventsConfig';
import { withPublishedOfflineEvents } from '@/lib/offline-events/server';
import { CommunityEvent } from '@/lib/schedule/eventTypes';
import WorldMapEvents from '@/components/schedule/WorldMapEvents';
import EventListPanel from '@/components/schedule/EventListPanel';
import PageHeader from '@/components/ui/PageHeader';
import { TwitchCard } from '@/components/community/StreamCards';
import YouTubeVideoGallery from '@/components/community/YouTubeVideoGallery';
import { WORLD_TEXT } from '@/components/world/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from '@/components/ui/strings';
import { useCountryLabel } from '@/lib/i18n/useCountryLabel';
import { useRecordEditorialText } from '@/lib/i18n/useRecordEditorialText';
import { webEditorialId } from '@/lib/i18n/recordEditorialText';

/** The campaigns record, read on the server only. JSON types `kind` as a plain string;
    test-community-web-events.ts holds every record's kind to the type's values. */
const publishedWebEvents = async () => (await import('@/data/community-web-events.json')).default as WorldWebEvent[];


interface Props {
  directory?: WorldDirectory;
  creators?: YouTubeChannelConfig[];
  videos: YouTubeVideo[];
  videoArchive?: YouTubeVideo[];
  videoTopics?: VideoTopicAssignments;
  videoContext?: VideoDiscoveryContext;
  events: CommunityEvent[];
  /** The request's moment (lib/content/pageClock.ts): the event panels render from it until they mount. */
  now: number;
  hasYouTubeApiKey: boolean;
}

export default function CommunityHub({
  directory = { creators: [], webEvents: [], discord: [] },
  creators: resolvedCreators,
  videos,
  videoContext,
  events,
  now,
}: Props) {
  const { streams: twitchStreams, loading: twitchLoading, available: twitchAvailable } = useLiveTwitchStreams();
  const t = useSiteText(WORLD_TEXT);
  const common = useSiteText(COMMON_TEXT);
  const countryLabel = useCountryLabel();
  const eventTitle = useRecordEditorialText('record-community-events');
  const sections = WORLD_CATEGORIES.map(({ value }) => ({ value, label: t(`section.${value}`) }));
  const { channels: fallbackChannels } = useReleaseTable<{ channels: YouTubeChannelConfig[] }>('youtube-creators');
  const YOUTUBE_CHANNELS = resolvedCreators ?? fallbackChannels;
  const [categoryQuery, setCategory] = useQueryState('section', 'offline');
  const category: WorldCategory = WORLD_CATEGORIES.find(option => option.value === categoryQuery)?.value ?? 'offline';
  const [query, setQuery] = useQueryState('q');
  const hold = useSwitchHold('community-hub');
  const readerNow = useReaderClock(now, { tickMs: 60_000, onFocus: true });
  const webEvents = currentWebEvents(directory.webEvents, readerNow);
  const [country, setCountry] = useState('');
  useEffect(() => { try { setCountry(localStorage.getItem('arkpedia.world.country') ?? ''); } catch { /* private mode */ } }, []);
  const countries = [...new Set(events.map(event => event.country))].sort();
  const localEvents = country ? events.filter(event => event.country === country) : events;
  const needle = query.trim().toLocaleLowerCase();
  const creators = directory.creators.filter(creator => creator.category === category && (!needle || `${creator.name} ${creator.works.map(work => work.character).join(' ')}`.toLocaleLowerCase().includes(needle)));
  return <>
    <PageMeta title={t('page.title')} description={t('page.description')} path="/community" />
    <PageHeader title={t('page.heading')} sub={t('page.sub')} />
    <main>
      <StickyControls><Tabs label={t('page.sections')} id="world-sections" value={category} options={sections} onChange={value => { hold.capture(); setCategory(value); setQuery(''); }} /></StickyControls>
      <div {...tabPanelProps('world-sections', category)} ref={hold.ref} style={hold.style}>
      {category === 'offline' ? <section className="op-section community-events" aria-label={t('section.offline')}>
        <div className="live-section-heading-row"><h2>{t('section.offline')}</h2><StyledSelect label={t('offline.country')} value={country} options={[{ value: '', label: t('offline.allCountries') }, ...countries.map(value => ({ value, label: countryLabel(value) }))]} onChange={value => { setCountry(value); try { localStorage.setItem('arkpedia.world.country', value); } catch { /* private mode */ } }} /></div>
        <div className="community-map-row"><div className="community-event-panel"><EventListPanel events={localEvents} now={now} /></div><div className="community-map-main"><WorldMapEvents events={localEvents} now={now} /></div></div>
      </section> : category === 'web' ? <section className="op-section"><h2>{t('section.web')}</h2>{/* One column per server (Global, JP, KR), each its own stack, so a server's art-less
          campaigns sit under its other events rather than wherever the grid's flow put them. */}<div className="world-web-columns">{SERVER_IDS.map(server => ({ server, events: webEvents.filter(event => (webEventServer(event) ?? 'en') === server) })).filter(column => column.events.length).map(column => <div key={column.server} className="world-web-column" data-server={REGIONAL_MATERIAL ? column.server : undefined}><div className="world-directory world-web-events">{column.events.map(event => {
            const title = eventTitle(webEditorialId(event.url), 'title', event.name);
            const server = webEventServer(event);
            const region = server ? t('web.region', { name: common(`server.${server}`), code: server.toUpperCase() }) : event.region;
            return <a key={event.url} className="panel world-web-event lift" data-server={REGIONAL_MATERIAL ? server ?? undefined : undefined} href={event.url} target="_blank" rel="noopener noreferrer">{event.image && <ContentImg className="world-web-event-art" src={event.image} alt={t('web.art', { name: title.text })} width={1200} height={630} />}<span className="world-web-event-meta"><span className="world-web-event-region">{region}</span>{event.kind === 'social' && <span className="label-tag">{t('web.social')}</span>}</span><span className="world-web-event-title"><span lang={title.text !== event.name ? title.lang : undefined}>{title.text}</span><span className="world-ext-arrow" aria-hidden="true">↗</span></span><span className="world-web-event-dates">{event.start} – {event.end}</span>{event.closingTime && <span className="world-web-event-close">{t('web.closes', { time: event.closingTime })}</span>}</a>;
          })}</div></div>)}</div>{/* Every server's web events for every server until the site has JP/KR languages (lib/i18n/regionalMaterial.ts). */}{REGIONAL_MATERIAL ? SERVER_IDS.filter(server => !webEvents.some(event => [server, null].includes(webEventServer(event)))).map(server => <div key={server} className="panel world-empty-state world-web-events-none" data-server={server}><p className="hint">{t('web.none')}</p></div>) : !webEvents.length && <div className="panel world-empty-state world-web-events-none"><p className="hint">{t('web.none')}</p></div>}</section>
      : category === 'discord' ? <section className="op-section"><h2>{t('section.discord')}</h2><div className="world-directory">{directory.discord.map(server => <a className="panel world-dir-card lift" key={server.url} href={server.url} target="_blank" rel="noopener noreferrer"><span className="world-dir-body"><span className="world-dir-title">{server.name}</span><span className="world-dir-meta">{t('discord.meta')}</span></span><span className="world-ext-arrow" aria-hidden="true">↗</span></a>)}</div></section>
      : category === 'youtube' ? <section className="op-section"><div className="live-section-heading-row"><h2>{t('section.youtube')}</h2><Link className="ghost btn-sm" href="/world/videos">{t('youtube.all')}</Link></div>
        <YouTubeVideoGallery
          videos={videos}
          query={query}
          context={videoContext}
          now={readerNow}
          toolbarStart={<SearchInput label={t('youtube.search')} placeholder={t('youtube.searchPlaceholder')} value={query} onChange={setQuery} />}
          afterToolbar={<details className="pulls-disclosure world-creators-disclosure"><summary>{t('youtube.creators')} ({YOUTUBE_CHANNELS.length})</summary><div className="world-directory world-directory-compact">{YOUTUBE_CHANNELS.filter(channel => !needle || channel.label.toLocaleLowerCase().includes(needle)).map(channel => <a className="panel world-dir-card world-dir-card-compact" key={channel.id} href={`https://www.youtube.com/channel/${channel.id}`} target="_blank" rel="noopener noreferrer"><span className="world-dir-title">{channel.label}</span><span className="world-ext-arrow" aria-hidden="true">↗</span></a>)}</div></details>}
        />
      </section> : category === 'twitch' ? <section className="op-section"><div className="live-section-heading-row"><h2>{t('section.twitch')}</h2><Link className="ghost btn-sm" href="/world/twitch">{t('twitch.all')}</Link></div>{twitchStreams.length > 0 ? <div className="world-gallery">{twitchStreams.map(stream => <TwitchCard key={stream.userLogin} s={stream} />)}</div> : <div className="panel world-empty-state"><p className="hint" role="status">{t(twitchLoading ? 'twitch.checking' : twitchAvailable ? 'twitch.none' : 'live.unavailableNote')}</p></div>}</section>
      : <section className="op-section"><h2>{t(`section.${category}`)}</h2><div className="world-search-bar"><SearchInput label={t('creators.search')} placeholder={t('creators.searchPlaceholder')} value={query} onChange={setQuery} /></div>
        {creators.length > 0 ? <div className="world-gallery">{creators.map(creator => <article key={creator.url} className="panel world-creator-card"><div className="world-creator-head"><h3><a className="world-creator-link" href={creator.url} target="_blank" rel="noopener noreferrer"><span>{creator.name}</span><span className="world-ext-arrow" aria-hidden="true">↗</span></a></h3></div><div className="world-creator-works">{creator.works.filter(work => !needle || `${creator.name} ${work.character}`.toLocaleLowerCase().includes(needle)).map(work => <a key={work.source} className="world-creator-work lift" href={work.source} target="_blank" rel="noopener noreferrer"><ContentImg src={work.image} alt={work.title} width={480} height={480} /><span className="world-creator-work-caption">{work.character} · {work.title}</span></a>)}</div></article>)}</div> : <div className="panel world-empty-state"><p className="hint">{t(needle ? 'creators.noneMatching' : 'creators.none')}</p></div>}
      </section>}
      </div>
    </main>
  </>;

}

/* A page of the content release like /results: the site nav's art and the event list resolve
   against the release's asset pin, not the one this deploy's revisions.json carried. The
   feeds are live, not game data, so they are fetched on every revalidation (finalize) and
   never exported into the release; the builder holds only what the release should carry. */
async function withLiveFeeds(props: Props, context: GetStaticPropsContext): Promise<Props> {
  // New campaigns travel in the content release without a code deploy. This deployment's
  // record keeps the campaigns it knows visible while an older directory is still live.
  const existing = props.directory ?? (await import('@/data/world-directory.json')).default as WorldDirectory;
  const directory = { ...existing, webEvents: mergeWebEvents(await publishedWebEvents(), existing.webEvents) };
  const channels = await resolvedYouTubeChannels();
  const rawVideos = await getLatestVideos(channels, VIDEOS_PER_CHANNEL, context);
  const youtubeApiKey = process.env.YOUTUBE_API_KEY;
  const enriched = await enrichWithLiveStatus(rawVideos, youtubeApiKey);

  // Livestreams (live or not) are dropped from display entirely, and
  // every remaining video must mention Arknights and not mention any
  // banned other-game keyword -- some configured channels post mixed
  // content, and this panel is specifically an Arknights feed.
  const { videoArchive, videoTopics, ...rest } = props;
  const archive = process.env.ARKPEDIA_YOUTUBE_FEED_FIXTURE ? [] : videoArchive ?? readLocalVideoArchive();
  const filtered = filterDiscoveryVideos([...enriched, ...archive].filter((v) => !v.isLivestream));
  const videos = await placedCommunityVideos(applyVideoTopicAssignments(filtered, videoTopics ?? await loadVideoTopics()));
  const videoContext = await loadVideoDiscoveryContext(props.now);

  return {
    ...rest,
    events: await withPublishedOfflineEvents(props.events),
    directory,
    creators: channels,
    videos,
    videoContext,
    hasYouTubeApiKey: Boolean(youtubeApiKey),
  };
}

/* bundledWhenUnpublished: a release compiled before /community became a content route
   (7f8a8a8d, live when this went in) has no such page, and without it every regeneration
   on Vercel threw "Published content is missing /community", so the feeds and LIVE badges
   stayed as the deploy built them until the next release. The builder reads only the
   compiled-in EVENTS, so it can run at runtime, and finalize fetches the feeds either way. */
export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>('/community', async () => ({
  props: { directory: { ...(await import('@/data/world-directory.json')).default as WorldDirectory, webEvents: await publishedWebEvents() }, events: EVENTS, videos: [], videoArchive: readLocalVideoArchive(), videoTopics: readLocalVideoTopics(), hasYouTubeApiKey: false },
}), { finalize: withLiveFeeds, revalidate: 1500, bundledWhenUnpublished: true, tables: { 'youtube-creators': async () => (await import('@/data/youtube-creators.json')).default } });
