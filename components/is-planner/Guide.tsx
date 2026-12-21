import dynamic from 'next/dynamic';
import { useId, useState } from 'react';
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

function RouteItems({ step, artifacts }: { step: GuideStep; artifacts: RunData['artifacts'] }) {
  const id = useId();
  const [selected, select] = useState<string>();
  // Some quest objects (e.g. route tokens) aren't collectible artifacts.
  const choices = (step.items ?? []).map(item => ({ ...artifacts.find(a => a.id === item.id), ...item })).filter(item => item.name);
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
      </>}
    </div>
  </>;
}

function Illustration({ art, name, theme }: { art?: string; name: string; theme: Theme | undefined }) {
  const [enlarged, setEnlarged] = useState(false);
  // An older content pin may not include this ending's CG yet.
  const [failed, setFailed] = useState<string>();
  const useTheme = !art || failed === art;
  const image = useTheme ? theme?.art : art;
  if (!image) return null;
  const caption = useTheme && theme ? TEXT.themeArt(theme.name) : name;
  return <>
    <button type="button" className={`btn-bare ${styles.art}`} onClick={() => setEnlarged(true)}
      aria-label={TEXT.viewArt(caption)} aria-haspopup="dialog">
      <ContentImg key={image} eager src={image} width={640} height={360} alt=""
        onError={useTheme ? undefined : () => setFailed(art)} />
    </button>
    {useTheme && <span className="hint">{caption}</span>}
    {enlarged && createPortal(
      <ArtworkViewer image={image} name={caption} dynamic={null} onClose={() => setEnlarged(false)} />,
      document.body,
    )}
  </>;
}

export default function Guide({ run, theme, progress, change, anchor }: {
  run: RunData; theme: Theme | undefined; progress: GuideProgress; anchor: (id: string) => string; change: (progress: GuideProgress) => void;
}) {
  return <section className={planner.stack}>
    <h2 className="section-title">{TEXT.guide}</h2>
    <p className="hint">{TEXT.guideNote}</p>
    {run.endings.map(({ id, name, source, steps }, index) => {
      const { open, checked } = progress[id] ?? { open: false, checked: [] };
      const update = (show: boolean, completed: string[]) => change({ ...progress, [id]: { open: show, checked: completed } });
      const guide = endingGuides[id];
      return <details id={anchor(id)} className={`panel ${styles.ending}`} key={id} open={open}>
        <summary onClick={event => { event.preventDefault(); update(!open, checked); }}>
          <span>0{index + 1}</span>{name}
          {!!checked.length && <span>{checked.length} / {steps.length}</span>}
        </summary>
        {open && <div className={styles.route}>
          <div className={styles.aside}>
            <Illustration art={guide?.art} theme={theme} name={name} />
            {source.startsWith('https://') && <a href={source} target="_blank" rel="noopener noreferrer">
              {TEXT.endingSource} <ExternalLinkIcon />
            </a>}
          </div>
          <ol>{steps.map((step, position) => {
            // Save the original step even when the guide offers more detailed wording.
            const detail = guide?.steps.length === steps.length ? guide.steps[position] : undefined;
            return <li key={step}>
              <label className="check">
                <input type="checkbox" checked={checked.includes(step)}
                  onChange={event => update(true, event.target.checked ? [...checked, step] : checked.filter(value => value !== step))} />
                <span>{detail?.optional && <small>{TEXT.optional}</small>}{detail?.title ?? step}</span>
              </label>
              {detail?.tip && <p>{detail.tip}</p>}
              {detail?.items && <RouteItems step={detail} artifacts={run.artifacts} />}
            </li>;
          })}</ol>
        </div>}
      </details>;
    })}
  </section>;
}
