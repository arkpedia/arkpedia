import Link from 'next/link';
import { useRouter } from 'next/router';
import { useMemo, useState } from 'react';
import { unpackBuildData, type packBuildData } from '@/lib/edition/endfieldBuildPage';
import { restoreOperatorBuild } from '@/lib/edition/endfieldBuildRows';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import Loadouts from '../components/Loadouts';
import { compareStats, type Snapshot } from '../lib/savedLoadouts';
import { BuildIcon, PotentialIcon, StatIcon } from '../components/BuildIcon';
import BuildSkills from '../components/BuildSkills';
import { calculateSkillEffects } from '../lib/skillEffects';
import StyledSelect from '@/components/ui/StyledSelect';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import GameArt from '../components/GameArt';
import GameIcon from '../components/GameIcon';
import { Artifice, EquipmentArt, GearName, Lines } from '../components/Gear';
import MaterialPlanner from '../components/MaterialPlanner';
import { Picker, Progression, labels } from '../components/BuildControls';
import { calculateBuild, createBuild, gearSlots, promotionStage, skillRank, type Build, type BuildWeapon, type BuildData } from '../lib/build';
import { knownPotential, emptyQuery, readLoadout, writeLoadout } from '../lib/loadout';
import { number } from '../lib/gear';
import type { OperatorBuildProps } from '../lib/pageData';
import { siteHref } from '../lib/siteHref';
import styles from '../components/OperatorBuild.module.css';

const text = {
  title: 'Operator build simulator', eyebrow: 'Endfield Industries // Loadout',
  description: 'Compare operator stats as you equip gear, artifice attributes, tune weapons and etch essences in Arknights: Endfield.',
  equipment: 'Equipment', abilities: 'Skills', panes: 'Build view',
  stats: 'Stats', compare: 'vs. unequipped at this level', extras: 'More stats',
  change: 'Change', levelUp: 'Level-up materials', nodes: 'Attribute nodes', reset: 'Reset',
  choose: 'Select operator', gear: 'Gear', browse: 'Gear catalogue', artifice: 'Artificing',
  weapon: 'Weapon', essence: 'Essence & etching', skills: 'Weapon skills', ranks: 'Rank',
  match: 'Match weapon', clear: 'Clear', empty: 'None', engraving: 'Etching',
  lines: ['Attribute', 'Secondary', 'Skill'], unmatched: 'No matching weapon skill',
  op: 'Operator', equip: 'Equip', requires: 'Inactive · Requires Lv', potential: 'Potential effects',
  main: 'Main', secondary: 'Sub', note: 'Permanent stats only. Combat triggers and squad effects are excluded.',
  loadouts: 'Loadouts', comparing: 'Comparing with', stop: 'Stop comparing', vs: 'vs. saved loadout',
  sets: 'Set effects', active: 'Active', setup: 'Training', setBonus: 'Set bonus', stage: 'Tuning',
};
// Keep the selected skill, hit mode and ranks in the same debounced URL update.
const buildQuery = { ...emptyQuery, skill: '', hit: '' };
type Result = ReturnType<typeof calculateBuild>;
type Change = (next: Partial<Build>) => void;
type Section = 'operator' | 'weapon' | 'costs' | 'loadouts' | number;
const slotName = (index: number) => index < 2 ? gearSlots[index] : gearSlots[index] + ' ' + (index - 1);
const replace = <T,>(entries: T[], index: number, next: T) => entries.map((e, i) => index === i ? next : e);

function Stat({ stat, affinity, source }: {
  stat: Result['stats'][number]; affinity?: string; source?: boolean;
}) {
  const { name, value, base, percent } = stat;
  const show = (n: number) => !percent && !['DEF', 'Arts Intensity'].includes(name) ? Math.floor(n) : Math.round(n * 100) / 100;
  const change = show(value) - show(base);
  const unit = percent ? '%' : '';
  return <div className={styles.stat} data-source={source || undefined} data-affinity={affinity}>
    <dt><StatIcon name={name} />{name}{affinity && <b>{affinity}</b>}</dt>
    <dd><b>{number(show(value))}{unit}</b>
      {Math.abs(change) > .001 && <span data-negative={change < 0}>{change > 0 ? '+' : ''}{number(change)}{unit}</span>}
    </dd>
  </div>;
}

function Stats({ result, profile, sources, capture, baseline }: {
  baseline?: Result;
  result: Result; profile: BuildData['operators'][string]; sources: Set<string>; capture: () => void;
}) {
  const stats = baseline ? compareStats(result.stats, baseline.stats) : result.stats;
  const [expanded, toggle] = useState(false);
  const priorities = [profile.primary, profile.secondary];
  const priority = (name: string) => priorities.includes(name) ? priorities.indexOf(name) : 2;
  const attrs = stats.slice(7, 11).sort((a, b) => priority(a.name) - priority(b.name));
  const bonuses = [...stats.slice(3, 7), ...stats.slice(15)];
  const active = (stat: Result['stats'][number]) => sources.has(stat.name) || stat.base !== stat.value;
  const row = (stat: Result['stats'][number]) => <Stat stat={stat} key={stat.name} source={sources.has(stat.name)} />;
  return <section className={styles.stats} aria-label={text.stats}>
    <div className={styles.heading}><h2 className="section-title">{text.stats}</h2><small>{baseline ? text.vs : text.compare}</small></div>
    <dl className={styles.primary} aria-live="polite" aria-atomic="true">
      {stats.slice(0, 3).map(row)}
    </dl>
    <dl className={styles.attributes}>
      {attrs.map(stat => <Stat key={stat.name} stat={stat} source={sources.has(stat.name)}
        affinity={[text.main, text.secondary][priority(stat.name)]} />)}
    </dl>
    <dl className={styles.bonuses} data-expanded={expanded}>{bonuses.filter(active).map(row)}</dl>
    <button type="button" className={`btn-bare ${styles.toggle}`} aria-expanded={expanded}
      onClick={() => { capture(); toggle(!expanded); }}>{text.extras} {expanded ? '−' : '+'}</button>
    <div className={styles.breakdown} hidden={!expanded}>
      <dl className={styles.bonuses}>
        {bonuses.filter(stat => !active(stat)).map(row)}
        {stats.slice(11, 15).map(row)}
      </dl>
      <small>{text.note}</small>
    </div>
  </section>;
}

function Essence({ data, build, weapon, change }: { data: BuildData; build: Build; weapon: BuildWeapon; change: Change }) {
  const lines = build.essence.map((line, i) => {
    const available = data.essences.filter(e => e.slot === i);
    const match = available.find(e => weapon.skills.some(skill => skill.tag === e.id));
    return { line, available, match };
  });
  return <details className={styles.essence}>
    <summary><EquipmentArt src="/endfield/icon/gear-essence.webp" size={26} />{text.essence}
      <span>{lines.filter(({ line, match }) => match?.id === line.id).length} / {weapon.skills.length}</span>
    </summary>
    <div className={styles.actions}>
      <button className="ghost btn-sm" type="button" onClick={() => change({ essence: lines.map(({ match, line }) => ({
        id: match?.id ?? '', etching: line.etching,
      })) })}>{text.match}</button>
      <button className="ghost btn-sm" type="button" onClick={() => change({ essence: createBuild(build.operator).essence })}>{text.clear}</button>
    </div>
    {lines.map(({ line, available, match }, i) => {
      const set = (id: string, etching: number) => change({ essence: replace(build.essence, i, { id, etching }) });
      return <div key={i} className={styles.essenceLine}>
        <StyledSelect label={text.lines[i]} value={line.id} menuMinWidth={180}
          options={[{ label: text.lines[i] + ' · ' + text.empty, value: '' }, ...available.map(e => ({
            label: e.name + (match?.id === e.id ? ' ✓' : ''), value: e.id,
          }))]} onChange={id => set(id, line.etching)} />
        <StyledSelect label={text.lines[i] + ' ' + text.engraving} value={String(line.etching)} disabled={!line.id}
          options={Array.from({ length: i === 2 ? 3 : 6 }, (_, j) => ({ label: text.engraving + ' +' + (j + 1), value: String(j + 1) }))}
          onChange={val => set(line.id, Number(val))} />
        {line.id && match?.id !== line.id && <span>{text.unmatched}</span>}
      </div>;
    })}
  </details>;
}

function Armory({ data, build, change, open }: { data: BuildData; build: Build; change: Change; open: (index: number) => void }) {
  return <div className={styles.slots}>{build.gear.map(({ id, artifice }, i) => {
    const piece = data.gear.find(item => id === item.id);
    const slot = slotName(i);
    return <div className={styles.slot} key={i}>
      <button className="btn-bare" type="button" aria-haspopup="dialog" onClick={() => open(i)}
        aria-label={(piece ? text.change : text.equip) + ' ' + slot + (piece ? ' · ' + piece.name : '')}>
        {piece ? <GearName item={piece} set={data.sets.find(set => set.id === piece.set)} /> :
          <span className={styles.unset}>
            <EquipmentArt src={'/endfield/icon/gear-' + gearSlots[i].toLowerCase() + '.webp'} size={56} />
            <strong className="entity-title entity-title-sm">{slot}</strong>
          </span>}
        <span className={styles.swap} aria-hidden="true">{piece ? '›' : '+'}</span>
      </button>
      {piece && <>
        {piece.level > build.level && <p className={styles.warning}>{text.requires} {piece.level}</p>}
        {piece.stats.some(stat => stat.values.length > 1) ? <details key={id} className={styles.forge}>
          <summary><BuildIcon icon="forge" />{text.artifice}<span>+{artifice.reduce((n, r) => n + r, 0)}</span></summary>
          <Artifice item={piece} ranks={artifice} change={ranks => change({ gear: replace(build.gear, i, { id, artifice: ranks }) })} />
        </details> : <Lines item={piece} />}
      </>}
    </div>;
  })}</div>;
}

type PageProps = Omit<OperatorBuildProps, 'data'> & { listed: boolean; data: ReturnType<typeof packBuildData> };

export default function OperatorBuildPage({ data, ...props }: PageProps) {
  const build = useMemo(() => unpackBuildData(data), [data]);
  return <OperatorBuild {...props} data={build} />;
}
OperatorBuildPage.restorePageProps = restoreOperatorBuild;

function OperatorBuild(props: OperatorBuildProps & { listed: boolean }) {
  const { data, operators, weapons } = props;
  // A shared build first renders the default operator until the router reads its query.
  const { isReady } = useRouter();
  const [query, write] = useQueryRecord(buildQuery);
  const build = readLoadout(props, query);
  const [panel, show] = useState<Section | null>(null);
  const [saved, compare] = useState<Snapshot | null>(null);
  const comparison = saved?.build.operator === build.operator ? saved : null;
  const [recentSkill, remember] = useState('basic');
  const mode = query.hit === 'critical' || query.hit === 'average' ? query.hit : 'normal';
  const hold = useSwitchHold('operator-build');
  const close = () => show(null);
  const change: Change = next => {
    hold.capture();
    const updated = { ...build, ...next };
    if (updated.operator !== build.operator) compare(null);
    write(writeLoadout(updated));
  };
  const op = operators.find(o => o.id === build.operator)!;
  const profile = data.operators[op.id];
  const result = calculateBuild(data, build);
  const baseline = comparison ? calculateBuild(data, comparison.build) : undefined;
  const activeSkill = op.skills.findIndex(skill => skill.kind === query.skill);
  const view = activeSkill < 0 ? 'equipment' : 'skills';
  const skill = op.skills[activeSkill];
  const effects = view === 'skills' && skill
    ? calculateSkillEffects(skill.id, skillRank(skill, build.skillRanks[activeSkill]), result, op.element, mode)
    : [];
  const savedEffects = comparison && baseline && skill
    ? calculateSkillEffects(skill.id, skillRank(skill, comparison.build.skillRanks[activeSkill]), baseline, op.element, mode)
    : undefined;
  const sources = new Set(effects.flatMap(effect => effect.sources));
  const weapon = weapons.find(w => w.id === build.weapon);
  const compatible = weapons.filter(w => w.type === op.type);
  const stage = promotionStage(build.level);
  const choose = (id: string) => {
    if (panel === 'operator') {
      const other = operators.find(o => o.id === id)!;
      if (other.id !== op.id) change({ operator: id, potential: 0, skillRanks: createBuild(id).skillRanks,
        ...(other.type === op.type ? {} : { weapon: '', essence: createBuild(id).essence }) });
    } else if (panel === 'weapon') {
      if (id !== build.weapon) change({ weapon: id, weaponLevel: 90, weaponPotential: 0, essence: createBuild(op.id).essence });
    } else if (typeof panel === 'number' && id !== build.gear[panel].id) {
      change({ gear: replace(build.gear, panel, { id, artifice: [0, 0, 0] }) });
    }
    close();
  };
  const setLevel = (level: number) => change({ level, nodes: Math.min(build.nodes, promotionStage(level)) });
  return <>
    <PageMeta title={text.title} description={text.description} path="/endfield/operator-build" noindex={!props.listed} />
    <PageHeader className={styles.pageHeader} slim compact title={text.title} eyebrow={text.eyebrow} actions={<div className={styles.actions}>
      <button className="ghost" type="button" aria-haspopup="dialog" disabled={!isReady} onClick={() => show('loadouts')}>{text.loadouts}</button>
      <button className="ghost" type="button" aria-haspopup="dialog" disabled={!isReady} onClick={() => show('costs')}>{text.levelUp}</button>
      <button className="ghost" type="button" onClick={() => { change(createBuild(op.id)); write({ hit: '' }); }}>{text.reset}</button>
    </div>} />
    <main id="main">
      <div className={styles.layout} ref={hold.ref} style={hold.style}>
        <div className={styles.summary}>
          <section className={styles.person}>
            <button className={`btn-bare ${styles.hero}`} type="button" aria-haspopup="dialog" aria-label={text.choose + ' · ' + op.name} onClick={() => show('operator')}>
              <GameArt src={op.image} width={150} height={210} alt="" />
              <span>
                <Rarity n={rarityLevel(op.rarity)} />
                <strong className="entity-title">{op.name}</strong>
                <span className={styles.facts}>
                  <span><GameIcon kind="element" value={op.element} />{op.element}</span>
                  <span><GameIcon kind="profession" value={op.profession} />{op.profession}</span>
                </span>
              </span>
              <span className={styles.swap}><span>{text.change}</span> ›</span>
            </button>
            <Progression potentialMax={knownPotential(profile)} subject={text.op} level={build.level} potential={build.potential} setLevel={setLevel}
              setPotential={potential => change({ potential })} />
            <details className={styles.training}>
              <summary><BuildIcon icon="nodes" />{text.nodes}<span>{build.nodes} / 4</span></summary>
              <div className={styles.actions}>
                {Array.from({ length: 5 }, (_, nodes) => <button key={nodes} type="button" className="filter-chip" disabled={nodes > stage}
                  aria-pressed={build.nodes === nodes} onClick={() => change({ nodes })}>{nodes}</button>)}
              </div>
            </details>
          </section>
          <Stats baseline={baseline} result={result} profile={profile} sources={sources} capture={hold.capture} />
        </div>
        <div className={styles.workspace}>
          {comparison && <div className={styles.comparison}>
            <strong>{text.comparing} · {comparison.name}</strong>
            <button type="button" className="btn-bare" onClick={() => show('loadouts')}>{text.change}</button>
            <button type="button" className="btn-bare" onClick={() => { hold.capture(); compare(null); }}>{text.stop}</button>
          </div>}
          <Tabs<'equipment' | 'skills'> id="build-view" label={text.panes} options={[
            { value: 'equipment', label: text.equipment }, { value: 'skills', label: text.abilities },
          ]} value={view} onChange={next => {
            hold.capture();
            if (next === 'equipment') remember(query.skill);
            write({ skill: next === 'equipment' ? '' : recentSkill });
          }} />
          <div {...tabPanelProps('build-view', 'skills')} hidden={view !== 'skills'}>
            {view === 'skills' && <BuildSkills skills={op.skills} ranks={build.skillRanks} effects={effects}
              baseline={savedEffects} savedRank={comparison?.build.skillRanks[activeSkill]}
              active={activeSkill} select={index => write({ skill: op.skills[index].kind })} capture={hold.capture}
              mode={mode} setMode={hit => write({ hit: hit === 'normal' ? '' : hit })}
              update={rank => change({ skillRanks: replace(build.skillRanks, activeSkill, rank) })} />}
          </div>
          <div {...tabPanelProps('build-view', 'equipment')} hidden={view !== 'equipment'} className={styles.equipment}>
            <section>
              <div className={styles.heading}>
                <h2 className="section-title"><GameIcon kind="weapon" value={op.type} />{text.weapon}</h2>
                <small>{op.type}</small>
              </div>
              <div className={styles.weaponPanel}>
                <button type="button" className={`btn-bare ${styles.weapon}`} onClick={() => show('weapon')} aria-haspopup="dialog"
                  aria-label={(weapon ? text.change : text.equip) + ' ' + text.weapon + (weapon ? ' · ' + weapon.name : '')}>
                  {weapon ? <>
                    <GameArt src={weapon.image} width={92} height={92} alt="" />
                    <span><Rarity n={rarityLevel(weapon.rarity)} /><strong className="entity-title entity-title-sm">{weapon.name}</strong>
                      <small>{text.stage} {promotionStage(build.weaponLevel)}</small></span>
                  </> : <span className={styles.unset}>
                    <EquipmentArt src="/endfield/icon/gear-weapon.webp" size={60} />
                    <strong className="entity-title entity-title-sm">{text.equip} {op.type}</strong>
                  </span>}
                  <span className={styles.swap}>{weapon ? '›' : '+'}</span>
                </button>
                {weapon && <Progression subject={text.weapon} level={build.weaponLevel} max={weapon.maxLevel} potential={build.weaponPotential}
                  setLevel={weaponLevel => change({ weaponLevel })} setPotential={weaponPotential => change({ weaponPotential })} />}
              </div>
              {weapon && <>
                <Essence data={data} weapon={data.weapons[weapon.id]} build={build} change={change} />
                <details className={styles.skills}>
                  <summary><GameIcon kind="weapon" value={op.type} />{text.skills}<span>{result.skills.map(s => s.rank).join(' / ')}</span></summary>
                  {result.skills.map(skill => <p key={skill.name}><strong>{skill.name} · {text.ranks} {skill.rank}</strong>{skill.description}</p>)}
                </details>
              </>}
            </section>
            <section>
              <div className={styles.heading}>
                <h2 className="section-title"><BuildIcon icon="set" />{text.gear}</h2>
                <Link prefetch={false} className="front-panel-link" href={siteHref('/gear')}>{text.browse}</Link>
              </div>
              <Armory data={data} build={build} change={change} open={show} />
              {result.sets.map(set => <details className={styles.skills} key={set.id}>
                <summary><BuildIcon icon="set" />{set.name}<span data-active={set.count >= set.required}>{set.count >= set.required ? text.active : set.count + ' / ' + set.required}</span></summary>
                <p>{set.description}</p>
              </details>)}
            </section>
            {!!build.potential && <details className={styles.skills}>
              <summary><PotentialIcon rank={build.potential} />{text.potential}</summary>
              {profile.potentials.slice(0, build.potential).map((effect, index) => <p key={effect.name} className={styles.potentialEffect}><PotentialIcon rank={index + 1} /><strong>{effect.name}</strong>{effect.description}</p>)}
            </details>}
          </div>
        </div>
      </div>
      {panel === 'loadouts' && <Loadouts page={props} build={build} comparison={comparison} skill={skill} mode={mode} compare={item => { hold.capture(); compare(item); }}
        close={close} apply={(savedBuild, gearOnly) => {
          change(gearOnly ? { gear: savedBuild.gear } : savedBuild);
          close();
        }} />}
      {panel === 'costs' && <MaterialPlanner key={op.id + ':' + build.weapon} data={data} operator={op} weapon={weapon} build={build} close={close}
        apply={targets => { change(targets); close(); }} />}
      {panel === 'operator' && <Picker data={data} items={operators} active={op.id} choose={choose} slot={labels.operator} close={close} />}
      {panel === 'weapon' && <Picker data={data} items={compatible} active={build.weapon} choose={choose} slot={labels.weapon} close={close} />}
      {typeof panel === 'number' && <Picker data={data} slot={gearSlots[panel]} active={build.gear[panel].id} choose={choose} close={close} />}
    </main>
  </>;
}
