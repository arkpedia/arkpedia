import { useState } from 'react';
import Link from 'next/link';
import { SITE_EDITION } from '@/lib/edition/editions';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import { compactLoadouts, fitsLoadouts, loadoutLimit } from '@/lib/account/endfieldLoadouts';
import { BOARD_SAVE_EVENT } from '@/lib/tier-list/boardKeys';
import { siteHref } from '../lib/siteHref';
import ImportDialog from '@/components/account/ImportDialog';
import type { OperatorBuildProps } from '../lib/pageData';
import { calculateSkillEffects } from '../lib/skillEffects';
import type { HitMode } from './BuildSkills';
import { calculateBuild, skillRank, type BuildSkill, type Build } from '../lib/build';
import { number } from '../lib/gear';
import { loadoutKey, nameLimit, packLoadouts, unpackLoadouts, type Snapshot } from '../lib/savedLoadouts';
import { EquipmentArt } from './Gear';
import GameArt from './GameArt';
import styles from './Loadouts.module.css';

const text = {
  title: 'Loadouts', save: 'Save current', name: 'Loadout name', load: 'Load', compare: 'Compare',
  saved: 'Saved in this browser.', synced: 'Saved to your Arkpedia account.', pending: 'Saved in this browser. Sync pending.',
  enabled: 'Account sync is on.', login: 'Log in to sync', manage: 'Manage account sync', enable: 'Save settings and plans',
  compareHint: 'Compare builds for the same operator.',
  full: `Save up to ${loadoutLimit} loadouts within 48 KB. Remove a loadout to make room.`,
  gear: 'Apply gear only', remove: 'Delete', cancel: 'Cancel', confirm: 'Confirm delete',
  storage: 'Saved builds are unavailable. Check browser storage and try again.',
  stale: 'Loadouts changed elsewhere. Close and reopen to refresh.',
  duplicate: 'That name is already in use. Choose another name or update the saved build.',
  update: 'Update', replace: 'Replace with current build', stats: ['ATK', 'HP', 'DEF'],
  unavailable: 'Some loadouts need unavailable data. They remain saved.', other: 'Other operators', level: 'Lv', potential: 'P', none: 'No weapon',
};

// The legacy standalone export has no account provider.
function AccountStatus({ raw, close }: { raw: string | null; close: () => void }) {
  const { status, remote } = useCloudSync();
  if (status === 'ready' && remote?.personalSync) {
    const rows = compactLoadouts(JSON.parse(raw ?? '[]'));
    const confirmed = rows && JSON.stringify(rows) === JSON.stringify(remote.data[loadoutKey] ?? []);
    if (!confirmed) return <>{text.pending}</>;
    return <>{rows.length ? text.synced : text.enabled}</>;
  }
  const action = status === 'ready' ? text.enable : status === 'signed-out' ? text.login : text.manage;
  return <>{text.saved}{' '}
    {status !== 'loading' && status !== 'unavailable' && <Link href={siteHref('/account?settings=saving')} prefetch={false} onClick={close}>{action}</Link>}
  </>;
}

type Props = {
  page: OperatorBuildProps; build: Build; close: () => void;
  apply: (build: Build, gearOnly: boolean) => void; compare: (item: Snapshot | null) => void;
  comparison: Snapshot | null; skill?: BuildSkill; mode: HitMode;
};

export default function Loadouts({ page, build, apply, compare, comparison, close, skill, mode }: Props) {
  const [name, rename] = useState('');
  const [pending, confirm] = useState<{ item: Snapshot; action: 'remove' | 'update' } | null>(null);
  const [error, warn] = useState('');
  // This dialog mounts only after a click. Never overwrite an unreadable or concurrently edited list.
  const [store, setStore] = useState(() => {
    try {
      const raw = localStorage.getItem(loadoutKey);
      return { raw, ...unpackLoadouts(raw, page) };
    } catch { return null; }
  });
  const items = store?.items ?? [];
  const same = items.filter(item => item.build.operator === build.operator);
  const other = items.filter(item => item.build.operator !== build.operator);
  const current = page.operators.find(op => op.id === build.operator)!;
  const save = (next: Snapshot[]) => {
    if (!store) return false;
    try {
      if (localStorage.getItem(loadoutKey) !== store.raw) { warn(text.stale); return false; }
      const raw = next.length || store.unavailable.length ? packLoadouts(next, store.unavailable) : null;
      // Allow deletes even for older collections that exceed today's limit.
      if (raw && next.length >= items.length) {
        const rows = compactLoadouts(JSON.parse(raw));
        if (!rows) { warn(text.storage); return false; }
        if (!fitsLoadouts(rows)) { warn(text.full); return false; }
      }
      if (raw !== store.raw) {
        if (raw === null) localStorage.removeItem(loadoutKey);
        else localStorage.setItem(loadoutKey, raw);
        window.dispatchEvent(new Event(BOARD_SAVE_EVENT));
      }
      setStore({ ...store, raw, items: next });
      confirm(null);
      warn('');
      return true;
    } catch { warn(text.storage); return false; }
  };
  const edit = (item: Snapshot, action: 'remove' | 'update') => {
    const replacement = action === 'update' ? { name: item.name, build } : null;
    // Updating in place keeps the order stable and avoids syncing unchanged copies.
    const next = replacement ? items.map(entry => entry === item ? replacement : entry) : items.filter(entry => entry !== item);
    if (save(next) && comparison?.name === item.name) compare(replacement);
  };
  const row = (item: Snapshot) => {
    const saved = item.build;
    const operator = page.operators.find(op => op.id === saved.operator)!;
    const weapon = page.weapons.find(w => w.id === saved.weapon);
    const editing = pending?.item === item;
    const local = operator.id === current.id;
    const result = calculateBuild(page.data, saved);
    const rank = skill && local ? saved.skillRanks[operator.skills.indexOf(skill)] : 0;
    const preview = skill && rank ? calculateSkillEffects(skill.id, skillRank(skill, rank), result, operator.element, mode)
      .find(effect => effect.kind !== 'rank') : null;
    return <section key={item.name} className={styles.entry} aria-label={item.name}>
      <div className={styles.head}>
        <GameArt src={operator.image} alt="" width={38} height={48} />
        <div><strong>{item.name}</strong><small>{operator.name} · {text.level} {saved.level} · {text.potential}{saved.potential} · {weapon?.name ?? text.none}</small></div>
        <div className={styles.gear}>
          {saved.gear.map(({ id }, i) => {
            const piece = page.data.gear.find(g => g.id === id);
            return piece && <span key={i} title={piece.name}><EquipmentArt src={piece.image} size={36} /></span>;
          })}
        </div>
      </div>
      <div className={styles.values}>{text.stats.map((stat, i) =>
        <span key={stat}>{stat} <b>{number(Math.floor(result.stats[i].value))}</b></span>)}
        {preview && <span>{skill?.name} · {preview.label} <b>{preview.value}</b></span>}
      </div>
      <div className={styles.actions}>
        {editing ? <>
          <button type="button" className="primary btn-sm" onClick={() => edit(item, pending.action)}>
            {pending.action === 'remove' ? text.confirm : text.replace}</button>
          <button type="button" className="ghost btn-sm" onClick={() => confirm(null)}>{text.cancel}</button>
        </> : <>
          <button type="button" className="ghost btn-sm" onClick={() => apply(saved, false)}>{text.load}</button>
          {local && <button type="button" className="filter-chip" aria-pressed={comparison?.name === item.name}
            onClick={() => { compare(item); close(); }}>{text.compare}</button>}
          {saved.gear.some(slot => slot.id) && <button type="button" className="ghost btn-sm"
            onClick={() => apply(saved, true)}>{text.gear}</button>}
          {local && <button type="button" className="btn-bare" onClick={() => confirm({ item, action: 'update' })}>{text.update}</button>}
          <button type="button" className="btn-bare" onClick={() => confirm({ item, action: 'remove' })}>{text.remove}</button>
        </>}
      </div>
    </section>;
  };
  return <ImportDialog title={text.title} className={styles.dialog} onClose={close}>
    <form className={styles.save} onSubmit={event => {
      event.preventDefault();
      const clean = name.trim();
      if (!clean) return;
      if (items.some(entry => entry.name.toLowerCase() === clean.toLowerCase())) { warn(text.duplicate); return; }
      if (save([{ name: clean, build }, ...items])) rename('');
    }}>
      <input type="text" className="text-input" aria-label={text.name} maxLength={nameLimit} value={name} placeholder={text.name}
        onChange={e => { rename(e.target.value); warn(''); }} />
      <button className="primary" type="submit" disabled={!store || !name.trim()}>{text.save}</button>
    </form>
    {!store || error ? <p role="alert">{error || text.storage}</p> : <small role="status">
      {SITE_EDITION === 'endfield' ? text.saved : <AccountStatus raw={store.raw} close={close} />} {text.compareHint}
    </small>}
    {!!store?.unavailable.length && <small>{text.unavailable}</small>}
    {same.map(row)}
    {!!other.length && <details className={styles.others} open={!same.length || undefined}>
      <summary>{text.other}</summary>{other.map(row)}
    </details>}
  </ImportDialog>;
}
