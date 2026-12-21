import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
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
  affiliate: string;
  title: string;
  shopUrl: string;
  tag: ReactNode;
  art: ReactNode;
  box: CSSProperties | undefined;
  children: ReactNode;
}

function ProductFrame({ affiliate, title, loading }: Pick<Props, 'affiliate' | 'title'> & { loading: 'eager' | 'lazy' }) {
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
  const params = new URLSearchParams({ game: 'arknights', theme, aff_short: affiliate });
  return <iframe {...isolatedFrame} title={title} src={`https://lootbar.gg/embed.html?${params}`}
    width="100%" height={426} tabIndex={0} loading={loading} referrerPolicy="no-referrer"
    sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" />;
}

function MobileBanner({ affiliate, title, shopUrl, tag, art, box }: Omit<Props, 'children'>) {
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
        <a className="entity-title entity-title-sm" href={shopUrl} target="_blank" rel="sponsored noopener noreferrer">
          {SHOP_NAME} <ExternalLinkIcon />
        </a>
        <XButton label={t('dialog.close', { label: 'LootBar' })} onClick={() => setOpen(false)} />
      </div>
      <ProductFrame affiliate={affiliate} title={title} loading="eager" />
    </ModalDialog>}
  </>;
}

export default function LootBarWidget({ children, ...props }: Props) {
  const desktop = useMediaQuery('(width > 720px)');
  // The dialog needs the provider's 320 × 426 minimum plus a header, border and gutters.
  const fits = useMediaQuery('(min-width: 342px) and (max-width: 720px) and (min-height: 510px)');
  return <>
    <div className={styles.frame}>
      {desktop && <ProductFrame affiliate={props.affiliate} title={props.title} loading="lazy" />}
      {props.tag}
    </div>
    <div className={styles.mobile}>
      {fits ? <MobileBanner {...props} /> : children}
    </div>
  </>;
}
