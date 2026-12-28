import { useState } from 'react';
import SearchInput from '@/components/ui/SearchInput';
import { Encounters } from './FieldGuidePanel';
import { floorName, nodePriorities, routeEncounter } from '@/lib/is-planner/guide';
import { missingRoles } from '@/lib/is-planner/squad';
import type { AdviceProps } from './OfferComparison';
import css from './FloorMap.module.css';

export function RunGuide({ inventory, draft, floor, route, guide, tab }: AdviceProps & {
  tab: 'Encounters' | 'Bosses' | 'Routes';
}) {
  const [query, search] = useState('');
  const [scene, choose] = useState<string>();
  const [detail, inspect] = useState<string>();
  const [all, expand] = useState(false);
  const book = inventory.advice;
  if (!book) return null;
  const { endings, operations, setEnding } = book;
  const current = draft?.current;
  const node = current == null ? undefined : draft?.nodes[current];
  const next = route?.next && routeEncounter(guide.encounters, route.ending.id, route.next.index);
  const here = guide.encounters.filter(row => row.nodeId && row.nodeId === node);
  const item = inventory.artifacts.find(row => row.id === detail);
  const ending = route?.ending;
  if (tab === 'Encounters') return <>
    {!scene && <div className={css.row}>
      {[...new Set([next, ...here])].map(row => row && <button className="btn btn-sm" key={row.id}
        onClick={() => choose(row.id)}>{row === next ? 'Next objective' : 'Current node'} · {row.name.en}</button>)}
    </div>}
    {scene && item && <div className={css.offer}><strong>{item.name}</strong><p>{item.description}</p></div>}
    <Encounters guide={guide} route={route} run={{ artifacts: inventory.artifacts, endings }}
      encounter={scene} selectEncounter={id => { inspect(undefined); choose(id); }} owned={inventory.owned}
      openArtifact={inspect} visit={(_, id) => { if (id) setEnding(id); }} alignGuide={() => undefined} />
  </>;
  if (tab === 'Routes') return <>
    <strong>Ending plan</strong>
    <p className="hint">Select an ending to update the map and highlight relevant choices.</p>
    {endings.map(entry => <details key={entry.id} className={css.offer} open={entry.id === ending?.id}>
      <summary>{entry.name}{entry.id === ending?.id && ' · ' + route?.completed + '/' + route?.required.length}</summary>
      <ol>{entry.steps.map((text, i) => <li key={i} className={entry.id === ending?.id && route?.steps[i].done ? css.relevant : ''}>
        {entry.id === ending?.id && route?.steps[i].done && '✓ '}{text}</li>)}</ol>
      <button className="btn btn-sm" onClick={() => setEnding(entry.id === ending?.id ? '' : entry.id)}>
        {entry.id === ending?.id ? 'Clear target' : 'Plan for ' + entry.name}
      </button>
    </details>)}
    <strong>Node priorities · Floor {floor}</strong>
    {nodePriorities(guide, ending?.id).filter(({ node: row, rank }) => rank || node === row.id ||
      Object.values(draft?.nodes ?? {}).includes(row.id)).map(({ node: row, rank }) =>
      <div key={row.id} className={css.offer}>
        <strong>{row.name.en}{node === row.id && ' · Here'}</strong>
        {rank > 0 && <span className={css.relevant}>{ending?.name}</span>}
        <p>{row.tip}</p>
      </div>)}
    {guide.beginner.map(row => <div key={row.title}><strong>{row.title}</strong><p>{row.tip}</p></div>)}
  </>;
  const gaps = missingRoles(inventory.operators ?? [], inventory.recruited ?? []);
  const label = floorName(guide, floor);
  const term = query.trim().toLowerCase();
  const stages = operations.filter(op => {
    if (term) return [op.name, ...op.threats].join(' ').toLowerCase().includes(term);
    const boss = guide.bosses.find(row => row.stageId === op.id);
    if (!boss || all) return !!boss;
    if (floor <= 3) return !boss.endingId;
    if (floor === 6) return op.floors.includes(label);
    if (!ending) return op.floors.includes('5');
    // Reconcile still passes through the Floor 5 fight on the way to Bestia.
    return boss.endingId === ending.id ||
      (ending.id === 'ro6_ending_3' && boss.endingId === 'ro6_ending_1');
  });
  return <>
    <strong>Battle preparation · Floor {label}</strong>
    {gaps.length > 0 && <p>Check your squad for {gaps.map(row => row.need.toLowerCase()).join(', ')}.</p>}
    <details className={css.offer}>
      <summary>Wang · Stone placement</summary>
      <p>Place Wang where his range covers a busy lane. Link stones along the approach and leave room for enemies to step onto active stones before they reach your blocker.</p>
      <p>Use Power Play to slow a priority target. With Wall of Stars, align links along the wave so the parallel strikes hit multiple enemies. With All-Dominating Fight active, place stones under enemies in his expanded range and watch the ammo counter.</p>
    </details>
    <SearchInput label="Find a battle or boss" placeholder="Find a battle or boss" value={query} onChange={search} />
    {!term && <button className="btn ghost btn-sm" onClick={() => expand(!all)}>{all ? 'Recommended bosses' : 'Show all bosses'}</button>}
    {!stages.length && <p>No matching battle. Try a shorter name.</p>}
    {stages.map(op => {
      const boss = guide.bosses.find(row => row.stageId === op.id);
      const target = endings.find(entry => entry.id === boss?.endingId);
      return <div key={op.id} className={css.offer}>
        <strong>{op.name}</strong>
        <span className={css.relevant}>{op.kind} · {op.floors.join(' / ')}{target && ' · ' + target.name}</span>
        {boss && <p>{boss.tip}</p>}
        {!!op.threats.length && <p>{op.threats.join(', ')}</p>}
        {op.description && <details><summary>Stage details</summary><p>{op.description}</p></details>}
      </div>;
    })}
  </>;
}
