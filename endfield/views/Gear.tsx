import { usePageVisibility } from '@/lib/page-visibility/usePageVisibility';
import Link from 'next/link';
import { useState } from 'react';
import PageHeader from '@/components/ui/PageHeader';
import PageMeta from '@/components/layout/PageMeta';
import ImportDialog from '@/components/account/ImportDialog';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import type { Equipment } from '../lib/pageData';
import { defaults } from '../lib/gear';
import type { Gear, GearSet } from '../lib/build';
import { siteHref } from '../lib/siteHref';
import { Artifice, GearBrowser, GearName } from '../components/Gear';
import styles from '../components/Gear.module.css';

const initial = { ...defaults, item: '' };
const text = {
  title: 'Gear', eyebrow: 'Endfield Industries // Equipment', simulator: 'Operator build simulator',
  description: 'Find Endfield gear by slot, set, attributes and bonus effect. Preview artificing and compare equipment stats.',
  equip: 'Try in simulator', artifice: 'Artificing', stats: 'Stats', pieces: 'pieces',
};

function Preview({ item, set, close }: { item: Gear; set?: GearSet; close: () => void }) {
  const buildListed = usePageVisibility().includes('endfield-operator-build');
  const [ranks, setRanks] = useState(item.stats.map(() => 0));
  const gear = [item.id, ...ranks].join('~');
  return <ImportDialog title={text.title} onClose={close}>
    <div className={styles.preview}>
      <GearName item={item} set={set} />
      <h3 className="section-title">{item.stats.some(s => s.values.length > 1) ? text.artifice : text.stats}</h3>
      <Artifice item={item} ranks={ranks} change={setRanks} />
      {set && <div><h3 className="section-title">{set.name} · {set.count} {text.pieces}</h3><p>{set.description}</p></div>}
      {buildListed && <Link className="primary" href={siteHref('/operator-build?piece=' + encodeURIComponent(gear))} prefetch={false}>{text.equip}</Link>}
    </div>
  </ImportDialog>;
}

export default function GearPage(data: Equipment) {
  const [{ item, ...filters }, update] = useQueryRecord(initial);
  const buildListed = usePageVisibility().includes('endfield-operator-build');
  const current = data.gear.find(piece => piece.id === item);
  return <>
    <PageMeta title={text.title} path="/endfield/gear" description={text.description} />
    <PageHeader slim compact eyebrow={text.eyebrow} title={text.title}
      actions={buildListed && <Link className="ghost" prefetch={false} href={siteHref('/operator-build')}>{text.simulator}</Link>} />
    <main id="main">
      <GearBrowser filters={filters} data={data} update={update} pick={piece => update({ item: piece.id })} />
      {current && <Preview key={item} item={current} set={data.sets.find(set => set.id === current.set)} close={() => update({ item: '' })} />}
    </main>
  </>;
}
