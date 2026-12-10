import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { buildLabel, createBuild, profile, type Build, type Profile } from '@/lib/dps/calculator';
import { say } from '@/lib/dps/strings';
import { isHealingProfile } from '@/lib/dps/healing';
import { frame, framesPerSecond } from '@/lib/dps/skillCasts';
import { defenderStats, healerSkillCycle, patriotAttack, patriotFight, simulateSurvival, type ActiveDefense, type Defense, type PatriotPosition, type SurvivalHealer } from '@/lib/dps/survival';
import { loadDpsCatalogue, survivalRosterVersion, type AttackType, type Attacker, type Defender, type SurvivalRoster } from '@/lib/dps/survivalRoster';
import BuildEditor, { DamageSource, SkillButtons } from './BuildEditor';
import { getSkillIconPath } from '@/lib/operators/operatorIconPaths';
import BuildSearch, { operatorChoice } from './BuildSearch';
import { fmt, Pick } from './ComparisonPlot';
import SurvivalPlot, { survivalTimeWindows } from './SurvivalPlot';
import { useDpsWords } from './words';
import { useOfficialEnemyStageNames } from '@/lib/i18n/useOfficialRecordNames';
import css from './Dps.module.css';

interface DefenderBuild {
  operator: Defender;
  elite: number;
  level: number;
  potential: number;
  overrides: Partial<Pick<Defense, 'hp' | 'def' | 'res'>>;
  skill: number;
  rank: number;
  skillStart: number;
  cycle?: boolean;
}

const statKeys = ['hp', 'def', 'res'] as const;
const numbers = (count: number) => Array.from({ length: count }, (_, i) => i + 1);
const patriotTargets: PatriotPosition[] = ['melee', 'aura', 'spear', 'spear-aura'];

function defenderSkill(build: DefenderBuild) {
  const choices = build.operator.skills?.filter(skill => skill.slot <= build.elite + 1) ?? [];
  const selected = choices.find(skill => skill.slot === build.skill);
  const ranks = Math.min([4, 7, 10][build.elite], selected?.ranks.length ?? 0);
  const rank = Math.min(ranks, build.rank);
  const stats = selected?.ranks[rank - 1];
  const kind = stats?.sp?.kind;
  const cycle = build.cycle ?? (kind === 'attack' || kind === 'hit');
  const effects = selected && stats && { ...stats, name: selected.name, start: build.skillStart, cycle };
  return { choices, ranks, rank, selected, effects };
}

function SkillStart({ value, change, label, nextAttack }: {
  value: number; change: (value: number) => void; label: string; nextAttack?: boolean;
}) {
  const { t } = useDpsWords();
  return (
    <label className={css.field}>
      {t(nextAttack ? 'survival.skillReadyAt' : 'survival.skillStarts')}
      <input type="number" min={0} max={120} step={0.1} value={value} aria-label={label}
        onChange={event => change(Math.min(120, Math.max(0, event.currentTarget.valueAsNumber || 0)))} />
    </label>
  );
}

function SkillTiming({ cycle, change, label }: { cycle?: boolean; change: (cycle: boolean) => void; label: string }) {
  const { t } = useDpsWords();
  return <Pick label={label} value={cycle ? 'cycle' : 'single'}
    options={(['single', 'cycle'] as const).map(value => ({ value, label: t(`survival.timing.${value}`) }))}
    change={value => change(value === 'cycle')} />;
}

function DefenderSkillControls({ build, update, attackInterval }: {
  build: DefenderBuild; update: (value: DefenderBuild) => void; attackInterval?: number;
}) {
  const { t, rankLabel } = useDpsWords();
  const { choices, ranks, rank, selected, effects } = defenderSkill(build);
  if (!choices.length) return <small>{t(build.operator.skills?.length ? 'survival.promoteForSkill' : 'survival.noDefenderSkills')}</small>;
  return (
    <div className={css.quickSource}>
      <SkillButtons label={t('survival.defenderSkill')} selected={selected?.slot ?? 0} choices={[
        { slot: 0, name: t('survival.noSkill') },
        ...choices.map(skill => ({ ...skill, icon: skill.icon ?? getSkillIconPath(build.operator.name, skill.name) })),
      ]} onSelect={slot => {
        if (slot !== (selected?.slot ?? 0)) update({ ...build, skill: slot, rank: 10, skillStart: 0, cycle: undefined });
      }} />
      {selected && <div className={css.skillCaption}><span>{selected.name}</span></div>}
      {effects && <>
        <div className={css.fields}>
          <Pick label={t('survival.defenderRank')} value={rank} options={numbers(ranks).map(value => ({ value: String(value), label: rankLabel(value) }))}
            change={value => update({ ...build, rank: Number(value) })} />
          {effects.sp && <SkillTiming label={t('survival.defenderTiming')} cycle={effects.cycle} change={cycle => update({ ...build, cycle })} />}
          {(effects.duration !== null || effects.sp) && !(effects.sp && effects.cycle) && <SkillStart value={build.skillStart}
            nextAttack={!!effects.healOnAttack} label={t(effects.healOnAttack ? 'survival.defenderReadyAt' : 'survival.defenderStart')}
            change={skillStart => update({ ...build, skillStart })} />}
        </div>
        <small>{[
          effects.hp && t('survival.effect.hp', { value: fmt(effects.hp * 100) }),
          effects.def && t('survival.effect.def', { value: fmt(effects.def * 100) }),
          effects.res && t('survival.effect.res', { value: fmt(effects.res * 100) }),
          effects.regeneration && t('survival.effect.regeneration', { value: fmt(effects.regeneration) }),
          effects.regenerationRatio && t('survival.effect.regenerationRatio', { value: fmt(effects.regenerationRatio * 100) }),
          effects.healOnAttack ? t('survival.effect.healOnAttack', { value: fmt(effects.healOnAttack * 100) })
            : effects.duration === null ? t(effects.sp ? 'survival.effect.unlimited' : 'survival.alwaysActive')
              : t('unit.seconds', { value: effects.duration }),
        ].filter(Boolean).join(' · ')}</small>
        {effects.cycle && effects.sp?.kind === 'attack' && <small>
          {attackInterval ? t('survival.offensive.interval', { interval: fmt(frame(attackInterval) / framesPerSecond) }) : t('survival.offensive')}
        </small>}
        {effects.cycle && effects.sp?.kind === 'hit' && <small>{t('survival.defensive')}</small>}
      </>}
    </div>
  );
}

function DefenderSettings({ build, update }: { build: DefenderBuild; update: (value: DefenderBuild) => void }) {
  const { t } = useDpsWords();
  const { operator, elite, level, potential, overrides } = build;
  const base = defenderStats(operator, elite, level, potential);
  return (
    <details>
      <summary>{t('survival.settings')}</summary>
      <div className={css.editor}>
        <div className={css.fields}>
          <Pick label={t('survival.promotion')} value={elite} options={operator.stats.phases.map((phase, i) => ({
            label: t('editor.elite', { elite: phase.elite }), value: String(i),
          }))} change={value => update({ ...build, elite: +value, level: operator.stats.phases[+value].maxLevel })} />
          <Pick label={t('survival.level')} value={level} options={numbers(operator.stats.phases[elite].maxLevel)}
            change={value => update({ ...build, level: +value })} />
          {operator.potential.length > 0 && <Pick label={t('survival.potential')} value={potential}
            options={numbers(operator.potential.length + 1)} change={value => update({ ...build, potential: +value })} />}
        </div>
        <small>{t('survival.effectiveStats')}</small>
        <div className={css.fields}>
          {statKeys.map(key => (
            <label key={key} className={css.field}>
              {t(`survival.stat.${key}`)}
              <input type="number" step="any" min={key === 'hp' ? 1 : key === 'def' ? 0 : undefined} placeholder={String(base[key])}
                value={overrides[key] ?? ''} onChange={event => {
                  const value = event.currentTarget.valueAsNumber;
                  update({ ...build, overrides: { ...overrides, [key]: Number.isFinite(value) ? value : undefined } });
                }} />
            </label>
          ))}
        </div>
      </div>
    </details>
  );
}

export default function SurvivalWorkspace({ profiles, enemyIcons, enemySlugs }: {
  profiles: Profile[];
  enemyIcons?: Record<string, string>;
  /** The roster's slugs by game id, for the enemies' official names; undefined until it arrives. */
  enemySlugs: Record<string, string> | undefined;
}) {
  // An enemy's own name in the reader's language, by its game id (display only).
  const enemyNames = useOfficialEnemyStageNames(true);
  const officialEnemy = useCallback((id: string) => enemyNames.enemy(enemySlugs?.[id]), [enemyNames, enemySlugs]);
  const { t, word } = useDpsWords();
  const [data, setData] = useState<SurvivalRoster | 'error' | null>(null);
  const [retry, setRetry] = useState(0);
  const contentUrl = useContentUrl();
  useEffect(() => {
    const controller = new AbortController();
    const path = '/dps-survival.json';
    loadDpsCatalogue<SurvivalRoster>(contentUrl(path), path, controller.signal, roster => roster?.version === survivalRosterVersion).then(roster => {
      if (!controller.signal.aborted) setData(roster);
    }).catch(() => {
      if (!controller.signal.aborted) setData('error');
    });
    return () => controller.abort();
  }, [retry, contentUrl]);

  const [enemy, setEnemy] = useState<Attacker>();
  const [enemyLevel, setEnemyLevel] = useState(0);
  const [attackType, setAttackType] = useState<AttackType>();
  const [enemySkillEnabled, setEnemySkillEnabled] = useState(true);
  const [stance, setStance] = useState<'marching' | 'ruination' | 'full'>('marching');
  const [marchingEnds, setMarchingEnds] = useState(20);
  const [patriotTarget, setPatriotTarget] = useState<PatriotPosition>();
  const [defender, setDefender] = useState<DefenderBuild>();
  const [healers, setHealers] = useState<SurvivalHealer[]>([]);
  const nextHealer = useRef(1);
  const [duration, setDuration] = useState(30);
  const roster = data && data !== 'error' ? data : null;
  const enemyChoices = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of roster?.enemies ?? []) counts.set(e.name, (counts.get(e.name) ?? 0) + 1);
    return (roster?.enemies ?? []).map(e => ({
      id: e.id, name: officialEnemy(e.id) ?? e.name, aliases: officialEnemy(e.id) ? [e.name] : undefined, code: e.code, icon: enemyIcons?.[e.id],
      detail: [e.code, counts.get(e.name)! > 1 ? e.id : null].filter(Boolean).join(' · '),
    }));
  }, [roster, enemyIcons, officialEnemy]);
  const profileById = useMemo(() => new Map(profiles.map(p => [p.id, p])), [profiles]);
  const operatorChoices = useMemo(() => (roster?.operators ?? [])
    .filter(operator => !healers.some(({ build }) => operator.id.endsWith('_' + build.operator)))
    .map(({ id, name }) => {
      const profile = profileById.get(id.split('_').at(-1)!);
      return { ...(profile && operatorChoice(profile)), id, name };
    }), [roster, healers, profileById]);
  const healerChoices = useMemo(() => profiles.filter(p => isHealingProfile(p)
    && !defender?.operator.id.endsWith('_' + p.id) && !healers.some(({ build }) => build.operator === p.id))
    .map(operatorChoice).sort((a, b) => a.name.localeCompare(b.name)), [profiles, defender?.operator.id, healers]);

  const baseAttack = enemy?.levels.find(level => level.level === enemyLevel);
  const ability = baseAttack?.ability;
  const patriot = baseAttack?.patriot;
  const revival = patriot?.revival;
  const position = patriotTarget ?? (defender?.operator.ranged ? 'spear' : 'melee');
  const attack = useMemo(() => {
    if (!baseAttack || !attackType) return null;
    if (patriot) return stance === 'full' && patriot.revival ? patriotFight(patriot, baseAttack.interval, position, marchingEnds)
      : patriotAttack(patriot, baseAttack.interval, stance === 'ruination' ? 'ruination' : 'marching', position);
    return { atk: baseAttack.atk, interval: baseAttack.interval, type: attackType,
      abilities: ability && enemySkillEnabled ? [ability] : [] };
  }, [baseAttack, attackType, patriot, stance, position, marchingEnds, ability, enemySkillEnabled]);
  const startingAttack = attack && ('atk' in attack ? attack : attack[0].attack);
  const skill = useMemo<ActiveDefense | undefined>(() => defender ? defenderSkill(defender).effects : undefined, [defender]);
  const defense = useMemo(() => {
    if (!defender) return null;
    const { operator, elite, level, potential, overrides } = defender;
    const base = defenderStats(operator, elite, level, potential);
    return {
      ...base,
      hp: Math.max(1, overrides.hp ?? base.hp),
      def: Math.max(0, overrides.def ?? base.def),
      res: overrides.res ?? base.res,
    };
  }, [defender]);
  const result = useMemo(() => attack && defense ? simulateSurvival(attack, defense, healers, duration, skill)
    : null, [attack, defense, healers, duration, skill]);

  if (!roster) return (
    <section className={css.panel}>
      <h2 className="section-title">{t('survival.title')}</h2>
      {data === 'error' ? <>
        <p>{t('survival.loadFailed')}</p>
        <button type="button" className="ghost btn-sm" onClick={() => { setData(null); setRetry(value => value + 1); }}>{t('survival.retry')}</button>
      </> : <p role="status">{t('survival.loading')}</p>}
    </section>
  );

  function updateHealer(id: number, changes: Partial<SurvivalHealer>) {
    setHealers(previous => previous.map(entry => entry.build.id === id ? { ...entry, ...changes } : entry));
  }

  function fitFullFight(end: number) {
    if (!revival) return;
    const minimum = end + revival.duration + 30;
    const window = survivalTimeWindows.find(value => value >= minimum) ?? survivalTimeWindows.at(-1)!;
    setDuration(current => Math.max(current, window));
  }

  return (
    <div className={css.workspace}>
      <div className={css.left}>
        <section className={css.panel}>
          <div className={css.heading}>
            <h2 className="section-title">{t('survival.matchup')}</h2>
            {result && <a className={'ghost btn-sm ' + css.chartJump} href="#survival-hp-chart">{t('survival.viewChart')}</a>}
          </div>
          <div className={css.left}>
            <div>
              <h3>{t('survival.enemy')}</h3>
              <BuildSearch label={t('survival.chooseEnemy')} placeholder={t(enemy ? 'survival.changeEnemy' : 'survival.searchEnemy')} choices={enemyChoices}
                pick={id => {
                  const chosen = roster.enemies.find(e => e.id === id)!;
                  setEnemy(chosen);
                  setEnemyLevel(chosen.levels[0]?.level ?? 0);
                  setAttackType(chosen.types.length === 1 ? chosen.types[0] : undefined);
                  setEnemySkillEnabled(true);
                  setStance('marching');
                  setPatriotTarget(undefined);
                }} />
              {enemy && !baseAttack && <div className={css.editor}>
                <strong lang={officialEnemy(enemy.id) ? enemyNames.lang : undefined}>{officialEnemy(enemy.id) ?? enemy.name}</strong>
                <small>{t('survival.noIncoming')}</small>
              </div>}
              {enemy && baseAttack && <div className={css.editor}>
                <strong>{enemy.code ? t('survival.enemyNamed', { name: officialEnemy(enemy.id) ?? enemy.name, code: enemy.code }) : officialEnemy(enemy.id) ?? enemy.name}</strong>
                <small>{[
                  t('survival.enemyLevel', { level: enemyLevel }),
                  t('survival.enemyAtk', { atk: fmt(startingAttack?.atk ?? baseAttack.atk) }),
                  (startingAttack?.basicHits ?? 1) > 0 && t('survival.hitsEvery', {
                    count: startingAttack?.basicHits === 4 ? 4 : 1, interval: fmt(startingAttack?.interval ?? baseAttack.interval),
                  }),
                  attackType && word(say(`damageType.${attackType}`)),
                ].filter(Boolean).join(' · ')}</small>
                <div className={css.fields}>
                  {enemy.levels.length > 1 && <Pick label={t('survival.attackerLevel')} value={enemyLevel}
                    options={enemy.levels.map(row => ({ label: t('survival.enemyLevel', { level: row.level }), value: String(row.level) }))}
                    change={value => setEnemyLevel(+value)} />}
                  {enemy.types.length > 1 && <Pick label={t('survival.attackType')} value={attackType ?? ''}
                    options={[{ value: '', label: t('survival.chooseType') },
                      ...enemy.types.map(type => ({ value: type, label: word(say(`damageType.${type}`)) }))]}
                    change={value => setAttackType(value ? value as AttackType : undefined)} />}
                </div>
                {patriot ? <div className={css.quickSource}>
                  <Pick label={t('survival.stance')} value={stance}
                    options={(['marching', 'ruination', ...(revival ? ['full'] as const : [])] as const).map(value => ({ value, label: t(`survival.stance.${value}`) }))}
                    change={value => {
                    if (value === 'full') fitFullFight(marchingEnds);
                    setStance(value as typeof stance);
                  }} />
                  {stance === 'full' && revival && <>
                    <div className={css.fields}>
                      <label className={css.field}>
                        {t('survival.marchingEnds')}
                        <input type="number" min={0} max={120} step={0.1} value={marchingEnds} onChange={event => {
                          const time = Math.min(120, Math.max(0, Math.round((event.currentTarget.valueAsNumber || 0) * 10) / 10));
                          setMarchingEnds(time);
                          fitFullFight(time);
                        }} />
                      </label>
                    </div>
                    <small>{t('survival.revival', { duration: fmt(revival.duration), start: fmt(marchingEnds + revival.duration) })}</small>
                  </>}
                  {stance === 'marching' ? <small>{t('survival.marchingModel')}</small> : <>
                    <Pick label={t(stance === 'full' ? 'survival.positionAfter' : 'survival.position')} value={position}
                      options={patriotTargets.map(value => ({ value, label: t(`survival.position.${value}`) }))}
                      change={value => setPatriotTarget(value as PatriotPosition)} />
                    {position.startsWith('spear') && <small>{t('survival.highGround')}</small>}
                  </>}
                </div> : ability ? <div className={css.quickSource}>
                  <Pick label={t('survival.enemySkill')} value={enemySkillEnabled ? 'on' : 'off'} options={[
                    { value: 'on', label: ability.name }, { value: 'off', label: t('survival.basicOnly') },
                  ]} change={value => setEnemySkillEnabled(value === 'on')} />
                  {enemySkillEnabled && <small>{t('survival.ability', {
                    scale: fmt(ability.scale * 100), type: word(say(`damageType.${ability.type}`)), cooldown: fmt(ability.cooldown),
                  })}</small>}
                </div> : <small>{t('survival.basicOnly.sentence')}</small>}
              </div>}
            </div>
            <div>
              <h3>{t('survival.defending')}</h3>
              <BuildSearch operators label={t('survival.chooseDefender')} placeholder={t(defender ? 'survival.changeDefender' : 'survival.searchOperators')} choices={operatorChoices}
                pick={id => {
                  const operator = roster.operators.find(op => op.id === id)!;
                  const elite = operator.stats.phases.length - 1;
                  setDefender({ operator, elite, level: operator.stats.phases[elite].maxLevel, potential: 1, overrides: {}, skill: 0, rank: 10, skillStart: 0 });
                }} />
              {defender && defense && <div className={css.editor}>
                <strong>{defender.operator.name}</strong>
                <small>{t('survival.defense', { hp: fmt(defense.hp), def: fmt(defense.def), res: fmt(defense.res) })}</small>
                {defense.blocksDirectHealing && <small>{t('survival.regenerationOnly')}</small>}
                <DefenderSkillControls build={defender} update={setDefender} attackInterval={defense.attackInterval} />
                <DefenderSettings build={defender} update={setDefender} />
              </div>}
            </div>
          </div>
        </section>

        <section className={css.panel}>
          <h2 className="section-title">{t('survival.healers')}</h2>
          {healerChoices.length > 0 && <BuildSearch operators label={t('survival.addHealer')} placeholder={t('survival.searchHealers')} choices={healerChoices}
            pick={id => {
              const build = createBuild(profiles.find(p => p.id === id)!, nextHealer.current++);
              setHealers(previous => [...previous, { build, delay: 0 }]);
            }} />}
          {healers.map(({ build: b, delay, cycle }) => (
            <article className={css.build} key={b.id} aria-label={profile(b).name} style={{ borderColor: 'var(--line)' }}>
              <div className={css.heading}>
                <strong>{profile(b).name}</strong>
                <button type="button" className="ghost btn-sm" aria-label={t('survival.removeNamed', { name: profile(b).name })}
                  onClick={() => setHealers(previous => previous.filter(entry => entry.build.id !== b.id))}>{t('survival.remove')}</button>
              </div>
              <DamageSource b={b} survival update={(build: Build) => updateHealer(b.id, { build })} />
              <details className={css.editor}>
                <summary>{t('survival.editHealer')}</summary>
                <small>{[word(buildLabel(b), ' · '), b.skill && delay && !cycle && t('survival.startsAt', { time: fmt(delay) })].filter(Boolean).join(' · ')}</small>
                <BuildEditor b={b} survival hideSource cycle={cycle} update={build => updateHealer(b.id, { build })} />
                {b.skill > 0 && <div className={css.fields}>
                  {healerSkillCycle(b) && <SkillTiming label={t('survival.healerTiming', { name: profile(b).name })} cycle={cycle}
                    change={value => updateHealer(b.id, { cycle: value })} />}
                  {(!cycle || !healerSkillCycle(b)) && <SkillStart value={delay} label={t('survival.healerStart', { name: profile(b).name })}
                    change={value => updateHealer(b.id, { delay: value })} />}
                </div>}
              </details>
            </article>
          ))}
        </section>
      </div>
      <div className={css.right}>
        <SurvivalPlot result={result} duration={duration} setDuration={setDuration}
          hasHealers={healers.length > 0} missing={t(enemy && !attackType ? 'survival.chooseType.missing' : 'survival.chooseBoth')} />
        <details className={css.panel}>
          <summary>{t('survival.assumptions')}</summary>
          <p>{t('survival.assumptions.1')}</p>
          <p>{t('survival.assumptions.2')}</p>
        </details>
      </div>
    </div>
  );
}
