import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import type { RunData } from '@/lib/is-planner/runTypes';
import type { GuideProgress } from '@/lib/is-planner/session';
import { TEXT } from './strings';
import styles from './Planner.module.css';

export function Guide({ run, progress, change }: {
  run: RunData; progress: GuideProgress; change: (progress: GuideProgress) => void;
}) {
  return <section className={styles.stack}>
    <h2 className="section-title">{TEXT.guide}</h2>
    <p className="hint">{TEXT.guideNote}</p>
    {run.endings.map(({ id, name, source, steps }, index) => {
      const { open, checked } = progress[id] ?? { open: false, checked: [] };
      const update = (show: boolean, completed: string[]) => change({ ...progress, [id]: { open: show, checked: completed } });
      return <details className={`panel ${styles.ending}`} key={id} open={open}>
        <summary onClick={event => { event.preventDefault(); update(!open, checked); }}>
          <span>0{index + 1}</span>{name}
          {!!checked.length && <span>{checked.length} / {steps.length}</span>}
        </summary>
        {open && <>
          <ol>{steps.map(step => <li key={step}>
            <label className="check">
              <input type="checkbox" checked={checked.includes(step)}
                onChange={event => update(true, event.target.checked ? [...checked, step] : checked.filter(value => value !== step))} />
              <span>{step}</span>
            </label>
          </li>)}</ol>
          {source.startsWith('https://') && <a className="btn ghost" href={source} target="_blank" rel="noopener noreferrer">
            {TEXT.endingSource} <ExternalLinkIcon />
          </a>}
        </>}
      </details>;
    })}
  </section>;
}
