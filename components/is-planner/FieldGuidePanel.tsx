import { useRef, useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { nodePriorities, routePriority, searchEncounters, type FieldGuide, type GuideSection, type Localized, type RouteStatus } from '@/lib/is-planner/guide';
import type { RunData } from '@/lib/is-planner/runTypes';
import type { Stage, StageBook } from '@/lib/is-planner/stageTypes';
import { GUIDE as T } from './guideStrings';
import { TEXT } from './strings';
import css from './FieldGuidePanel.module.css';

interface Props {
  guide: FieldGuide;
  alignGuide: () => void;
  section: GuideSection;
  route?: RouteStatus;
  book: StageBook;
  run: RunData;
  owned: string[];
  openArtifact: (id: string) => void;
  openStage: (stage: Stage) => void;
  visit: (section: GuideSection, id?: string) => void;
  encounter?: string;
  selectEncounter: (id?: string) => void;
  beginner: string[];
  setBeginner: (items: string[]) => void;
}

function Art({ src, wide = false }: { src?: string; wide?: boolean }) {
  const [failed, fail] = useState<string>();
  return src && src !== failed ? <ContentImg className={wide ? css.wide : css.icon}
    src={src} alt="" width={wide ? 320 : 48} height={wide ? 180 : 48} onError={() => fail(src)} /> : null;
}

function Basics({ guide, route, beginner, setBeginner, visit }: Props) {
  const nodes = nodePriorities(guide, route?.ending.id);
  return <div className={css.columns}>
    <section>
      <h2 className="section-title">{T.basics}</h2>
      {guide.beginner.map(({title, tip}) => <label className={`check ${css.task}`} key={title}>
        <input type="checkbox" checked={beginner.includes(title)}
          onChange={event => setBeginner(event.target.checked ? [...beginner, title] : beginner.filter(item => item !== title))} />
        <span><strong>{title}</strong>{tip}</span>
      </label>)}
    </section>
    <section>
      <h2 className="section-title">{T.priority}</h2>
      <div className={css.nodes}>
        {nodes.map(({ node, scene, rank }) => <div key={node.id} className={css.node}>
            <Art src={node.icon} />
            <div><strong>{node.name.en}</strong>
              {rank > 0 && <span className={css.flag}>{route?.ending.name}</span>}
              <p>{node.tip}</p>
              {scene && <button className="btn ghost btn-sm" onClick={() => visit('encounters', scene.id)}>{scene.name.en} ↗</button>}
            </div>
          </div>)}
      </div>
    </section>
  </div>;
}

function Bosses({ guide, route, run, book, openStage, visit }: Props) {
  const rows = (final: boolean) => <div className={css.bosses}>
    {guide.bosses.filter(row => !!row.endingId === final).map(row => {
      const stage = book.stages.find(entry => entry.id === row.stageId);
      if (!stage) return null;
      const ending = run.endings.find(entry => entry.id === row.endingId);
      const boss = stage.variants[0].enemies.find(enemy => enemy.rank === 'Boss');
      return <article className={css.boss} key={stage.id}>
        <div className={css.row}>
          <Art src={boss?.icon ?? row.icon} />
          <div><strong>{boss?.name ?? stage.name}</strong><p>{stage.name}</p></div>
        </div>
        <p>{row.tip}</p>
        <div className={css.row}>
          <button className="btn btn-sm" onClick={() => openStage(stage)}>{T.detailsLabel} ↗</button>
          {ending && <button className="btn ghost btn-sm" aria-pressed={route?.ending.id === ending.id}
            onClick={() => visit('endings', ending.id)}>{ending.name}</button>}
        </div>
      </article>;
    })}
  </div>;
  return <div className={css.bossPanel}>
    <details className={css.final}>
      <summary>{T.final} · {TEXT.spoiler}</summary>
      {rows(true)}
    </details>
    <h2 className="section-title">{T.middle}</h2>
    {rows(false)}
  </div>;
}

const languages = [{ value: 'en', label: 'EN' }, { value: 'jp', label: 'JP' }, { value: 'kr', label: 'KR' }] as const;
const langCode = { en: 'en', jp: 'ja', kr: 'ko' };

export function Encounters({ guide, route, run, openArtifact, owned, visit, encounter, selectEncounter, alignGuide }: Pick<Props,
  'guide' | 'route' | 'openArtifact' | 'owned' | 'visit' | 'encounter' | 'selectEncounter' | 'alignGuide'> & {
    run: { endings: Pick<RunData['endings'][number], 'id' | 'name'>[]; artifacts: Pick<RunData['artifacts'][number], 'id' | 'name' | 'icon'>[] };
  }) {
  const previous = useRef<number | undefined>(undefined);
  const gallery = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  function choose(id: string) {
    previous.current = window.scrollY;
    selectEncounter(id);
    requestAnimationFrame(() => {
      alignGuide();
      back.current?.focus({ preventScroll: true });
    });
  }
  function returnToList() {
    selectEncounter(undefined);
    requestAnimationFrame(() => {
      if (previous.current == null) alignGuide();
      else window.scrollTo({ top: previous.current, behavior: 'instant' });
      gallery.current?.querySelectorAll('button')[rows.findIndex(row => row.id === encounter)]?.focus({ preventScroll: true });
    });
  }
  const [query, search] = useState('');
  const [lang, language] = useState<keyof Localized>('en');
  const [filtered, filter] = useState(false);
  const priority = (row: FieldGuide['encounters'][number]) => routePriority(row, route?.ending.id);
  const rows = searchEncounters(guide.encounters, query).filter(row => !filtered || priority(row) !== 0)
    .sort((a, b) => priority(b) - priority(a));
  const current = rows.find(row => row.id === encounter);
  const node = guide.nodes.find(entry => entry.id === current?.nodeId);
  const label = (text: Localized) => text[lang] || text.en;
  return <div className={css.events}>
    <div className={css.row}>
      <SearchInput className={css.search} label={T.search} placeholder={T.prompt} value={query} onChange={value => {
        search(value); selectEncounter(undefined);
      }} />
      <SegmentedControl label={T.language} options={languages} value={lang} onChange={language} />
      {route && <button className="btn btn-sm" aria-pressed={filtered} onClick={() => {
        filter(!filtered); selectEncounter(undefined);
      }}>{route.ending.name}</button>}
    </div>
    {current ? <div className={css.decision}>
      <div className={css.overview}>
        <button ref={back} className="btn ghost btn-sm" onClick={returnToList}>← {T.all}</button>
        <Art src={current.art} wide />
        <h2 className="entity-title" lang={langCode[lang]}>{label(current.name)}</h2>
        {node && <div className={css.row}><Art src={node.icon} /><p lang={langCode[lang]}>{label(node.name)}</p></div>}
        {current.description?.en && <details><summary>{T.details}</summary><p lang={langCode[lang]}>{label(current.description)}</p></details>}
      </div>
      <div>
        <p className="hint">{T.availability}</p>
        {current.choices.map(choice => <div key={choice.id} className={css.choice}>
          <strong lang={langCode[lang]}>{label(choice.title)}</strong>
          {choice.availability && <small className={css.flag}>{choice.availability === 'conditional' ? T.conditional : T.follow}</small>}
          {choice.requirement && <p>{T.requirement} · <span lang={langCode[lang]}>{label(choice.requirement)}</span></p>}
          {choice.cost && <p className={css.cost}>{T.cost} · <span lang={langCode[lang]}>{label(choice.cost)}</span></p>}
          {choice.outcome && <p lang={langCode[lang]}>{label(choice.outcome)}</p>}
          <div className={css.row}>
            {choice.routes?.map(edge => {
              const ending = run.endings.find(entry => entry.id === edge.endingId);
              const kind = { avoid: TEXT.avoid, alternative: T.alternativeRoute, required: T.needed, optional: T.optional }[edge.kind];
              return ending && <button className="btn ghost btn-sm" key={ending.id} data-avoid={edge.kind === 'avoid' || undefined}
                aria-pressed={route?.ending.id === ending.id} onClick={() => visit('endings', ending.id)}>
                {kind} · {ending.name}</button>;
            })}
            {choice.artifactIds?.map(id => {
              const item = run.artifacts.find(artifact => artifact.id === id);
              return item && <button className="btn ghost btn-sm" key={id} onClick={() => openArtifact(id)}>
                {item.icon && <ContentImg src={item.icon} alt="" width={28} height={28} />}
                {item.name}{owned.includes(id) && ' ✓'}
              </button>;
            })}
          </div>
        </div>)}
      </div>
    </div> : <div className={css.grid} ref={gallery}>
      {!rows.length && <p role="status">{T.noMatch}</p>}
      {rows.map(row => <button className={`btn-bare ${css.tile}`} key={row.id} onClick={() => choose(row.id)}>
        {row.art && <Art src={row.art} wide />}
        <span lang={langCode[lang]}>{label(row.name)}</span>
        {priority(row) !== 0 && <small className={css.flag} data-risk={priority(row) < 0 || undefined}>{priority(row) < 0 && T.risk + ' · '}{route?.ending.name}</small>}
      </button>)}
    </div>}
  </div>;
}

export function FieldGuidePanel(props: Props) {
  if (props.section === 'basics') return <Basics {...props} />;
  if (props.section === 'bosses') return <Bosses {...props} />;
  return <Encounters {...props} />;
}
