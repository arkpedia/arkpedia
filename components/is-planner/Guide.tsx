import dynamic from 'next/dynamic';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ContentImg } from '@/components/content/ContentImage';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import { endingGuides, type GuideStep } from '@/lib/is-planner/endingGuides';
import type { RunData } from '@/lib/is-planner/runTypes';
import type { GuideProgress } from '@/lib/is-planner/session';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import { routeEncounter, routeStatus, stepKeys as getStepKeys, type GuideSection, type RouteStatus } from '@/lib/is-planner/guide';
import type { Stage, StageBook } from '@/lib/is-planner/stageTypes';
import { GUIDE as T } from './guideStrings';
import { FieldGuidePanel } from './FieldGuidePanel';
import { TEXT } from './strings';
import type { Theme } from '@/lib/is-planner/themes';
import planner from './Planner.module.css';
import styles from './Guide.module.css';

const ArtworkViewer = dynamic(() => import('@/components/skins/SkinZoomOverlay'), { ssr: false });

type OpenArtifact = (id: string) => void;

function RouteItems({ step, artifacts, openArtifact, owned }: { step: GuideStep; owned: string[]; artifacts: RunData['artifacts']; openArtifact: OpenArtifact }) {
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
          <strong>{name}{owned.includes(key) && ` · ${T.owned}`}</strong>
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

interface GuideProps {
  section: GuideSection;
  alignGuide: () => void;
  switchSection: (value: GuideSection) => void;
  route?: RouteStatus;
  pin: (id?: string) => void;
  visit: (section: GuideSection, id?: string) => void;
  openStage: (stage: Stage) => void;
  book: StageBook;
  owned: string[];
  encounter?: string;
  selectEncounter: (id?: string) => void;
  beginner: string[];
  setBeginner: (items: string[]) => void;
  openArtifact: OpenArtifact;
  run: RunData; theme: Theme | undefined; progress: GuideProgress; anchor: (id: string) => string; change: (progress: GuideProgress) => void;
}
const sections = ['endings', 'encounters', 'basics', 'bosses'] as const;

export default function Guide(props: GuideProps) {
  const { run, section, switchSection, alignGuide } = props;
  useEffect(() => {
    if (section === 'endings') return;
    const frame = requestAnimationFrame(alignGuide);
    return () => cancelAnimationFrame(frame);
  }, [section, alignGuide]);
  const guide = run.guide;
  if (!guide) return <EndingList {...props} />;
  const id = 'is-guide-' + run.season;
  return <div className={`${planner.stack} ${styles.guide}`}>
    <Tabs id={id} label={T.tabs} className={styles.tabs} value={section} onChange={switchSection}
      options={sections.map(value => ({ value, label: T[value] }))} />
    {sections.map(value => <section {...tabPanelProps(id, value)} hidden={section !== value} key={value}>
      {section === value && (value === 'endings' ? <EndingList {...props} /> :
        <FieldGuidePanel {...props} guide={guide} />)}
    </section>)}
  </div>;
}

function EndingList({ run, theme, progress, change, anchor, openArtifact, route, owned, pin, visit }: GuideProps) {
  return <section className={planner.stack}>
    {!run.guide && <h2 className="section-title">{TEXT.guide}</h2>}
    <p className="hint">{run.season === 7 ? T.note : TEXT.guideNote}</p>
    {run.endings.map((ending, index) => {
      const { id, name, source, steps, stepItems, art } = ending;
      const { open, checked } = progress[id] ?? { open: false, checked: [] };
      const update = (show: boolean, completed: string[]) => change({ ...progress, [id]: { open: show, checked: completed } });
      const guide = endingGuides[id];
      const keys = getStepKeys(ending);
      const status = run.season === 7 ? routeStatus(ending, checked, owned) : undefined;
      const pinned = route?.ending.id === id;
      const count = status ? status.completed : checked.length;
      return <details id={anchor(id)} className={`panel ${styles.ending}`} key={id} open={open}>
        <summary onClick={event => { event.preventDefault(); update(!open, checked); }}>
          <span>0{index + 1}</span>{name}
          {pinned && <span className={styles.pinned}>{T.target}</span>}
          {!!count && <span>{count} / {status?.required.length ?? steps.length}</span>}
        </summary>
        {open && <div className={styles.route}>
          <div className={styles.aside}>
            {status && <button className="btn primary" onClick={() => pin(pinned ? undefined : id)}>{pinned ? T.unpin : T.pin}</button>}
            <Illustration ending={anchor(id)} art={art ?? guide?.art} theme={theme} name={name} />
            {source.startsWith('https://') && <a href={source} target="_blank" rel="noopener noreferrer">
              {TEXT.endingSource} <ExternalLinkIcon />
            </a>}
          </div>
          <ol>{steps.map((step, position) => {
            const key = keys[position];
            const detail = guide?.steps.length === steps.length ? guide.steps[position] : undefined;
            const items = stepItems?.length === steps.length ? stepItems[position] : detail?.items;
            const tracked = status?.steps[position];
            const encounter = run.guide && routeEncounter(run.guide.encounters, id, position);
            return <li key={key}>
              <label className="check">
                <input type="checkbox" checked={tracked?.done ?? checked.includes(key)} disabled={!!tracked?.conflict || tracked?.automatic}
                  onChange={event => update(true, event.target.checked ? [...checked, key] : checked.filter(value => value !== key))} />
                <span>{detail?.optional && <small>{TEXT.optional}</small>}{detail?.title ?? step}</span>
              </label>
              {tracked?.automatic && <strong className={styles.pinned}>{T.fromRun}</strong>}
              {tracked?.conflict && <strong className={styles.danger}>{run.artifacts.find(row => row.id === tracked.conflict?.id)?.name} · {T.conflict} {name}</strong>}
              {tracked?.manual && !!tracked.needed.length && !tracked.automatic && <strong className={styles.danger}>{T.missing}</strong>}
              {detail?.tip && <p>{detail.tip}</p>}
              {encounter && <button className={`btn ghost btn-sm ${styles.link}`} onClick={() => visit('encounters', encounter.id)}>{T.view} · {encounter.name.en}</button>}
              {!!items?.length && <RouteItems owned={owned} step={{ title: step, ...detail, items }} artifacts={run.artifacts} openArtifact={openArtifact} />}
            </li>;
          })}</ol>
        </div>}
      </details>;
    })}
  </section>;
}
