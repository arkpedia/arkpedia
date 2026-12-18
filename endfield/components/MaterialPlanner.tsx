import { useEffect, useEffectEvent, useState } from 'react';
import Link from 'next/link';
import { MATERIAL_RESTORED_EVENT, materialKey } from '@/lib/account/endfieldMaterials';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import { fingerprint } from '@/lib/cloud-account/data';
import { SITE_EDITION } from '@/lib/edition/editions';
import { siteHref } from '../lib/siteHref';
import ImportDialog from '@/components/account/ImportDialog';
import NumberInput from '@/components/ui/NumberInput';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import type { OperatorBuildProps } from '../lib/pageData';
import { promotionStage, type Build } from '../lib/build';
import { materialPlan, requiredPromotion, type MaterialKey, type MaterialRanges, type LevelCost } from '../lib/materialCosts';
import { readMaterialRanges, saveMaterialRanges, type MaterialEdits, type RangeLimits } from '../lib/savedMaterialRanges';
import { number } from '../lib/gear';
import { skillLabels } from './useOperatorSections';
import { EquipmentArt } from './Gear';
import GameArt from './GameArt';
import { BuildIcon } from './BuildIcon';
import { SkillIcon } from './GameIcon';
import MaterialExport from './MaterialExport';
import styles from './MaterialPlanner.module.css';

const text = {
  edit: 'Edit targets', hide: 'Hide targets', base: 'Base skills', talents: 'Talents', planOnly: 'Materials only',
  saved: 'Ranges saved on this device', unsaved: 'Browser storage unavailable. Changes won’t persist.',
  synced: 'Ranges saved to your Arkpedia account', pending: 'Saved locally · Sync pending',
  login: 'Log in to sync', manage: 'Manage sync', enable: 'Enable sync',
  defaults: 'Untouched targets follow your build.', incomplete: 'Only valid ranges are saved.', clear: 'Clear saved ranges for this operator and equipped weapon',
  maxRank: (max: number) => 'Max rank ' + max, free: 'Rank 1 free',
  title: 'Level-up materials', level: 'Operator level', nodes: 'Attribute nodes', weapon: 'Weapon level', gear: 'No weapon equipped',
  current: 'Current', target: 'Target', include: 'Include', reset: 'Reset', max: 'Max all', apply: 'Apply targets',
  upgrades: 'Upgrades', views: 'Material view', total: 'Total', separate: 'By upgrade', both: 'Both', exp: 'EXP',
  assumptions: 'Starts at zero EXP before promotion, Outfitting or tuning at each cap. Uses Advanced EXP items and Arms INSP Sets, including refunded weapon EXP.',
  missing: 'Costs unavailable for', legacy: 'Only operator level costs are available in this data version.',
  invalid: 'Targets cannot be below current values.', empty: 'Choose an upgrade and raise its target to see the materials needed.',
  nodeLimit: (max: number) => 'This level allows up to ' + max + ' attribute nodes. Adjust the targets before applying.',
  requirement: (stage: number) => 'These upgrades require Promotion ' + stage + '. Include any missing promotions in the operator level range.',
};
const views = (['total', 'separate', 'both'] as const).map(value => ({ value, label: text[value] }));
type View = (typeof views)[number]['value'];
type Props = {
  data: OperatorBuildProps['data']; operator: OperatorBuildProps['operators'][number];
  weapon?: OperatorBuildProps['weapons'][number]; build: Build; close: () => void;
  apply: (change: Partial<Build>) => void;
};

const isBase = (key: MaterialKey) => key === 'base1' || key === 'base2';
const isTalent = (key: MaterialKey) => key === 'talent1' || key === 'talent2';
const planningOnly = (key: MaterialKey) => isBase(key) || isTalent(key);

type Choice = RangeLimits & { label: string; target: number; name?: string; icon?: string; hint?: string; group?: string };

function SaveStatus({ operator, snapshot, edited, close }: {
  operator: string; snapshot?: Record<string, number>; edited: boolean; close: () => void;
}) {
  const { status, remote } = useCloudSync();
  if (status === 'ready' && remote?.personalSync) {
    const plans = remote.data[materialKey] as Record<string, Record<string, number>> | undefined;
    if (fingerprint(plans?.[operator] ?? {}) !== fingerprint(snapshot ?? {})) return <>{text.pending}</>;
    return <>{edited ? text.synced : text.defaults}</>;
  }
  if (!edited) return <>{text.defaults}</>;
  const action = status === 'ready' ? text.enable : status === 'signed-out' ? text.login : text.manage;
  return <><span>{text.saved}</span>{' '}
    {status !== 'loading' && status !== 'unavailable' && <Link href={siteHref('/account?settings=saving')} prefetch={false} onClick={close}>{action}</Link>}
  </>;
}

function Materials({ items }: { items: LevelCost[] }) {
  return <ul className={styles.items}>{items.map(item => <li key={item.id}>
    <EquipmentArt src={item.image} size={42} />
    <span>{item.name}{!!item.exp && <small>{number(item.exp)} {text.exp}</small>}</span>
    <b>{number(item.amount)}</b>
  </li>)}</ul>;
}

export default function MaterialPlanner({ data, operator, weapon, build, close, apply }: Props) {
  const [mode, setMode] = useState<View>('total');
  const base = data.upgrades?.baseSkills?.[operator.id];
  const talents = data.upgrades?.talents?.[operator.id];
  const weaponId = weapon?.id ?? '';
  const choices: Choice[] = [
    { key: 'level', label: text.level, name: operator.name, icon: operator.image, min: 1, max: data.operators[operator.id].levels.length, target: build.level },
    { key: 'weapon', label: text.weapon, hint: weapon?.name ?? text.gear, icon: weapon?.image, min: 1, max: weapon?.maxLevel ?? 0, target: build.weaponLevel },
    { key: 'nodes', label: text.nodes, min: 0, max: 4, target: build.nodes },
    ...operator.skills.map(({ kind, name, id, icon, ranks }, i) =>
      ({ key: kind, label: skillLabels[kind], name, icon: icon ? '/endfield/skill/' + id + '.webp' : undefined, min: 1, max: ranks.length, target: build.skillRanks[i] })),
  ];
  for (const key of ['talent1', 'talent2'] as const) {
    const talent = talents?.[key];
    if (!talent) continue;
    const max = talent.ranks.length;
    choices.push({ key, label: talent.name, icon: talent.image, min: talent.min, max, target: talent.min,
      group: key === 'talent1' ? text.talents : undefined, hint: talent.min ? text.free + ' · ' + text.maxRank(max) : text.maxRank(max) });
  }
  for (const key of ['base1', 'base2'] as const) {
    const skill = base?.[key];
    if (!skill) continue;
    choices.push({ key, label: skill.name, icon: skill.image, min: 0, max: skill.ranks.length, target: 0,
      group: key === 'base1' ? text.base : undefined, hint: skill.ranks.map((rank, i) => (i + 1) + ' ' + rank).join(' · ') });
  }
  const available = choices.filter(({ key, max }) => max && (data.upgrades || key === 'level'));
  // The dialog only mounts after a click. A changed operator or weapon remounts it with the right saved ranges.
  const [{ edits, unavailable, snapshot }, setStore] = useState(() => readMaterialRanges(operator.id, weaponId, available));
  const reload = useEffectEvent(() => {
    const next = readMaterialRanges(operator.id, weaponId, available);
    if (next.unavailable !== unavailable || fingerprint(next.snapshot ?? {}) !== fingerprint(snapshot ?? {})) setStore(next);
  });
  useEffect(() => {
    const storage = (event: StorageEvent) => { if (!event.key || event.key === materialKey) reload(); };
    window.addEventListener('storage', storage);
    window.addEventListener(MATERIAL_RESTORED_EVENT, reload);
    return () => {
      window.removeEventListener('storage', storage);
      window.removeEventListener(MATERIAL_RESTORED_EVENT, reload);
    };
  }, []);
  function update(patch: MaterialEdits | null) {
    const saved = saveMaterialRanges(operator.id, weaponId, available, patch);
    setStore({ edits: patch ? { ...edits, ...patch } : {}, ...saved });
  }
  const [expanded, setExpanded] = useState(false);
  const values = Object.fromEntries(choices.map(({ key, min, target }) =>
    [key, edits[key] ?? { from: min, to: target }])) as Required<MaterialRanges>;
  const [excluded, exclude] = useState<MaterialKey[]>([]);
  const ranges = { ...values };
  for (const { key, max } of choices) {
    if (!max || excluded.includes(key) || (!data.upgrades && key !== 'level')) ranges[key] = { from: 0, to: 0 };
  }
  const saveNote = unavailable ? text.unsaved
    : choices.some(({ key }) => values[key].from > values[key].to) ? text.incomplete
      : SITE_EDITION === 'endfield' ? Object.keys(edits).length ? text.saved : text.defaults
        : <SaveStatus operator={operator.id} snapshot={snapshot} edited={!!Object.keys(edits).length} close={close} />;
  const invalid = choices.some(({ key }) => ranges[key].from > ranges[key].to);
  const plan = materialPlan(data, operator.id, weaponId, ranges);
  const groups = choices.flatMap(({ key, label, icon }) => {
    const line = plan.groups.find(g => g.key === key);
    const { from, to } = ranges[key];
    return line ? [{ ...line, label, icon, range: from + ' → ' + to }] : [];
  });
  const missing = choices.filter(row => plan.missing.includes(row.key));
  const needed = Math.max(0, ...choices.map(({ key }) => {
    const { from, to } = ranges[key];
    if (to <= from || key === 'level' || key === 'weapon' || key === 'nodes') return 0;
    if (isTalent(key)) return talents?.[key]?.promotions[to - 1] ?? 0;
    if (isBase(key)) return base?.[key]?.promotions[to - 1] ?? 0;
    return requiredPromotion(data, to);
  }));
  const blocked = invalid || missing.length > 0;
  const showTargets = expanded || blocked;
  const active = (key: MaterialKey) => !excluded.includes(key) && (key === 'level' || !!data.upgrades);
  const level = active('level') ? values.level.to : build.level;
  const nodes = active('nodes') ? values.nodes.to : build.nodes;
  const stage = promotionStage(level);
  const warning = invalid ? text.invalid
    : missing.length ? text.missing + ' ' + missing.map(row => row.label).join(', ')
      : nodes > stage ? text.nodeLimit(stage) : '';
  const commit = () => {
    apply({ level, nodes,
      weaponLevel: weapon && active('weapon') ? values.weapon.to : build.weaponLevel,
      skillRanks: operator.skills.map(({ kind, ranks }, i) => active(kind) && ranks.length ? values[kind].to : build.skillRanks[i]) });
  };
  function maximize() {
    const next: MaterialEdits = {};
    for (const { key, max } of available) next[key] = { ...values[key], to: max };
    update(next);
  }

  return <ImportDialog className={styles.dialog} title={text.title} onClose={close}>
    <div className={styles.plan}>
      <section className={styles.setup} aria-label={text.upgrades}>
        <div className={styles.tools}>
          <h3 className="section-title">{operator.name}<small>{weapon?.name ?? text.gear}</small></h3>
          <button type="button" className="ghost" title={text.clear} onClick={() => { update(null); exclude([]); }}>{text.reset}</button>
          <button type="button" className="ghost" onClick={maximize}>{text.max}</button>
        </div>
        <small className={styles.storage}>{saveNote}</small>
        <button type="button" className={`btn-bare ${styles.edit}`} aria-expanded={showTargets} disabled={blocked} aria-controls="planner-targets"
          onClick={() => setExpanded(!expanded)}>{showTargets ? text.hide : text.edit}<span aria-hidden="true">⌄</span></button>
        <div id="planner-targets" className={styles.fields} data-expanded={showTargets}>
          <div className={styles.columns}><span>{text.upgrades}</span><span>{text.current}</span><span>{text.target}</span></div>
          {choices.map(({ key, label, name, icon, min, max, hint, group }) => {
            const enabled = !!max && (!!data.upgrades || key === 'level');
            const selected = enabled && !excluded.includes(key);
            const bad = ranges[key].from > ranges[key].to;
            const skill = operator.skills.find(s => s.kind === key);
            const art = key === 'nodes' ? <BuildIcon icon="nodes" />
              : skill ? skill.icon && <SkillIcon id={skill.id} />
                : icon && (planningOnly(key) ? <EquipmentArt src={icon} size={32} /> : <GameArt src={icon} width={36} height={36} alt="" />);
            return <div key={key}>
              {group && <div className={styles.base}>{group}<small>{text.planOnly}</small></div>}
              <div className={styles.row}>
                <label className="check" title={name}>
                  <input type="checkbox" checked={selected} disabled={!enabled} aria-label={text.include + ' ' + label}
                    onChange={() => exclude(selected ? [...excluded, key] : excluded.filter(k => k !== key))} />
                  {art}
                  <span>{label}{hint && <small>{hint}</small>}</span>
                </label>
                {(['from', 'to'] as const).map(end => <NumberInput key={end} className="number-input" inputMode="numeric"
                  aria-label={(end === 'from' ? text.current : text.target) + ' ' + (key === 'level' ? 'level' : label)}
                  aria-invalid={bad || undefined} disabled={!selected} min={min} max={max || 1} value={enabled ? values[key][end] : ''}
                  onChange={e => update({ [key]: { ...values[key], [end]: Math.max(min, Math.min(max, Math.round(e.target.valueAsNumber))) } })} />)}
              </div>
            </div>;
          })}
          <small className={styles.note}>{!data.upgrades ? text.legacy : text.assumptions}</small>
        </div>
      </section>
      <section className={styles.results} aria-label={text.views}>
        <Tabs id="material-view" label={text.views} options={views} value={mode} onChange={setMode} />
        {!blocked && needed > stage && <p className={styles.warning}>{text.requirement(needed)}</p>}
        <div className={styles.list} key={mode} {...tabPanelProps('material-view', mode)} tabIndex={0}>
          {blocked ? null : !groups.length ? <p role="status">{text.empty}</p>
              : <>
                {mode !== 'total' && groups.map(group => <section key={group.key} aria-label={group.label}>
                  <details className={styles.group}>
                    <summary>
                      <span className={styles.upgrade}>{group.label} <span>{group.range}</span></span>
                      <span className={styles.chips}>
                        {group.items.map(item => <span key={item.id} title={item.name}>
                          <EquipmentArt src={item.image} size={40} />
                          <span className="visually-hidden">{item.name}</span>
                          <b>{number(item.amount)}</b>
                        </span>)}
                      </span>
                    </summary>
                    <Materials items={group.items} />
                  </details>
                </section>)}
                {mode !== 'separate' && <section aria-label={text.total}>
                  {mode === 'both' && <h3 className="section-title">{text.total}</h3>}
                  <Materials items={plan.total} />
                </section>}
              </>}
        </div>
      </section>
    </div>
    {warning && <p role="alert" className={styles.warning}>{warning}</p>}
    <div className={styles.actions}>
      <button type="button" className="primary btn-sm" disabled={blocked || nodes > stage || !choices.some(({ key, max }) => max && !planningOnly(key) && active(key))} onClick={commit}>{text.apply}</button>
      <MaterialExport operator={operator} weapon={weapon} mode={mode} groups={groups} total={plan.total} disabled={blocked || !groups.length} />
    </div>
  </ImportDialog>;
}
