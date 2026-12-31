import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { CHROME_TEXT } from '@/components/layout/strings';
import { useRecordEditorialText } from '@/lib/i18n/useRecordEditorialText';
import { HOME_AFFILIATE, HOME_SHOP } from '@/lib/sponsors/lootBar';
import type { SponsorCampaign } from '@/lib/sponsors/campaigns';
import { ChevronGlyph } from '@/components/ui/StyledSelect';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import ModalDialog from '@/components/ui/ModalDialog';
import XButton from '@/components/ui/XButton';
import { COMMON_TEXT } from '@/components/ui/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';
import styles from './LootBarWidget.module.css';

const SHOP_NAME = 'LootBar · Arknights';
// React supports the iframe attribute before the installed React types do.
const isolatedFrame = { credentialless: true };

interface Props {
  title: string;
  tag: ReactNode;
  art: ReactNode;
  box: CSSProperties | undefined;
}

function ProductFrame({ title, loading }: Pick<Props, 'title'> & { loading: 'eager' | 'lazy' }) {
  const [theme, setTheme] = useState<'default' | 'dark' | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setTheme(root.dataset.theme === 'light' ? 'default' : 'dark');
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  if (!theme) return null;
  const params = new URLSearchParams({ game: 'arknights', theme, aff_short: HOME_AFFILIATE });
  return <iframe {...isolatedFrame} title={title} src={`https://lootbar.gg/embed.html?${params}`}
    width="100%" height={426} tabIndex={0} loading={loading} referrerPolicy="no-referrer"
    sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" />;
}

function MobileBanner({ title, tag, art, box }: Props) {
  const t = useSiteText(COMMON_TEXT);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  return <>
    <button type="button" className="btn-bare sponsored-slot-art" style={box} aria-label={title}
      aria-haspopup="dialog" aria-expanded={open} onClick={event => {
        event.currentTarget.focus({ preventScroll: true });
        setOpen(true);
      }}>
      {art}{tag}
    </button>
    {open && <ModalDialog onClose={() => setOpen(false)} ariaLabel={title} overlayClassName={styles.overlay}
      className={styles.dialog} boxRef={dialog} initialFocusRef={dialog} boxTabIndex={-1}>
      <div className={`${styles.head} reading-copy`}>
        <a className="entity-title entity-title-sm" href={HOME_SHOP} target="_blank" rel="sponsored noopener noreferrer">
          {SHOP_NAME} <ExternalLinkIcon />
        </a>
        <XButton label={t('dialog.close', { label: 'LootBar' })} onClick={() => setOpen(false)} />
      </div>
      <ProductFrame title={title} loading="eager" />
    </ModalDialog>}
  </>;
}

export default function LootBarWidget({ campaign, className }: { campaign?: SponsorCampaign; className: string }) {
  const desktop = useMediaQuery('(width > 720px)');
  // The dialog needs the provider's 320 × 426 minimum plus a header, border and gutters.
  const fits = useMediaQuery('(min-width: 342px) and (max-width: 720px) and (min-height: 510px)');
  const t = useSiteText(CHROME_TEXT);
  const copy = useRecordEditorialText('record-sponsors');
  const [failed, setFailed] = useState<string>();
  const title = t('sponsor.region', { sponsor: SHOP_NAME });
  const tag = <span className="sponsored-slot-tag">{t('sponsor.tag')}</span>;
  const image = campaign?.mobileArtwork ?? campaign;
  const alt = campaign && image && copy(campaign.id, 'alt', image.alt);
  const art = image && alt && failed !== image.image
    ? <ContentImg alreadyPinned={/^https?:\/\//.test(image.image)} src={image.image} alt={alt.text} lang={alt.lang}
        width={image.width} height={image.height} referrerPolicy="no-referrer" onError={() => setFailed(image.image)} />
    : <span className="entity-title entity-title-sm">{SHOP_NAME} {fits ? <ChevronGlyph /> : <ExternalLinkIcon />}</span>;
  const box = { aspectRatio: image ? image.width / image.height : 4.5, maxWidth: image?.width ?? 900 };
  // The remote product iframe can be blank on loopback. Use the same tracked
  // artwork and ad disclosure as a compact screen, only in local development.
  const localArtwork = process.env.NODE_ENV === 'development' && desktop
    && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  const shop = <a className="sponsored-slot-art" style={box} href={HOME_SHOP} target="_blank" rel="sponsored noopener noreferrer"
    aria-label={t('sponsor.link', { alt: alt?.text ?? SHOP_NAME, sponsor: 'LootBar' })}>
    {art}{tag}
  </a>;
  return <aside className={`sponsored-slot sponsored-slot--home ${className}`.trim()} aria-label={title} data-sponsor-campaign={campaign?.id}>
    {localArtwork ? shop : <>
      <div className={styles.frame}>
        {desktop && <ProductFrame title={title} loading="lazy" />}
        {tag}
      </div>
      <div className={styles.mobile}>
        {fits ? <MobileBanner title={title} tag={tag} art={art} box={box} /> : shop}
      </div>
    </>}
  </aside>;
}
