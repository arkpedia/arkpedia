import Link from 'next/link';
import { useRouter } from 'next/router';
import { useRef, useState } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import InfoPopover from '@/components/ui/InfoPopover';
import PageHeader from '@/components/ui/PageHeader';
import SearchInput from '@/components/ui/SearchInput';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { foldForSearch } from '@/lib/search/searchNormalize';
import ArtworkButton from '../components/ArtworkButton';
import ArtworkDialog from '../components/ArtworkDialog';
import GameArt, { shareArt } from '../components/GameArt';
import styles from '../components/Skins.module.css';
import { operatorPath } from '../lib/operators';
import type { SkinsProps } from '../lib/pageData';
import { skinOfferLabel, skinPrice, type Skin } from '../lib/skins';
import { siteHref } from '../lib/siteHref';

const filters = { q: '' };
const options = { shallow: true, scroll: false };
const searchLabel = 'Search skins or operators';

function Offer({ skin: { offer, name, obtain, version } }: { skin: Skin }) {
  if (!offer) return obtain ? <p className="hint">{obtain}</p> : null;
  const gift = offer.type === 'login';
  return <div className={styles.offer}>
    <div className={styles.price}>
      <strong>{skinOfferLabel(offer)}</strong>
      {!gift && <span className="hint">During v{version}</span>}
      <InfoPopover label={`How to get ${name}`}>
        {gift && <>
          <p><strong>No purchase required.</strong> The livestream confirmed this outfit as a free login gift.</p>
          <p>The <a href={offer.priceSource} target="_blank" rel="noopener noreferrer">earlier shop prices <ExternalLinkIcon /></a> were {skinPrice(offer.discount)} on sale and {skinPrice(offer.regular)} at full price.</p>
        </>}
        <p><a href={offer.source} target="_blank" rel="noopener noreferrer">
          {gift ? 'Watch the free gift announcement' : 'Watch the bundle price announcement'} <ExternalLinkIcon />
        </a></p>
      </InfoPopover>
    </div>
    {obtain && <div>{obtain}</div>}
    {gift && <div className="hint">Regular price · {skinPrice(offer.regular)}. Sale timing hasn’t been announced.</div>}
    {!gift && <div className="hint">After v{version} · {skinPrice(offer.regular)} for a limited time.</div>}
  </div>;
}

function Accessory({ skin: { accessory, id } }: { skin: Skin }) {
  if (!accessory) return null;
  const { title, description, image, source } = accessory;
  return <section className={styles.accessory} aria-label="Separate accessory">
    {image && <ArtworkButton item={{ id: `${id}-accessory`, name: title, image }}>
      <GameArt src={image} alt="" width={1920} height={1080} />
    </ArtworkButton>}
    <div>
      <h3 className="entity-title entity-title-sm">{title}</h3>
      <p>{description}</p>
      {source && <a className="front-panel-link" target="_blank" rel="noopener noreferrer" href={source}>
        Accessory reveal <ExternalLinkIcon />
      </a>}
    </div>
  </section>;
}

function SkinCard({ skin, q, open }: { skin: SkinsProps['skins'][number]; q: string; open: () => void }) {
  const [failed, setFailed] = useState(false);
  return <article>
    {skin.image && !failed && <Link className={styles.art} prefetch={false} shallow scroll={false}
      href={{ pathname: siteHref('/skins'), query: { ...(q && { q }), item: skin.id } }}
      aria-label={`View ${skin.name} artwork`} aria-haspopup="dialog" onNavigate={open} data-ef-rule="">
      <GameArt src={skin.image} width={1920} height={1080} alt="" data-ef-zoom="" onError={() => setFailed(true)} />
    </Link>}
    <div className={styles.caption}>
      <div>
        <h2 className="entity-title entity-title-name">{skin.name}</h2>
        <div className={styles.facts}>
          <Link className="front-panel-link" prefetch={false} href={siteHref(operatorPath(skin.operator))}>
            <GameArt src={skin.icon} width={30} height={30} alt="" />{skin.operator}
          </Link>
          {skin.guide && <a className="front-panel-link" href={skin.guide} target="_blank" rel="noopener noreferrer"
            aria-label={`Official guide for ${skin.name}`}>Official guide <ExternalLinkIcon /></a>}
          {skin.guidePath
            ? <Link className="front-panel-link" prefetch={false} href={siteHref(skin.guidePath)}
              aria-label={`Version ${skin.version} guide`}>v{skin.version}</Link>
            : <span className="hint"><span className="visually-hidden">Version </span><span aria-hidden="true">v</span>{skin.version}</span>}
        </div>
      </div>
      {skin.source && <a className="ghost btn-sm" href={skin.source} target="_blank" rel="noopener noreferrer"
        aria-label={`Watch the ${skin.name} reveal`}>Watch <ExternalLinkIcon /></a>}
    </div>
    <Offer skin={skin} />
    {(skin.portrait || skin.weaponShell) && <dl className={styles.extras}>
      {skin.portrait && <div><dt>Portrait</dt><dd>{skin.portrait}</dd></div>}
      {skin.weaponShell && <div><dt>Weapon shell</dt><dd>{skin.weaponShell}
        {skin.weaponShellGuide && <InfoPopover label="How weapon shells work">
          <p>{skin.weaponShellGuide.description}</p>
          {skin.weaponShellGuide.source && <a href={skin.weaponShellGuide.source} target="_blank" rel="noopener noreferrer">
            Weapon shell announcement <ExternalLinkIcon />
          </a>}
        </InfoPopover>}
      </dd></div>}
    </dl>}
    {skin.details && <p className={styles.details}>{skin.details}</p>}
    <Accessory skin={skin} />
  </article>;
}

export default function Skins({ skins, reveal }: SkinsProps) {
  const router = useRouter();
  const openedHere = useRef(false);
  const [{ q }, update] = useQueryRecord(filters, 'immediate');
  const hold = useSwitchHold('endfield-skins');
  const term = foldForSearch(q.replace(/\b(?:skins?|outfits?)\b/gi, ''));
  const results = skins.filter(skin => foldForSearch([skin.name, skin.operator, skin.version, skin.portrait, skin.weaponShell, skin.obtain, skin.offer?.type, skin.accessory?.title].join(' ')).includes(term));
  const artwork = skins.filter(skin => skin.image);
  const selected = artwork.find(skin => skin.id === router.query.item);
  const poster = artwork[0]?.image;
  const query = q ? { q } : {};
  function close() {
    if (openedHere.current) router.back();
    else void router.replace({ pathname: siteHref('/skins'), query }, undefined, options);
    openedHere.current = false;
  }
  function search(value: string) {
    const panel = hold.ref.current;
    if (panel && panel.getBoundingClientRect().top < 0) panel.scrollIntoView({ block: 'start', behavior: 'instant' });
    hold.capture();
    update({ q: value });
  }
  return <>
    <PageMeta title="Operator skins" path="/endfield/skins" noindex={!skins.length} image={poster ? shareArt(poster) : null}
      description="Browse Arknights: Endfield skins, see prices and how to get each outfit, and watch the official reveals." />
    <PageHeader slim eyebrow="Endfield Industries // Personnel" title="Operator skins" stickyActions
      actions={skins.length > 0 && <div role="search" aria-label="Skins" className={styles.search}>
        <SearchInput label={searchLabel} placeholder={searchLabel} value={q} onChange={search} />
      </div>} />
    <main id="main">
      <div ref={hold.ref} style={hold.style}>
        {!skins.length ? <div className="waiting-box">
          <h2>Skin details coming soon</h2>
          {reveal && <a className="ghost" href={`https://www.youtube.com/watch?v=${reveal.youtubeId}`} target="_blank" rel="noopener noreferrer">
            Watch the Version {reveal.version} reveal <ExternalLinkIcon />
          </a>}
        </div> : <>
          {router.query.item && !selected && <p className="notice notice-action">
            <span>Skin artwork unavailable.</span><button type="button" className="ghost" onClick={close}>Dismiss</button>
          </p>}
          <span className="visually-hidden" role="status">{results.length} matching skins</span>
          {results.length ? <div className={styles.gallery}>
            {results.map(skin => <SkinCard key={skin.id} skin={skin} q={q} open={() => { openedHere.current = true; }} />)}
          </div> : <div className="waiting-box">
            <h2>No matching skins</h2>
            <button type="button" className="ghost" onClick={() => search('')}>Clear search</button>
          </div>}
        </>}
      </div>
      {selected && <ArtworkDialog item={selected} closeUp={selected.artwork} items={results.includes(selected) ? results.filter(skin => skin.image) : artwork}
        show={item => void router.replace({ pathname: siteHref('/skins'), query: { ...query, item } }, undefined, options)} close={close} />}
    </main>
  </>;
}
