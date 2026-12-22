import { useState } from 'react';
import Link from 'next/link';
import Image from '@/components/content/ContentImage';
import SearchInput from '@/components/ui/SearchInput';
import type { OperationBoard, OperationMap } from '@/lib/stages/raOperations';
import { stageHref } from '@/lib/stages/stageLinks';
import { matchesSearch } from '@/lib/search/searchNormalize';
import { useStageText } from './useStageText';
import styles from './RaOperations.module.css';

const terrain: Record<string, string> = {
  tile_grass: '#639c71', tile_richfd: '#c5a465', tile_road: '#99aaa7', tile_wall: '#73879b',
  tile_hole: '#15222e', tile_forbidden: '#25333d', tile_empty: '#15222e', tile_fence_bound: '#887967',
  tile_xbdpsea: '#3c789f', tile_start: '#d35b4b', tile_flystart: '#d35b4b',
};

function Preview({ map }: { map: OperationMap }) {
  if (map.art) return <Image src={map.art} width={84} height={84} alt="" />;
  const paths = new Map<string, string>();
  map.tiles.forEach((row, y) => row.forEach((key, x) => {
    const color = terrain[key] ?? '#52636c';
    paths.set(color, (paths.get(color) ?? '') + `M${x} ${y}h1v1h-1Z`);
  }));
  return <svg aria-hidden="true" viewBox={`0 0 ${map.tiles[0].length} ${map.tiles.length}`}>
    {[...paths].map(([color, d]) => <path key={color} d={d} fill={color} stroke="#24323d" strokeWidth=".045" />)}
  </svg>;
}

export default function RaOperations({ board }: { board: OperationBoard }) {
  const { t } = useStageText();
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string[]>([]);
  const search = query.trim();
  const stages = board.stages.filter(stage => !search || [stage.code, stage.name, stage.zone, ...stage.slots]
    .some(value => value && matchesSearch(value, search)));
  return <>
    <div className="stage-mode-searchrow">
      <SearchInput className="stage-mode-search" label={t('content.search')} placeholder={t('ra.search')}
        value={query} onChange={setQuery} />
    </div>
    <p className="hint">{t('ra.openMap')}</p>
    {!stages.length && <p className="hint">{t('content.none')}</p>}
    <div className={styles.operations}>
      {stages.map(stage => {
        const open = !!search || expanded.includes(stage.id);
        // Only trim complete blank border rows, retaining the formation's columns and interior gaps.
        const slots = stage.pool ? stage.slots : stage.slots.slice(
          Math.floor(stage.slots.findIndex(Boolean) / 3) * 3,
          Math.ceil((stage.slots.findLastIndex(Boolean) + 1) / 3) * 3,
        );
        const maps = <div className={stage.pool ? styles.pool : styles.layout}>
          {slots.map((key, index) => key ?
            <Link prefetch={false} key={index} href={stageHref(board.maps[key].slug, false)}
              aria-label={`${stage.code} · ${stage.name} · ${key}`} title={key}>
              <Preview map={board.maps[key]} />
              <span>{key}</span>
            </Link> : <span key={index} />)}
        </div>;
        return <section key={stage.id} className={styles.operation}>
          <span className="hint">{stage.zone}</span>
          <h3><span>{stage.code}</span> {stage.name}</h3>
          {stage.pool ? stage.slots.length ?
            <details open={open} onToggle={event => {
              if (search) return;
              const show = event.currentTarget.open;
              setExpanded(ids => show ? [...new Set([...ids, stage.id])] : ids.filter(id => id !== stage.id));
            }}><summary>{t('ra.pool')}</summary>{open && maps}</details> :
            <p className="hint">{t('ra.poolUnknown')}</p> : maps}
          {stage.description && <details>
            <summary>{t('ra.briefing')}</summary>
            <p>{stage.description}</p>
          </details>}
        </section>;
      })}
    </div>
  </>;
}
