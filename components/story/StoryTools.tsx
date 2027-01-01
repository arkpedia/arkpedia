import { useEffect, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import ImportDialog from '@/components/account/ImportDialog';
import SponsoredSlot from '@/components/ui/SponsoredSlot';
import { useAnchoredPopover } from '@/components/ui/useAnchoredPopover';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { loreVideos, terraJourney } from '@/lib/story/relatedMenus';
import { FavoriteDialog } from './StoryFavorites';
import { TerraSettings } from './TerraSettings';
import type { TerraControls } from './useTerraSettings';
import { STORY_TEXT } from './strings';
import styles from './StoryNav.module.css';
import utility from './StoryUtility.module.css';

const StoryFurniture = dynamic(() => import('./StoryFurniture'), { ssr: false });

export interface Tools {
  reader: string;
  onTransfer: () => void;
  onGuide: () => void;
  onDiagram?: () => void;
  onMap?: () => void;
  mapControls?: TerraControls;
  onReplayIntro?: () => void;
}

const paths = {
  bookmark: 'M5 3h14v18l-7-4.5L5 21z',
  furniture: 'M5 10V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v5M5 18v3m14-3v3M6 14h12v-2a2 2 0 0 1 4 0v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 4 0z',
  more: 'M3 6h18M3 12h18M3 18h18',
  settings: 'M3 6h4m5 0h9M3 18h9m5 0h4M3 12h10m5 0h3M7 4h5v4H7zM13 10h5v4h-5zM12 16h5v4h-5z',
  map: 'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15m6 3V6',
  diagram: 'M2 3h7v6H2zM15 15h7v6h-7zM15 3h7v6h-7zM9 6h6m-3 0v12h3',
  video: 'M2 4h20v16H2zM10 8v8l6-4z',
  transfer: 'M7 20V4m-5 5 5-5 5 5m5-5v16m-5-5 5 5 5-5',
  external: 'M4 20 20 4m-12 0h12v12',
};
function Icon({ name }: { name: keyof typeof paths }) {
  return <svg viewBox="0 0 24 24" width="19" height="19" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true"><path d={paths[name]} /></svg>;
}

// WebKit can move focus to an ancestor on mousedown, dismissing this
// popover before a button receives its click. Focus the intended control
// without changing native click, keyboard, or outside-pointer handling.
function focusControl(event: MouseEvent<HTMLElement>) {
  if (event.button !== 0 || !(event.target instanceof Element)) return;
  const control = event.target.closest<HTMLElement>('button, input, a') ??
    event.target.closest('label')?.querySelector('input');
  if (!control || !event.currentTarget.contains(control)) return;
  event.preventDefault();
  control.focus({ preventScroll: true });
}

export function MapButton({ onMap, immersive }: { onMap: () => void; immersive?: boolean }) {
  const t = useSiteText(STORY_TEXT);
  return <button type="button" className={immersive ? 'btn-bare story-full-map' : 'btn-bare ' + styles.diagram}
    aria-label={t('terra.map')} title={t('page.storyMap')} onClick={onMap}>
    <Icon name="map" /><span>{t('terra.map')}</span>
  </button>;
}

export default function StoryTools({ reader, onTransfer, onGuide, onDiagram, onMap, mapControls, onReplayIntro }: Tools) {
  const t = useSiteText(STORY_TEXT);
  const [bookmarks, setBookmarks] = useState(false);
  const [furniture, setFurniture] = useState(false);
  const { buttonRef, menuRef, menuStyle, close, open, setOpen } = useAnchoredPopover(290, 'end');
  useEffect(() => {
    if (open) Array.from(menuRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:checked:not(:disabled)') ?? []).find(button => button.offsetWidth)?.focus({ preventScroll: true });
  }, [open, menuRef]);
  const show = (dialog: () => void) => {
    close();
    buttonRef.current?.focus({ preventScroll: true });
    dialog();
  };
  return <>
    {onMap && <MapButton onMap={onMap} />}
    {onDiagram && <button type="button" className={`btn-bare ${styles.diagram}`} aria-label={t('terra.diagram')} title={t('terra.diagramTitle')} onClick={onDiagram}>
      <Icon name="diagram" /><span>{t('terra.diagram')}</span>
    </button>}
    <button type="button" className={`btn-bare ${styles.more}`} ref={buttonRef} onMouseDown={focusControl} aria-expanded={open} aria-label={t(mapControls ? 'terra.settings' : 'terra.more')}
      title={t(mapControls ? 'terra.settings' : 'terra.more')} onClick={() => setOpen(!open)}><Icon name={mapControls ? 'settings' : 'more'} /></button>
    {open && <div ref={menuRef} className={styles.menu} role="region" aria-label={t(mapControls ? 'terra.settings' : 'terra.more')} style={{ ...menuStyle, position: 'fixed' }}
      onMouseDown={focusControl} onBlur={e => { if (e.relatedTarget && e.relatedTarget !== buttonRef.current && !e.currentTarget.contains(e.relatedTarget as Node)) close(); }}>
      {onMap && <button type="button" className={`btn-bare ${styles.small}`} onClick={() => show(onMap)}><Icon name="map" />{t('terra.map')}</button>}
      {onDiagram && <button type="button" className={`btn-bare ${styles.small}`} onClick={() => show(onDiagram)}><Icon name="diagram" />{t('terra.diagram')}</button>}
      {mapControls && <TerraSettings controls={mapControls} toggle={() => show(mapControls.toggle)} />}
      {onReplayIntro && <button type="button" data-replay-intro="" className="btn-bare" onClick={() => show(onReplayIntro)}>
        <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 4v6h6M4 10a8.5 8.5 0 1 1 1.5 7" />
        </svg>{t('terra.replayIntro')}
      </button>}
      {mapControls && <button type="button" className="btn-bare" onClick={() => show(() => setBookmarks(true))}>
        <Icon name="bookmark" />{t('favorites.reader')}</button>}
      <button type="button" className="btn-bare" aria-haspopup="dialog" onClick={() => show(() => setFurniture(true))}>
        <Icon name="furniture" />{t('related.furniture')}</button>
      <button type="button" className="btn-bare" onClick={() => show(onGuide)}><Icon name="video" />{t('page.guide')}</button>
      <button type="button" className="btn-bare" onClick={() => show(onTransfer)}><Icon name="transfer" />{t('page.transfer')}</button>
      <a href={reader} target="_blank" rel="noopener noreferrer"><Icon name="external" />{t('page.reader')}</a>
      <a href={loreVideos} target="_blank" rel="noopener noreferrer"><Icon name="external" />{t('related.lore')}</a>
      <a href={terraJourney} target="_blank" rel="noopener noreferrer"><Icon name="external" />{t('related.journey')}</a>
      <SponsoredSlot placement="mobile-menu" />
    </div>}
    {bookmarks && <FavoriteDialog onClose={() => setBookmarks(false)} />}
    {furniture && createPortal(
      <ImportDialog title={t('related.furniture')} className={`${utility.dialog} ${utility.reference}`} onClose={() => setFurniture(false)}>
        <StoryFurniture />
      </ImportDialog>, document.body,
    )}
  </>;
}
