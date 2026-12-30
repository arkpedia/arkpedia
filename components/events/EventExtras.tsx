import { useEffect, useState, type JSX } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import type { EventExtras } from '@/lib/events/tableRewards';
import type { DormOperatorChibi } from '@/lib/events/dormTypes';
import Image, { ContentImg } from '@/components/content/ContentImage';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import { PackButton } from './RewardTriggers';
import HomeCosmeticPreview from '@/components/home/HomeCosmeticPreview';
import { RewardTile } from './RewardTile';
import { globalNewsSite } from '@/lib/events/serverPresentation';
import { packDay } from '@/lib/events/packDay';
import { announcedPackName, regionalPackOffer, regionalRewardNotice } from '@/lib/events/announcedPacks';
import { useSiteServer } from '@/lib/time/siteServer';
import { packCosmeticPreview, type CosmeticEventExtras, type CosmeticPack, type CosmeticPreview } from '@/lib/events/cosmeticPreviews';
import { withNodes } from '@/lib/i18n/messageNodes';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { EventGallery } from './EventModeOverview';
import { EVENT_TEXT } from './strings';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import DormPreviewBox, { DormBackdrop } from './DormPreviewBox';
import { useRewardLabel } from './useRewardLabel';
export { packDay } from '@/lib/events/packDay';
const PackArtViewer = dynamic(() => import('@/components/skins/SkinZoomOverlay'), { ssr: false });
const EventDormPreview = dynamic(() => import('./EventDormPreview'), { ssr: false, loading: () => <DormPreviewBox /> });

/*
 * The parts of an event's Rewards that are not a list to total: the packs sold for real money,
 * the furniture sets its rewards belong to, and the gifts its announcement words in prose.
 * Each names its source (the official post, or the game's furniture data).
 */

/** Sale dates follow the offer’s own region; the underlying interval stays exclusive. */

export function EventPacks({ groups, preview, onPreviewOpenChange }: {
  groups: CosmeticEventExtras['packs'];
  preview?: CosmeticPreview;
  onPreviewOpenChange?: (open: boolean) => void;
}) {
  const [opened, setOpened] = useState<{ image: string; name: string } | null>(null);
  const text = useSiteText(EVENT_TEXT);
  const locale = useSiteLocale();
  const server = useSiteServer();
  const { reward, lang } = useOfficialRecordNames();
  const label = (source: string, key: string) => reward(key) ?? announcedPackName(source, key, lang) ?? key;
  const copy = (pack: CosmeticPack, source: string) => <>
    {pack.imagePath && pack.artworkLayout !== 'promo' && <Image className="event-pack-card-image" src={pack.imagePath} alt="" width={112} height={84} />}
    <span className="event-pack-card-copy">
      <span className="event-pack-card-name">{label(source, pack.name)}</span>
      {pack.start && <span className="event-pack-window">{packDay(pack.start, locale, { region: pack.region })}{pack.end ? ` – ${packDay(pack.end, locale, { exclusiveEnd: true, region: pack.region })}` : ''}</span>}
      <span className="event-pack-preview">{pack.contents.slice(0, 2).map(item => `${label(source, item.name)} ×${item.count.toLocaleString('en-US')}`).join(' · ')}</span>
      <span className="event-pack-more">{(pack.cosmeticPreview ?? packCosmeticPreview(pack.name, source, pack.contents)) ? text('packs.viewPreview') : text('packs.view')}</span>
    </span>
  </>;
  return <>
    <div className="event-extras">
      {preview && <div className={preview.pack ? undefined : 'event-standalone-background-preview'}>
        <HomeCosmeticPreview preview={preview} onOpenChange={onPreviewOpenChange}
          artwork={preview.pack ? undefined : <ContentImg className="event-pack-detail-image event-pack-detail-promo"
            src={preview.scene.image} alt={preview.scene.title} width={1820} height={1024} />} />
        {!preview.pack && <p className="hint">{preview.scene.title}</p>}
      </div>}
      {groups.map(original => {
        const group = regionalPackOffer(original, server);
        const offers: { image: string | null; packs: typeof group.packs }[] = [];
        for (const pack of group.packs) {
          const image = pack.artworkLayout === 'promo' ? pack.imagePath ?? null : null;
          const previous = offers.at(-1);
          if (previous && previous.image === image) previous.packs.push(pack);
          else offers.push({ image, packs: [pack] });
        }
        return <div key={group.title + group.source} className="event-extras-group">
          {group.region === 'CN' && <p className="hint"><strong>{text('packs.cn')}</strong>{text('packs.cnNote')}</p>}
          <div className="event-pack-offers">
            {offers.map((offer, index) => {
              const single = !!offer.image && offer.packs.length === 1;
              const name = offer.packs.map(pack => label(group.source, pack.name)).join(', ');
              const cosmetics = offer.packs.flatMap(pack => {
                const cosmetic = pack.cosmeticPreview ?? packCosmeticPreview(pack.name, original.source, pack.contents);
                return cosmetic ? [cosmetic] : [];
              });
              const art = offer.image && <ContentImg className="event-pack-promo-image" src={offer.image}
                alt={text('packs.promoAlt', { pack: name })} width={1560} height={500} />;
              return <div key={index} className={single ? 'panel event-pack-offer' : 'event-pack-offer-wide'}>
                {art && (cosmetics.length === 1
                  ? <HomeCosmeticPreview preview={cosmetics[0]} artwork={art} card onOpenChange={onPreviewOpenChange} />
                  : <button type="button" className="btn-bare event-pack-promo-view" aria-haspopup="dialog"
                    aria-label={text('packs.enlarge', { pack: name })} onClick={() => setOpened({ image: offer.image!, name })}>
                    {art}
                    <span className="event-pack-art-action" aria-hidden="true">{text('packs.enlargeAction')}</span>
                  </button>)}
                <div className="event-pack-cards">
                  {offer.packs.map(pack => <PackButton key={pack.name} pack={pack} source={original.source} framed={!single}>{copy(pack, original.source)}</PackButton>)}
                </div>
              </div>;
            })}
          </div>
          <p className="hint">{withNodes(params => text(group.region === 'CN' ? 'packs.infoCn' : 'packs.info', params), { source: <a href={group.source} target="_blank" rel="noopener noreferrer">{text('packs.source')}</a> })}</p>
        </div>;
      })}
    </div>
    {opened && createPortal(<PackArtViewer image={opened.image} name={opened.name} dynamic={null} onClose={() => setOpened(null)} />, document.body)}
  </>;
}

export function EventFurniture({ sets, chibis = [], animationsEnabled }: {
  sets: EventExtras['furniture'];
  chibis?: DormOperatorChibi[];
  animationsEnabled: boolean;
}) {
  const [hydrated, setHydrated] = useState(false);
  const text = useSiteText(EVENT_TEXT);
  const rewardLabel = useRewardLabel();
  useEffect(() => { setHydrated(true); }, []);
  return (
    <div className="event-extras">
      {sets.map((set, index) => {
        const totalAmbience = set.pieces.reduce((sum, piece) => sum + (piece.comfort ?? 0), 0);
        return (
          <article key={set.title} className="panel event-furniture-set">
            <h3>{set.title}</h3>
            {(set.imagePath || set.themeId || (index === 0 && chibis.length > 0)) && (
              !animationsEnabled ? (
                <DormBackdrop standalone themeId={set.themeId} imagePath={set.imagePath} title={set.title} />
              ) : hydrated ? (
                <EventDormPreview
                  title={set.title}
                  themeId={set.themeId}
                  imagePath={set.imagePath}
                  pieces={set.pieces}
                  chibis={index === 0 ? chibis : []}
                />
              ) : (
                <DormPreviewBox>
                  <DormBackdrop themeId={set.themeId} imagePath={set.imagePath} title={set.title} />
                </DormPreviewBox>
              )
            )}
            {set.description && <p className="event-furniture-description hint">{set.description}</p>}
            <details className="event-furniture-details">
              <summary className="event-furniture-details-summary">
                <span className="event-furniture-details-title">{text('furniture.pieces', { count: set.pieces.length })}</span>
                <span className="event-furniture-details-meta">
                  {totalAmbience > 0 && <span>{text('furniture.ambience', { count: totalAmbience.toLocaleString('en-US') })}</span>}
                  <svg className="event-furniture-details-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </span>
              </summary>
              <ul className="event-furniture-pieces">
                {set.pieces.map((piece) => (
                  <li key={piece.id} className="event-furniture-piece-row">
                    {piece.iconPath && (
                      <Image className="event-furniture-piece-icon" src={piece.iconPath} alt="" width={36} height={36} />
                    )}
                    <div className="event-furniture-piece-copy">
                      <span className="event-furniture-piece-name">{piece.name}</span>
                      <span className="event-furniture-piece-meta">{[piece.obtain && rewardLabel(piece.obtain), piece.comfort != null ? text('furniture.ambience', { count: piece.comfort }) : null].filter(Boolean).join(' · ')}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          </article>
        );
      })}
    </div>
  );
}

export function EventNotices({ notices }: { notices: EventExtras['notices'] }) {
  const server = useSiteServer();
  const text = useSiteText(EVENT_TEXT);
  return (
    <div className="event-extras">
      {notices.map(notice => regionalRewardNotice(notice, server)).map((notice) => (
        <article key={notice.title + notice.source} className="panel event-notice">
          <h3>{notice.title}</h3>
          {notice.lines.map((line, i) => <p key={i}>{line}</p>)}
          <p className="hint"><a href={notice.source} target="_blank" rel="noopener noreferrer">{text('notice.official')}</a></p>
        </article>
      ))}
    </div>
  );
}

/* An announcement line, as the post words it: "UPDATE TIME: …" keeps its key as a label, a
   "- …" or "◆ …" line is a list item, a bare "Note:" introduces the list under it. */
const NEWS_KEY = /^([A-Z][A-Z ]{1,30}):\s*(.*)$/;
const NEWS_ITEM = /^(?:[-◆•・]\s*)(.+)$/;
const sentence = (key: string) => key.charAt(0) + key.slice(1).toLowerCase();

function NewsLines({ lines }: { lines: string[] }) {
  const blocks: ({ kind: 'p'; text: string; key?: string } | { kind: 'ul'; items: string[] })[] = [];
  for (const line of lines) {
    const item = line.match(NEWS_ITEM);
    if (item) {
      const last = blocks[blocks.length - 1];
      if (last?.kind === 'ul') last.items.push(item[1]);
      else blocks.push({ kind: 'ul', items: [item[1]] });
      continue;
    }
    const key = line.match(NEWS_KEY);
    blocks.push(key ? { kind: 'p', key: sentence(key[1]), text: key[2] } : { kind: 'p', text: line });
  }
  return <>{blocks.map((block, i) => block.kind === 'ul'
    ? <ul key={i}>{block.items.map((text, j) => <li key={j}>{text}</li>)}</ul>
    : <p key={i}>{block.key && <span className="event-news-key">{block.key}</span>}{block.key && block.text ? ' ' : ''}{block.text}</p>)}</>;
}

/** The day an ISO time falls on, as the page writes dates (2026/10/09), the same on server and client. */
const newsDay = (iso: string | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).replace(/-/g, '/') : null);

/** A section's lines with the post's pictures where the post has them: each above the line `at`. */
function NewsBody({ section }: { section: EventExtras['news'][number] }) {
  const art = [...(section.art ?? [])].filter((picture) => picture.at >= 0).sort((a, b) => a.at - b.at);
  if (art.length && globalNewsSite(section.source) === 'X') {
    const panels = art.map(({ url }, index) => ({ image: url, title: `${section.title} · ${index + 1} / ${art.length}` }));
    return <><NewsLines lines={section.lines} /><EventGallery panels={panels} grouped /></>;
  }
  const parts: JSX.Element[] = [];
  let from = 0;
  for (const [i, picture] of art.entries()) {
    const at = Math.max(from, Math.min(picture.at, section.lines.length));
    if (at > from) parts.push(<NewsLines key={`l${i}`} lines={section.lines.slice(from, at)} />);
    parts.push(<ContentImg key={`a${i}`} className="event-news-art" src={picture.url} alt="" />);
    from = at;
  }
  if (from < section.lines.length) parts.push(<NewsLines key="rest" lines={section.lines.slice(from)} />);
  return <>{parts}</>;
}

const SERVER_LABEL = { jp: 'JP', kr: 'KR' } as const;
const SERVER_LANGUAGE = { jp: 'ja', kr: 'ko' } as const;
const REGIONAL_SERVERS = ['jp', 'kr'] as const;

/** The publisher's board title and image, with site-language source controls. */
function RegionalBoardItem({ item, server }: { item: EventExtras['board'][number]; server: 'jp' | 'kr' }) {
  const text = useSiteText(EVENT_TEXT);
  return (
    <article className="panel event-notice event-news-board-item">
      {item.image && <ContentImg className="event-news-board-art" src={item.image} alt="" />}
      <h3 lang={SERVER_LANGUAGE[server]}>{item.title}</h3>
      <p className="hint">
        {newsDay(item.shown) ? text('news.shownFrom', { date: newsDay(item.shown)! }) : null}
        {item.source && <>{' '}<a href={item.source} target="_blank" rel="noopener noreferrer">{text('news.inGame')} <ExternalLinkIcon /></a></>}
      </p>
    </article>
  );
}

function GlobalNewsLink({ source }: { source: string }) {
  const text = useSiteText(EVENT_TEXT);
  const site = globalNewsSite(source);
  return site ? <a href={source} target="_blank" rel="noopener noreferrer">{text('news.read', { site })} <ExternalLinkIcon /></a> : null;
}

/** Selected-server news from the compiled event and its recorded announcement. Use the
 * prepaint server attribute to show the right section from the initial HTML. */
export function EventNews({ news, board, articles }: {
  news: EventExtras['news']; board: EventExtras['board'];
  articles: Partial<Record<'en' | 'jp' | 'kr', string>>;
}) {
  // Each announcement once, above its sections: the date it was published and a link to it.
  const text = useSiteText(EVENT_TEXT);
  const posts = [...new Map(news.map((section) => [section.source, section])).entries()];
  // A release from before the servers were told apart has only Global's, with no server.
  const globalBoard = board.filter((item) => (item.server ?? 'en') === 'en');
  const regional = REGIONAL_SERVERS.map(server => ({
    server, article: articles[server], items: board.filter(item => item.server === server),
  }));
  const own = Object.fromEntries(regional.filter(({ article, items }) => article || items.length).map(({ server }) => [`data-own-${server}`, '']));
  const globalArticle = articles.en;
  return (
    <div className="event-extras event-news" {...own}>
      {regional.map(({ server, article, items }) => (
        <div key={server} className="event-news-server" data-server={server}>
          {article && (
            <p className="hint event-news-from">
              <a href={article} target="_blank" rel="noopener noreferrer">
                {text('news.regionalNotice', { server: SERVER_LABEL[server] })} <ExternalLinkIcon />
              </a>
            </p>
          )}
          {items.length > 0 && (
            <div className="event-news-post">
              <p className="hint event-news-from">{text('news.regionalBoard', { server: SERVER_LABEL[server] })}</p>
              <div className="event-news-board">
                {items.map((item) => <RegionalBoardItem key={item.title + item.shown + item.source + item.image} item={item} server={server} />)}
              </div>
            </div>
          )}
          {!article && !items.length && (globalArticle || globalBoard.length > 0 || posts.length > 0) && (
            <p className="hint event-news-from">{text('news.regionalEmpty', { server: SERVER_LABEL[server] })}</p>
          )}
        </div>
      ))}
      <div className="event-news-server" data-server="en">
        {globalArticle && !posts.some(([source]) => source === globalArticle) && (
          <p className="hint event-news-from">
            <GlobalNewsLink source={globalArticle} />
          </p>
        )}
        {globalBoard.length > 0 && (
          <div className="event-news-post">
            <p className="hint event-news-from">{text('news.board')}</p>
            <div className="event-news-board">
              {globalBoard.map((item) => (
                <article key={item.title + item.image} className="panel event-notice event-news-board-item">
                  {item.image && <ContentImg className="event-news-board-art" src={item.image} alt={item.title} />}
                  <h3>{item.title}</h3>
                  <p className="hint">
                    {newsDay(item.shown) ? text('news.shownFrom', { date: newsDay(item.shown)! }) : null}
                    {item.source && <>{' '}<a href={item.source} target="_blank" rel="noopener noreferrer">{text('news.inGame')}</a></>}
                  </p>
                </article>
              ))}
            </div>
          </div>
        )}
        {posts.map(([source, first]) => (
          <div key={source} className="event-news-post">
            <p className="hint event-news-from">
              {newsDay(first.published) ? text('news.fromOn', { date: newsDay(first.published)! }) : text('news.from')}{' '}
              <GlobalNewsLink source={source} />
            </p>
            {first.postArt && <ContentImg className="event-news-art" src={first.postArt} alt="" />}
            {news.filter((section) => section.source === source).map((section) => (
              <article key={section.title} className="panel event-notice event-news-section">
                {(section.art ?? []).filter((picture) => picture.at < 0).map((picture) => <ContentImg key={picture.url} className="event-news-art" src={picture.url} alt="" />)}
                <h3>{section.title}</h3>
                <NewsBody section={section} />
              </article>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export interface LoginDetails {
  description: string | null;
  days: { name: string; count: number; iconPath: string | null }[][];
}

export function EventLoginDays({ details }: { details: LoginDetails }) {
  const text = useSiteText(EVENT_TEXT);
  return <>
    {details.description && <p className="hint">{details.description}</p>}
    <div className="event-login-days">
      {details.days.map((items, index) => <div key={index} className="panel event-login-day">
        <h4>{text('rewards.day', { day: index + 1 })}</h4>
        <div className="event-reward-totals">{items.map(item => <RewardTile key={item.name} {...item} />)}</div>
      </div>)}
    </div>
  </>;
}
