import { useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import SkinZoomOverlay from '@/components/skins/SkinZoomOverlay';
import type { ModeDetails } from '@/lib/events/modeDetails';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { EVENT_TEXT } from './strings';

/** Official illustrations stay readable at full size; captions provide a text alternative. */
export default function EventModeOverview({ mode }: { mode: ModeDetails }) {
  const text = useSiteText(EVENT_TEXT);
  const [opened, setOpened] = useState<NonNullable<ModeDetails['panels']>[number] | null>(null);
  return <>
    <p>{mode.description[0]}</p>
    <dl className="event-mode-facts">
      {mode.globalLaunch && <div><dt>{text('mode.globalLaunch')}</dt><dd>{mode.globalLaunch}</dd></div>}
      <div><dt>{text('mode.unlock')}</dt><dd>{mode.unlock}</dd></div>
      <div><dt>{text('mode.availability')}</dt><dd>{text('mode.permanent')}</dd></div>
    </dl>
    <h3>{text('mode.rewards')}</h3>
    <p>{mode.rewards}</p>
    <div className="event-mode-links" aria-label={text('mode.sources')}>
      <a className="ghost" href={mode.source} target="_blank" rel="noopener noreferrer">{text('mode.announcement')}</a>
      {mode.guides?.map(guide => <a className="ghost" key={guide.url} href={guide.url} target="_blank" rel="noopener noreferrer">{guide.label} ↗</a>)}
    </div>
    {mode.panels?.length ? <>
      <h2>{text('mode.guide')}</h2>
      <p className="hint">{text('mode.guideHint')}</p>
      <div className="event-mode-gallery">
        {mode.panels.map(panel => <figure className="event-mode-panel" key={panel.image}>
          <button type="button" className="btn-bare directory-card lift event-mode-image" aria-label={text('mode.enlarge', { panel: panel.title })} aria-haspopup="dialog" onClick={() => setOpened(panel)}>
            <ContentImg src={panel.image} alt={panel.title} width={panel.width} height={panel.height} />
          </button>
          <figcaption><h3>{panel.title}</h3><p>{panel.description}</p></figcaption>
        </figure>)}
      </div>
    </> : mode.description.slice(1).map(line => <p key={line}>{line}</p>)}
    {opened && <SkinZoomOverlay image={opened.image} name={opened.title} dynamic={null} onClose={() => setOpened(null)} />}
  </>;
}
