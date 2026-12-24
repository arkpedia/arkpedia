import dynamic from 'next/dynamic';
import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ContentImg } from '@/components/content/ContentImage';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import { endingGuides, type GuideStep } from '@/lib/is-planner/endingGuides';
import type { RunData } from '@/lib/is-planner/runTypes';
import type { GuideProgress } from '@/lib/is-planner/session';
import { TEXT } from './strings';
import type { Theme } from '@/lib/is-planner/themes';
import planner from './Planner.module.css';
import styles from './Guide.module.css';

const ArtworkViewer = dynamic(() => import('@/components/skins/SkinZoomOverlay'), { ssr: false });

type OpenArtifact = (id: string) => void;

function RouteItems({ step, artifacts, openArtifact }: { step: GuideStep; artifacts: RunData['artifacts']; openArtifact: OpenArtifact }) {
  const id = useId();
  const [selected, select] = useState<string>();
  // Some quest objects (e.g. route tokens) aren't collectible artifacts.
  const choices = (step.items ?? []).map(item => {
    const artifact = artifacts.find(a => a.id === item.id);
    return { ...item, ...artifact, artifact };
  }).filter(item => item.name);
  const current = choices.find(item => item.id === selected);
  if (!choices.length) return null;
  return <>
    {step.itemsHint && <p className="hint">{step.itemsHint}</p>}
    <div className={styles.items}>
      {choices.map(({ id: key, name, icon, kind = step.optional ? 'optional' : undefined }) => <button key={key} type="button"
        className={`btn-bare ${styles.item}`} aria-expanded={key === selected} aria-controls={id}
        onClick={() => select(key === selected ? undefined : key)}>
        {icon && <ContentImg src={icon} alt="" width={44} height={44} />}
        <span><small data-kind={kind}>{kind === 'avoid' ? TEXT.avoid : kind === 'optional' ? TEXT.optional : TEXT.routeItem}</small>
          <strong>{name}</strong>
        </span>
      </button>)}
    </div>
    <div id={id} role="region" aria-live="polite" aria-label={current?.name} hidden={!current} className={styles.details}>
      {current && <>
        <strong>{current.name}</strong>
        <p><strong>{TEXT.howToGet}</strong> {current.how}</p>
        {current.description && <p><strong>{TEXT.itemEffect}</strong> {current.description}</p>}
        {current.artifact && <button type="button" className="btn btn-sm ghost" aria-haspopup="dialog"
          onClick={() => openArtifact(current.id)}>{TEXT.viewArtifact}</button>}
      </>}
    </div>
  </>;
}

function Illustration({ art, name, theme, ending }: { art?: string; name: string; theme: Theme | undefined; ending: string }) {
  // Spoiler preferences outlive a run, and never travel in shared links.
  const key = `arkpedia:is-planner:art:${ending}`;
  const preview = useRef<HTMLButtonElement>(null);
  const [revealed, setRevealed] = useState(() => {
    try { return localStorage.getItem(key); }
    catch { return null; }
  });
  const [enlarged, setEnlarged] = useState(false);
  // Match the actual image so revealing fallback theme art never unlocks a future ending CG.
  const [failed, setFailed] = useState<string>();
  const useTheme = !art || !!failed;
  const image = useTheme ? theme?.art : art;
  if (!image || image === failed) return null;
  const shown = revealed === image;
  function reveal(value: string | null) {
    setRevealed(value);
    preview.current?.focus({ preventScroll: true });
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch { /* Still allow revealing and hiding with storage disabled. */ }
  }
  const caption = useTheme && theme ? TEXT.themeArt(theme.name) : name;
  return <>
    <div className={styles.frame}>
      <button ref={preview} type="button" className={`btn-bare ${styles.art}`}
        onClick={() => shown ? setEnlarged(true) : reveal(image)}
        aria-label={shown ? TEXT.viewArt(caption) : TEXT.revealArt(caption)} aria-haspopup={shown ? 'dialog' : undefined}>
        <ContentImg key={image} eager src={image} width={640} height={360} alt="" draggable={shown}
          className={shown ? undefined : styles.blurred} onError={() => setFailed(image)} />
        {!shown && <span className={styles.spoiler}>{TEXT.spoiler}</span>}
      </button>
      {shown && <button type="button" className={`btn scrim-control ${styles.hide}`}
        aria-label={TEXT.hideArtLabel(caption)} onClick={() => reveal(null)}>{TEXT.hideArt}</button>}
    </div>
    {useTheme && <span className="hint">{caption}</span>}
    {enlarged && createPortal(
      <ArtworkViewer image={image} name={caption} dynamic={null} onClose={() => setEnlarged(false)} />,
      document.body,
    )}
  </>;
}

export default function Guide({ run, theme, progress, change, anchor, openArtifact }: {
  openArtifact: OpenArtifact;
  run: RunData; theme: Theme | undefined; progress: GuideProgress; anchor: (id: string) => string; change: (progress: GuideProgress) => void;
}) {
  return <section className={planner.stack}>
    <h2 className="section-title">{TEXT.guide}</h2>
    <p className="hint">{TEXT.guideNote}</p>
    {run.endings.map(({ id, name, source, steps, stepKeys, stepItems, art }, index) => {
      const { open, checked } = progress[id] ?? { open: false, checked: [] };
      const update = (show: boolean, completed: string[]) => change({ ...progress, [id]: { open: show, checked: completed } });
      const guide = endingGuides[id];
      const keys = stepKeys?.length === steps.length ? stepKeys : steps;
      return <details id={anchor(id)} className={`panel ${styles.ending}`} key={id} open={open}>
        <summary onClick={event => { event.preventDefault(); update(!open, checked); }}>
          <span>0{index + 1}</span>{name}
          {!!checked.length && <span>{checked.length} / {steps.length}</span>}
        </summary>
        {open && <div className={styles.route}>
          <div className={styles.aside}>
            <Illustration ending={anchor(id)} art={art ?? guide?.art} theme={theme} name={name} />
            {source.startsWith('https://') && <a href={source} target="_blank" rel="noopener noreferrer">
              {TEXT.endingSource} <ExternalLinkIcon />
            </a>}
          </div>
          <ol>{steps.map((step, position) => {
            const key = keys[position];
            const detail = guide?.steps.length === steps.length ? guide.steps[position] : undefined;
            const items = stepItems?.length === steps.length ? stepItems[position] : detail?.items;
            return <li key={key}>
              <label className="check">
                <input type="checkbox" checked={checked.includes(key)}
                  onChange={event => update(true, event.target.checked ? [...checked, key] : checked.filter(value => value !== key))} />
                <span>{detail?.optional && <small>{TEXT.optional}</small>}{detail?.title ?? step}</span>
              </label>
              {detail?.tip && <p>{detail.tip}</p>}
              {!!items?.length && <RouteItems step={{ title: step, ...detail, items }} artifacts={run.artifacts} openArtifact={openArtifact} />}
            </li>;
          })}</ol>
        </div>}
      </details>;
    })}
  </section>;
}
