import { useReducedMotion } from '@/lib/settings/useReducedMotion';
import { useContext, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import LootBarWidget from '@/components/home/LootBarWidget';
import { HOME_AFFILIATE, isLootBar, lootBarAffiliate } from '@/lib/sponsors/lootBar';
import { ContentImg } from '@/components/content/ContentImage';
import { loadAssetImage } from '@/lib/assets/assetRetry';
import { ContentTablesContext, useContentUrl } from '@/lib/content/context';
import { sitePath, sponsorCampaignsFor, type SponsorCampaign, type SponsorCampaignTable, type SponsorSlot } from '@/lib/sponsors/campaigns';
import { defaultTurnSeconds, isRotationSlot } from '@/lib/sponsors/rotation';
import { useRecordEditorialText } from '@/lib/i18n/useRecordEditorialText';
import { usePageEdition } from '@/lib/edition/pageEdition';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { CHROME_TEXT } from '@/components/layout/strings';

/* Draft campaigns show in `next dev` and in staging builds (ARKPEDIA_PREVIEW, which
   next.config.js sets for the staging build role), never on the public site. */
const DRAFTS = process.env.NODE_ENV !== 'production' || process.env.ARKPEDIA_PREVIEW === '1';

/** Largest timeout supported by browsers, in ms. Recheck when a boundary is further away. */
const MAX_TIMER_MS = 2_147_483_647;

function useSponsorCampaigns(placement: SponsorSlot): SponsorCampaign[] {
  const edition = usePageEdition();
  const table = useContext(ContentTablesContext)['sponsor-campaigns'] as SponsorCampaignTable | undefined;
  const [readerClock, setReaderClock] = useState<{ table: SponsorCampaignTable; now: number } | null>(null);
  useEffect(() => {
    if (!table) return;
    const boundaries = sponsorCampaignsFor(table, placement, null, DRAFTS, edition)
      .filter(campaign => campaign.status === 'active')
      .flatMap(({ startAt, endAt }) => [startAt, endAt].flatMap(date => date === null ? [] : [Date.parse(date)]))
      .sort((left, right) => left - right);
    if (!boundaries.length) return;

    let timer: number | undefined;
    const update = () => {
      window.clearTimeout(timer);
      const now = Date.now();
      setReaderClock({ table, now });
      const next = boundaries.find(boundary => boundary > now);
      if (next !== undefined) timer = window.setTimeout(update, Math.min(next - now, MAX_TIMER_MS));
    };
    update();
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [table, placement, edition]);

  // Match the server through hydration, then update at the campaign boundaries.
  const now = readerClock && readerClock.table === table ? readerClock.now : table?.now ?? null;
  return useMemo(() => table ? sponsorCampaignsFor(table, placement, now, DRAFTS, edition) : [], [table, placement, now, edition]);
}
/** The first available campaign, if any. */
export function useSponsorCampaign(placement: SponsorSlot): SponsorCampaign | null {
  return useSponsorCampaigns(placement)[0] ?? null;
}

/**
 * Whose turn it is, where a placement has several campaigns: the first on the server and at
 * hydration, then each for its configured duration. It waits while the pointer or the keyboard focus is
 * on the slot and while the tab is hidden, and never turns for a reader who asked for reduced
 * motion. Preload the next campaign near its turn while the slot is in view.
 */
function useTurn(ref: React.RefObject<HTMLElement | null>, campaigns: SponsorCampaign[], placement: SponsorSlot): { shown: SponsorCampaign | null; turned: boolean } {
  const reduced = useReducedMotion();
  const [turn, setTurn] = useState(0);
  const contentUrl = useContentUrl();
  const table = useContext(ContentTablesContext)['sponsor-campaigns'] as SponsorCampaignTable | undefined;
  const count = campaigns.length;
  const current = campaigns[turn % count];
  const seconds = (isRotationSlot(placement) && table?.rotations?.[placement]?.find(entry => entry.id === current?.id)?.seconds) || defaultTurnSeconds;
  const nextImage = campaigns[(turn + 1) % count]?.image;
  const nextUrl = nextImage && (/^https?:\/\//.test(nextImage) ? nextImage : contentUrl(nextImage));
  useEffect(() => {
    const slot = ref.current;
    if (count < 2 || !slot || reduced) return;
    if (!nextUrl) return;
    const view=slot.ownerDocument.defaultView;
    if(!view)return;
    let visible=false;
    const observer=new view.IntersectionObserver(([entry])=>{visible=entry.isIntersecting;});
    observer.observe(slot);
    const preload=view.setTimeout(()=>{
      if(visible&&!view.document.hidden)void loadAssetImage(nextUrl).catch(()=>{});
    },Math.max(0,seconds*1000-2000));
    const timer = view.setInterval(() => {
      if (!visible || view.document.hidden || slot.matches(':hover, :focus-within')) return;
      setTurn(value => (value + 1) % count);
    }, seconds * 1000);
    return ()=>{observer.disconnect();view.clearTimeout(preload);view.clearInterval(timer);};
  }, [ref, count, current?.id, seconds, nextUrl, turn, reduced]);
  // `turned` once a campaign has replaced another: only then does the new artwork fade in
  // (motion.css). The first is the page's own picture, which may be in before hydration.
  return { shown: current ?? null, turned: turn > 0 };
}

/** The page header reserves a fixed desktop slot. Other placements
 * reserve space using the first campaign's artwork dimensions. */
export default function SponsoredSlot({ placement, className = '' }: { placement: SponsorSlot; className?: string }) {
  const all = useSponsorCampaigns(placement);
  const edition = usePageEdition();
  if (placement === 'home' && edition === 'arknights') {
    const artwork = all.find(c => lootBarAffiliate(placement, c) === HOME_AFFILIATE);
    return <>
      <LootBarWidget campaign={artwork} className={className} />
      <CampaignSlot placement={placement} className={className} all={all.filter(c => !isLootBar(c))} />
    </>;
  }
  return <CampaignSlot placement={placement} className={className} all={all} />;
}

function CampaignSlot({ placement, className, all }: { placement: SponsorSlot; className: string; all: SponsorCampaign[] }) {
  const inMobileMenu = placement === 'mobile-menu';
  const turning = placement === 'header' || inMobileMenu;
  const [failed, setFailed] = useState<string | null>(null);
  const ref = useRef<HTMLElement>(null);
  const first = all[0] ?? null;
  const { shown, turned } = useTurn(ref, turning ? all : all.slice(0, 1), placement);
  const campaign = shown ?? first;
  const copy = useRecordEditorialText('record-sponsors');
  const t = useSiteText(CHROME_TEXT);
  if (!campaign || !first) return null;
  // The box keeps the first campaign's shape through every turn, so a turn moves nothing.
  const ratio = first.width / first.height;
  const own = sitePath(campaign.url);
  const box = placement === 'header' ? undefined : {
    aspectRatio: ratio,
    maxWidth: first.width,
    ...(inMobileMenu && { '--sponsored-menu-ratio': ratio }),
  } as CSSProperties;
  const alt = copy(campaign.id, 'alt', campaign.alt);
  const art = failed === campaign.image
    ? <span className="sponsored-slot-fallback">{t('sponsor.fallback', { sponsor: campaign.sponsor })}</span>
    : <ContentImg alreadyPinned={/^https?:\/\//.test(campaign.image)} src={campaign.image} alt={alt.text} lang={alt.lang} width={campaign.width} height={campaign.height} referrerPolicy="no-referrer" onError={() => setFailed(campaign.image)} />;
  // Arkpedia's own banner is not an advertisement: no "Ad" tag, and it opens in this tab.
  const tag = own ? null : <span className="sponsored-slot-tag">{t('sponsor.tag')}</span>;
  const banner = !own && campaign.url && (
    <a key={campaign.id} className="sponsored-slot-art" style={box} href={campaign.url} target="_blank" rel="sponsored noopener noreferrer" aria-label={t('sponsor.link', { alt: alt.text, sponsor: campaign.sponsor })}>
      {art}{tag}
    </a>
  );
  return (
    <aside ref={ref} className={`sponsored-slot sponsored-slot--${placement} ${className}`.trim()} aria-label={own ? t('sponsor.own') : t('sponsor.region', { sponsor: campaign.sponsor })} data-sponsor-campaign={campaign.id} data-turned={turned ? '' : undefined}>
      {own ? (
        <Link key={campaign.id} className="sponsored-slot-art" style={box} href={campaign.url!} prefetch={false} aria-label={alt.text}>
          {art}
        </Link>
      ) : banner || (
        <div key={campaign.id} className="sponsored-slot-art" style={box}>{art}{tag}</div>
      )}
    </aside>
  );
}
