import { withContentPage } from '@/lib/content/server';
import { Fragment, useCallback, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import PageHeader from '@/components/ui/PageHeader';
import BetaLabel from '@/components/ui/BetaLabel';
import NumberInput from '@/components/ui/NumberInput';
import ActionPopover from '@/components/ui/ActionPopover';
import XButton from '@/components/ui/XButton';
import PageMeta from '@/components/layout/PageMeta';
import { toolJsonLd } from '@/lib/seo/structuredData';
import Image from '@/components/content/ContentImage';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import ComparisonPlot, { activeWindow, color, fmt, Pick, procCaption } from '@/components/dps/ComparisonPlot';
import {
  calculate,
  createBuild as buildFromProfile,
  type Profile,
  profile,
  selectedModule,
  type Build,
  type Target,
  initialTarget,
  threshold,
  burstThreshold,
} from '@/lib/dps/calculator';
import { firstBurst, fallout } from '@/lib/dps/breakpoints';
import { healingMeasures } from '@/lib/dps/healing';
import OperatorShortcuts from '@/components/operators/OperatorShortcuts';
import BuildSearch, { operatorChoice } from '@/components/dps/BuildSearch';
import BuildEditor, { CombatConditions, CustomSkillDamage, DamageSource, TargetsHit } from '@/components/dps/BuildEditor';
import SurvivalWorkspace from '@/components/dps/SurvivalWorkspace';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import type { EnemyPreset, EnemyLevel } from '@/lib/dps/enemyTargets';
import { useCalculatorRoster } from '@/lib/dps/useCalculatorRoster';
import { deploymentSequence } from '@/lib/dps/deployment';
import { targetControls, usesEnemyTarget } from '@/lib/dps/controls';
import { damageBasis, dpsLabel } from '@/lib/dps/damageLabels';
import { elementText, say } from '@/lib/dps/strings';
import { useDpsWords } from '@/components/dps/words';
import { useOfficialEnemyStageNames } from '@/lib/i18n/useOfficialRecordNames';
import { useRecordEditorialText } from '@/lib/i18n/useRecordEditorialText';
import css from '@/components/dps/Dps.module.css';

const range = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, i) => min + i);
function BuildDetails({ b, target }: { b: Build; target: Target }) {
  const { t, word } = useDpsWords();
  const r = calculate(b, target),
    burst = fallout(r.element, target);
  const basis = word(damageBasis(r));
  return (
    <div className={css.breakdown}>
      <p>
        {r.interval !== null ? t('details.sourceRepeats', { source: word(r.source), atk: fmt(r.sourceAtk), interval: fmt(r.interval) })
          : t('details.source', { source: word(r.source), atk: fmt(r.sourceAtk) })}
      </p>
      <dl>
        {Object.entries(r.components)
          .filter(([, v]) => v > 0)
          .map(([key, v]) => (
            <div key={key}>
              <dt>{t('details.component', { type: word(say(`damageType.${key as keyof typeof r.components}`)), basis })}</dt>
              <dd>{fmt(v)}</dd>
            </div>
          ))}
        {r.element && (
          <div>
            <dt>{t('details.buildup', { element: word(elementText(r.element)), basis })}</dt>
            <dd>{fmt(r.injury)}</dd>
          </div>
        )}
        {r.splash > 0 && (
          <div>
            <dt>{t('details.splash', { basis })}</dt>
            <dd>{fmt(r.splash)}</dd>
          </div>
        )}
        {r.periodic > 0 && (
          <div>
            <dt>{t('details.periodic')}</dt>
            <dd>{fmt(r.periodic)}</dd>
          </div>
        )}
        {r.empowered && (
          <div>
            <dt>{t('details.empowered')}</dt>
            <dd>
              {t('details.empowered.value', { hits: r.empowered.hits, damage: fmt(r.empowered.damagePerHit), injury: fmt(r.empowered.injuryPerHit) })}
            </dd>
          </div>
        )}
        {r.summon && (
          <div>
            <dt>{t('details.summon', { ticks: r.summon.ticks })}</dt>
            <dd>
              {t('details.summon.value', { damage: fmt(r.summon.damage), injury: fmt(r.summon.injury) })}
            </dd>
          </div>
        )}
        {burst && (
          <div>
            <dt>{t('details.fallout')}</dt>
            <dd>
              {t('details.fallout.value', { count: burst.count, amount: fmt(burst.perHit) })}
            </dd>
          </div>
        )}
        {r.element === 'Rampage' && (
          <div>
            <dt>{t('details.rampage')}</dt>
            <dd>
              {t('details.rampage.value')}
            </dd>
          </div>
        )}
        {r.effects.map((e, index) => (
          <div key={index}>
            <dt>
              {word(e.label)}
              <small>{word(e.condition)}</small>
            </dt>
            <dd>
              {t('details.effect', { amount: fmt(e.amount), type: word(say(`damageType.${e.type}`)) })}
            </dd>
          </div>
        ))}
      </dl>
      {r.note.length > 0 && <p>{word(r.note)}</p>}
    </div>
  );
}
function DamageComposition({ builds, target }: { builds: Build[]; target: Target }) {
  const palette = {
    Physical: 'var(--amber)',
    Arts: 'var(--rarity-4)',
    True: 'var(--text-bright)',
    Elemental: 'var(--teal)',
  };
  const { t, word } = useDpsWords();
  const rows = builds.map((b, index) => ({ b, index, result: calculate(b, target) }))
    .filter(({ result }) => result.available && result.damage > 0);
  if (!rows.length) return null;
  const max = Math.max(1, ...rows.map((row) => row.result.damage));
  return (
    <details className={css.panel}>
      <summary>{t('composition.title')}</summary>
      {rows.map(({ b, result, index }) => (
        <div key={b.id} className={css.composition}>
          <strong>
            {t('healing.row', { number: index + 1, name: profile(b).name })}
          </strong>
          <small>{t('composition.total', { damage: fmt(result.damage), basis: word(damageBasis(result)), source: word(result.source) })}</small>
          <div className={css.bar} aria-hidden="true">
            {Object.entries(palette).map(([type, background]) => (
              <i
                key={type}
                style={{
                  background,
                  width: (100 * result.components[type as keyof typeof palette]) / max + '%',
                }}
              />
            ))}
          </div>
          {result.damage > 0 && <small>
            {Object.entries(result.components)
              .filter(([, v]) => v > 0)
              .map(([type, v]) => t(`composition.part.${type as keyof typeof palette}`, { value: fmt(v) }))
              .join(' · ')}
          </small>}
        </div>
      ))}
    </details>
  );
}

function HealingBreakdown({ builds, results, allies }: { builds: Build[]; results: ReturnType<typeof calculate>[]; allies: number }) {
  const { t, word } = useDpsWords();
  const rows = results.flatMap((result, index) => result.healing ? [{ healing: result.healing, index }] : []);
  if (!rows.length) return null;
  return (
    <section className={css.panel}>
      <h2 className="section-title">{t('healing.title')}</h2>
      <div className={`${css.scroll} sidescroll`}>
        <table>
          <thead>
            <tr><th>{t('healing.build')}</th><th>{t('healing.direct')}</th><th>{t('healing.regen')}</th><th>{t(allies === 1 ? 'healing.hpsPerAlly' : 'healing.combinedHps')}</th></tr>
          </thead>
          <tbody>
            {rows.map(({ healing, index }) => {
              const b = builds[index];
              const { healingPerHeal, hps, totalHealing, directTargets, regenerationRate, elementalPerSecond } = healingMeasures(b, healing, allies);
              const hasNotes = healing.note.length > 0 || healing.conditional || healing.cast || elementalPerSecond !== null || healing.support;
              return (
                <Fragment key={b.id}>
                  <tr className={hasNotes ? css.healingWithNotes : undefined}>
                    <th scope="row">{b.skill ? t('healing.rowSkill', { number: index + 1, name: profile(b).name, slot: b.skill })
                      : t('healing.row', { number: index + 1, name: profile(b).name })}</th>
                    <td>
                      {healing.direct ? <>
                        {t(healing.direct.repeats ? 'healing.perSequence' : 'healing.perHeal', { amount: fmt(healingPerHeal) })}
                        <small>{t('healing.every', { interval: fmt(healing.direct.interval), count: directTargets })}</small>
                      </> : healing.cast ? <>
                        {healing.triggered ? t('healing.trigger', { amount: fmt(healingPerHeal) })
                          : directTargets === 1 ? t('healing.castOne', { amount: fmt(healingPerHeal) })
                          : t('healing.castMany', { amount: fmt(healingPerHeal), count: directTargets })}
                      </> : '—'}
                    </td>
                    <td>{regenerationRate ? fmt(regenerationRate) : '—'}</td>
                    <td>{fmt(hps)}
                      {totalHealing !== null && (!healing.cast || regenerationRate > 0) && <small>{t('healing.perActivation', { amount: fmt(totalHealing) })}</small>}
                    </td>
                  </tr>
                  {hasNotes && (
                    <tr>
                      <td colSpan={4}>
                        {healing.note.length > 0 && <small>{word(healing.note)}</small>}
                        {healing.injuryShield && <small>{t('healing.barrier', { amount: fmt(healing.injuryShield), duration: fmt(b.character.skills.find(skill => skill.slot === b.skill)?.ranks[b.rank - 1]?.duration ?? 0) })}</small>}
                        {healing.cast?.barrier && <small>{t('healing.barrier', { amount: fmt(healing.cast.barrier.amount), duration: fmt(healing.cast.barrier.duration) })}</small>}
                        {elementalPerSecond !== null && <small>{t('healing.elemental', { amount: fmt(elementalPerSecond) })}</small>}
                        {healing.support && <small>{t('healing.support', { maxHp: fmt(100 * healing.support.maxHp), reduction: fmt(100 * healing.support.injuryReduction) })}</small>}
                        {healing.conditional && (
                          <small>{t('healing.perPop', { label: word(healing.conditional.label), amount: fmt(healing.conditional.amount) })}</small>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Deployment({
  builds,
  target,
  roster,
  timelineRef,
}: {
  builds: Build[];
  target: Target;
  roster: Profile[];
  timelineRef: RefObject<HTMLTableElement | null>;
}) {
  const { t, word, rankLabel } = useDpsWords();
  const ss = builds.filter((b) => b.operator === 'svash2' && b.skill === 2);
  const [added, setAdded] = useState<Build[]>([]);
  const nextAlly = useRef(-1);
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const [firstAttack, setFirstAttack] = useState<number | null>(null);
  const allies = [...builds.filter((b) => b.operator !== 'svash2'), ...added];
  const choices = useMemo(
    () =>
      roster
        .filter((p) => p.id !== 'svash2')
        .map(operatorChoice)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [roster],
  );
  const [owner, setOwner] = useState(0),
    [ally, setAlly] = useState(0),
    [stacks, setStacks] = useState(2),
    [delay, setDelay] = useState(0);
  const s = ss.find((b) => b.id === owner) ?? ss[0],
    a = allies.find((b) => b.id === ally) ?? allies[0];
  if (!s) return null;
  const maxStacks = profile(s).skills.find((x) => x.slot === 2)!.ranks[s.rank - 1].max_stack_cnt;
  const label = (b: Build) => (b.id < 0 ? t('deploy.allyNumber', { number: added.indexOf(b) + 1 })
    : t('deploy.buildNumber', { number: builds.indexOf(b) + 1 }));
  const opts = (bs: Build[]) =>
    bs.map((b) => ({ value: String(b.id), label: t('deploy.option', { label: label(b), name: profile(b).name }) }));
  return (
    <details className={css.panel}>
      <summary>{t('deploy.title')}</summary>
      <p>
        {t('deploy.intro')}
      </p>
      <div className={css.add}>
        <BuildSearch
          operators
          label={t('deploy.addAlly')}
          placeholder={t('deploy.searchAll')}
          choices={choices}
          pick={(id) => {
            const build = buildFromProfile(roster.find((p) => p.id === id)!, nextAlly.current--);
            setAdded((prev) => [...prev, build]);
            setAlly(build.id);
          }}
        />
      </div>
      {a && (
        <>
          <div className={css.controls}>
            <Pick label={t('deploy.silverAsh')} value={s.id} options={opts(ss)} change={(v) => setOwner(+v)} />
            <Pick label={t('deploy.ally')} value={a.id} options={opts(allies)} change={(v) => setAlly(+v)} />
            <Pick
              label={t('deploy.storedCasts')}
              value={Math.min(stacks, maxStacks)}
              options={range(0, maxStacks)}
              change={(v) => setStacks(+v)}
            />
            {profile(a).skills.find((x) => x.slot === a.skill)?.manual && (
              <Pick
                label={t('deploy.activateAfter', { slot: a.skill })}
                value={delay}
                options={[0, 0.9, 1.1, 1.5, 5]}
                change={(v) => setDelay(+v)}
              />
            )}
          </div>
          {a.id < 0 && (
            <details key={a.id}>
              <summary>{t('deploy.editBuild', { name: profile(a).name })}</summary>
              <BuildEditor
                b={a}
                update={(updated) => setAdded((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))}
              />
              <button
                className="btn btn-sm"
                onClick={() => setAdded((prev) => prev.filter((b) => b.id !== a.id))}
              >
                {t('deploy.removeAlly')}
              </button>
            </details>
          )}
          {a.operator === 'phatom' && a.skill === 2 && (
            <div className={css.controls}>
              <Pick
                label={t('deploy.phantomFirst')}
                value={firstAttack ?? 'none'}
                options={[
                  { value: 'none', label: t('deploy.noAttacks') },
                  ...[0, 0.5, 1, 1.2, 1.4].map((v) => ({ value: String(v), label: t('unit.seconds', { value: v }) })),
                ]}
                change={(v) => setFirstAttack(v === 'none' ? null : +v)}
              />
            </div>
          )}
          <details key={'atk-' + a.id} open={!profile(a).skills.some(skill => !skill.useArchiveAction) || undefined}>
            <summary>{t('deploy.customAtk')}</summary>
            <label className={css.field}>
              {t('deploy.atkAtImpact')}
              <input
                type="number"
                min="0"
                step="any"
                placeholder={t('deploy.auto')}
                value={overrides[a.id] ?? ''}
                onChange={(e) => setOverrides({ ...overrides, [a.id]: e.target.value })}
              />
            </label>
            <small>
              {t('deploy.customAtkHint')}
            </small>
          </details>
          <table
            ref={timelineRef}
            aria-label={a.skill
              ? t('deploy.aria.skill', { owner: builds.indexOf(s) + 1, ownerName: profile(s).name, ally: label(a), allyName: profile(a).name,
                slot: a.skill, rank: rankLabel(a.rank), stacks: Math.min(stacks, maxStacks) })
              : t('deploy.aria', { owner: builds.indexOf(s) + 1, ownerName: profile(s).name, ally: label(a), allyName: profile(a).name,
                stacks: Math.min(stacks, maxStacks) })}
          >
            <thead>
              <tr>
                <th>{t('deploy.time')}</th>
                <th>{t('deploy.event')}</th>
                <th>{t('deploy.allyAtk')}</th>
                <th>{t('deploy.hpDamage')}</th>
              </tr>
            </thead>
            <tbody>
              {deploymentSequence(
                s,
                a,
                target,
                stacks,
                delay,
                firstAttack,
                overrides[a.id] ? Math.max(0, Number(overrides[a.id])) : null,
              ).map((e, index) => (
                <tr key={index}>
                  <td>{t('unit.seconds', { value: fmt(e.time) })}</td>
                  <td>{word(e.label)}</td>
                  <td>{fmt(e.atk)}</td>
                  <td>{e.damage ? fmt(e.damage) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            {[a.operator === 'phatom' && a.skill === 2 && t('deploy.phantomNote'), t('deploy.note')].filter(Boolean).join(' ')}
          </p>
        </>
      )}
    </details>
  );
}
interface CalculatorProps {
  listed?: boolean;
  profiles: Profile[];
  dataSource: string;
  enemies?: EnemyPreset[];
}

const modes = ['comparison', 'survival'] as const;
const modeId = 'calculator-mode';

export default function DpsCalculator(props: CalculatorProps) {
  const { t } = useDpsWords();
  const [mode, setMode] = useState<(typeof modes)[number]>('comparison');
  const [visitedSurvival, setVisitedSurvival] = useState(false);
  const hold = useSwitchHold(modeId);
  const { roster, profiles, error: rosterError, retry: retryRoster } = useCalculatorRoster(props.profiles);
  return (
    <>
      <PageMeta title={t('page.title')} path="/dps-calculator" noindex={!props.listed}
        description={t('page.description')}
        jsonLd={toolJsonLd({
          name: t('page.title'),
          description: t('page.description'),
          path: '/dps-calculator',
        })} />
      <PageHeader title={<>{t('page.title')} <BetaLabel /></>} eyebrow={t('page.eyebrow')} slim />
      <main className={css.page}>
        <Tabs id={modeId} label={t('page.modes')} options={modes.map(value => ({ value, label: t(`page.mode.${value}`) }))} value={mode} onChange={value => {
          if (value === mode) return;
          hold.capture();
          if (value === 'survival') setVisitedSurvival(true);
          setMode(value);
        }} />
        {rosterError && <p role="status">{t('page.rosterFailed')}{' '}
          <button type="button" className="ghost btn-sm" onClick={retryRoster}>{t('page.retry')}</button>
        </p>}
        <div ref={hold.ref} style={hold.style}>
          <div {...tabPanelProps(modeId, 'comparison')} hidden={mode !== 'comparison'} className={css.modePanel}>
            <DamageComparison {...props} profiles={profiles} enemyIcons={roster?.enemyIcons} enemySlugs={roster?.enemySlugs} />
          </div>
          <div {...tabPanelProps(modeId, 'survival')} hidden={mode !== 'survival'} className={css.modePanel}>
            {visitedSurvival && <SurvivalWorkspace profiles={profiles} enemyIcons={roster?.enemyIcons} enemySlugs={roster?.enemySlugs} />}
          </div>
        </div>
      </main>
    </>
  );
}

function DamageComparison({ profiles, dataSource, enemies = [], enemyIcons, enemySlugs }: CalculatorProps & {
  enemyIcons?: Record<string, string>;
  /** The roster's slugs by game id, for the enemies' official names; undefined until it arrives. */
  enemySlugs: Record<string, string> | undefined;
}) {
  const words = useDpsWords();
  const { t, word, rankLabel } = words;
  // An enemy's own name in the reader's language, by its game id (display only: search still
  // finds the English name, and the choice is still the id).
  const enemyNames = useOfficialEnemyStageNames(true);
  const officialEnemy = useCallback((id: string) => enemyNames.enemy(enemySlugs?.[id]), [enemyNames, enemySlugs]);
  const createBuild = (id: string, number: number) =>
    buildFromProfile(profiles.find((p) => p.id === id)!, number);
  const pickOps = useMemo(
    () =>
      [...profiles]
        .sort((a, b) => a.name.localeCompare(b.name, 'en'))
        .map(operatorChoice),
    [profiles],
  );
  const pickEnemies = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of enemies) {
      const key = e.name + '/' + e.code;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return enemies.map((e) => ({
      id: e.id,
      name: officialEnemy(e.id) ?? e.name,
      aliases: officialEnemy(e.id) ? [e.name] : undefined,
      code: e.code,
      icon: enemyIcons?.[e.id],
      detail: [e.code, word(say(`tier.${e.levels[0].tier}`)), counts.get(e.name + '/' + e.code)! > 1 ? e.id : '']
        .filter(Boolean)
        .join(' · '),
    }));
  }, [enemies, enemyIcons, word, officialEnemy]);
  const [enemy, setEnemy] = useState<EnemyPreset | null>(null);
  const [level, setLevel] = useState(0);
  const [formId, setFormId] = useState<string>();
  const [buildDrafts, setBuilds] = useState<Build[]>([]),
    [edit, setEdit] = useState<number | null>(null);
  const builds = useMemo(() => buildDrafts.map(build => {
    const character = profiles.find(p => p.id === build.operator);
    return character && character !== build.character ? { ...build, character } : build;
  }), [buildDrafts, profiles]);
  const [baselineChoice, setBaseline] = useState<number>();
  const [allies, setAllies] = useState(1);
  const timelineRef = useRef<HTMLTableElement>(null);
  // A build picked by key from the empty state's six: focus goes on to its Edit, as the six leave.
  const focusEdit = useRef<number | null>(null);
  const next = useRef(1),
    [targetInput, setTarget] = useState<Target>(initialTarget);
  const capabilities = useMemo(() => targetControls(builds), [builds]);
  const target = useMemo(() => targetInput.burst === 'None' || capabilities.bursts.includes(targetInput.burst)
    ? targetInput : { ...targetInput, burst: 'None' }, [targetInput, capabilities]);
  const baselineId = builds.some(build => build.id === baselineChoice) ? baselineChoice! : builds[0]?.id;
  const enemyLevel = enemy?.levels.find(row => row.level === level);
  const editorialText = useRecordEditorialText('record-dps');
  const defenseNote = enemyLevel?.defenseNote ? editorialText('defenses', 'note', enemyLevel.defenseNote) : null;
  const enemyForm = enemyLevel?.forms?.find(form => form.id === formId);
  const shownEnemy = enemy ? officialEnemy(enemy.id) ?? enemy.name : null;
  const enemyName = enemy ? [shownEnemy, enemy.code, t('target.level', { level })].filter(Boolean).join(' · ') : t('target.custom');
  const targetName = enemyForm ? enemyName + ' · ' + enemyForm.name : enemyName;
  const damageEnemy = enemyLevel?.hp
    ? { name: enemyName, hp: enemyLevel.hp, fight: enemyLevel.fight,
      forms: enemyLevel.forms, selectedForm: enemyForm?.id } : undefined;
  const targetResults = useMemo(() => builds.map(build => calculate(build, target)), [builds, target]);
  const hasModeledSource = targetResults.some(result => result.available && (!result.friendlyFire || result.damage > 0));
  const hasFriendlyFire = targetResults.some(result => result.friendlyFire);
  const hasDamageSource = targetResults.some(usesEnemyTarget);
  const multipleTargets = targetResults.some(result => result.targetCount > 1 || result.openingTargets > 1);
  const openingResults = useMemo(() => target.burst === 'None'
    ? targetResults : builds.map(build => calculate(build, { ...target, burst: 'None' })), [builds, target, targetResults]);
  const hasBuildup = (result: (typeof openingResults)[number]) =>
    result.injury > 0 || (result.summon?.injury ?? 0) > 0;
  function selectEnemy(preset: EnemyPreset, row: EnemyLevel, preferredForm?: string) {
    const form = row.forms?.find(entry => entry.id === preferredForm) ?? row.forms?.[0];
    setEnemy(preset);
    setLevel(row.level);
    setFormId(form?.id);
    setTarget({
      ...initialTarget,
      tier: row.tier,
      def: form?.def ?? row.def,
      res: form?.res ?? row.res,
      injuryRes: row.injuryRes,
      elementalRes: row.elementalRes,
    });
  }
  function add(items: Build[]) {
    if (!items.length) return;
    setBuilds((prev) => [...prev, ...items]);
  }
  const update = (value: Build) => setBuilds(previous => previous.map(build => build.id === value.id ? value : build));
  const tiers = ['Grunt', 'Elite', 'Boss'] as const;
  const columns = enemy || target.thresholdOverride ? [target.tier] : tiers;
  return (
    <>
        <div className={css.workspace}>
          <div className={css.left}>
            <section className={css.panel}>
              <div className={css.heading}>
                <h2 className="section-title">{t('builds.title')}</h2>
                <div className={css.controls}>
                  {hasModeledSource && <a className={'ghost btn-sm ' + css.chartJump} href="#damage-comparison">{t('builds.viewChart')}</a>}
                </div>
              </div>
              <div className={css.add}>
                <BuildSearch
                  operators
                  label={t('builds.add')}
                  placeholder={t('builds.search')}
                  choices={pickOps}
                  pick={(id) => add([createBuild(id, next.current++)])}
                />
              </div>
              {builds.map((b, index) => {
                const selected = b.character.skills.find(skill => skill.slot === b.skill);
                const result = targetResults[index];
                const healing = result.healing && healingMeasures(b, result.healing, allies);
                const healingValue = healing?.hps ?? healing?.healingPerHeal ?? null;
                const injuryRate = result.injuryRate ?? result.periodic;
                const quickResults = [
                  result.damage > 0 ? result.dps !== null ? t('amount.dps', { value: fmt(result.dps) })
                    : t('amount.damage.basis', { value: fmt(result.damage), basis: word(damageBasis(result)) })
                    : injuryRate > 0 ? t('amount.injuryRate', { value: fmt(injuryRate) })
                      : result.injury > 0 && t('amount.injury.basis', { value: fmt(result.injury), basis: word(damageBasis(result)) }),
                  result.friendlyFire && t('friendly.quick', { amount: fmt(result.friendlyFire.damage) }),
                  healingValue !== null && healingValue > 0 && t(healing?.hps != null ? 'amount.hps' : 'amount.healingPerHeal', { value: fmt(healingValue) }),
                  !healingValue && healing?.elementalPerSecond && t('quick.elementalPerSecond', { value: fmt(healing.elementalPerSecond) }),
                  !healingValue && !healing?.elementalPerSecond && healing?.elementalPerHeal &&
                    t('quick.elementalPerHeal', { value: fmt(healing.elementalPerHeal) }),
                  healing?.injuryBarrier != null && t('amount.injuryBarrier', { value: fmt(healing.injuryBarrier) }),
                ].filter(Boolean);
                const hasArchiveAction = !!selected?.archive?.actions[b.rank - 1];
                return (
                  <article key={b.id} className={css.build} style={{ '--build-colour': color(index) } as CSSProperties}>
                    <div className={css.buildHeader}>
                      <div className={css.row}>
                        <Image src={profile(b).icon ?? getOperatorIconPath(profile(b))} alt="" width={54} height={54} />
                        <div>
                          <strong>{profile(b).name}</strong>
                          <small>{[
                            t('builds.number', { number: index + 1 }),
                            word(say('build.level', { elite: b.elite, level: b.level })),
                            word(say('build.potential', { potential: b.potential })),
                            t('coverage.trust', { trust: b.trust ?? 100 }),
                            b.stage > 0 && word(say('build.module', { name: selectedModule(b)!.name, stage: b.stage })),
                          ].filter(Boolean).join(' · ')}</small>
                        </div>
                      </div>
                      <XButton label={t('builds.remove')} onClick={() => setBuilds(prev => prev.filter(x => x.id !== b.id))} />
                    </div>
                    {result.available && quickResults.length > 0 && <div className={css.quickRate}>
                      <strong>{quickResults.join(' · ')}</strong>
                      <small>{[activeWindow(b, result, words), procCaption(result, words, allies),
                        result.healing && !result.damage ? t('scenario.allies', { count: healing?.targets || healing?.elementalTargets || allies }) : [
                          result.components.Physical > 0 && t('target.def') + ' ' + fmt(target.def),
                          result.components.Arts > 0 && t('target.res') + ' ' + fmt(target.res),
                        ].filter(Boolean).join(' · ')].filter(Boolean).join(' · ')}</small>
                    </div>}
                    <DamageSource b={b} update={update} />
                    {result.friendlyFire && <label className={css.field + ' ' + css.allyDef}>{t('editor.allyDef')}
                      <NumberInput value={result.friendlyFire.def} min={0} max={9999} step={1}
                        onChange={event => update({ ...b, allyDef: Math.max(0, Math.min(9999, Math.round(event.target.valueAsNumber))) })} />
                    </label>}
                    <div className={css.buildToolbar}>
                      <div>
                        <small data-coverage={result.coverage}>{t(`coverage.${result.coverage}`)}</small>
                        <TargetsHit b={b} update={update} />
                      </div>
                      <div className={css.buildActions}>
                        <button type="button" className="ghost btn-sm" aria-expanded={edit === b.id}
                          ref={button => { if (button && focusEdit.current === b.id) { focusEdit.current = null; button.focus(); } }}
                          onClick={() => setEdit(edit === b.id ? null : b.id)}>{t('builds.edit')}</button>
                        <ActionPopover label={t('builds.more')} trigger={<span aria-hidden="true">···</span>} width={180} align="end">
                          <div className={css.buildMenu}>
                            <button type="button" className="ghost btn-sm" onClick={() => add([{ ...b, id: next.current++ }])}>{t('builds.duplicate')}</button>
                            {builds.length > 1 && <button type="button" className="filter-chip" aria-pressed={baselineId === b.id}
                              onClick={() => setBaseline(b.id)}>{t('builds.baseline')}</button>}
                          </div>
                        </ActionPopover>
                      </div>
                    </div>
                    {!result.available && <small>{t(b.skill ? 'editor.noModel' : 'coverage.unsupported')}</small>}
                    {selected?.useArchiveAction && !hasArchiveAction && <CustomSkillDamage b={b} update={update} />}
                    {edit === b.id && (
                      <BuildEditor
                        b={b}
                        update={update}
                        hideSource
                      />
                    )}
                    {result.available && !result.custom && <CombatConditions b={b} update={update} />}
                  </article>
                );
              })}
            </section>
            {(!builds.length || hasDamageSource) && <section className={css.panel}>
              <div className={css.heading}>
                <h2 className="section-title">{t('target.title')}</h2>
                {enemy && <strong lang={officialEnemy(enemy.id) ? enemyNames.lang : undefined}>{[shownEnemy, enemy.code].filter(Boolean).join(' · ')}</strong>}
              </div>
              {enemies.length > 0 && (
                <BuildSearch
                  label={t('target.find')}
                  placeholder={t('target.search')}
                  choices={pickEnemies}
                  pick={(id) => {
                    const preset = enemies.find((e) => e.id === id)!;
                    selectEnemy(preset, preset.levels[0]);
                  }}
                />
              )}
              {enemy && enemyLevel && (
                <>
                  <div className={css.preset}>
                    {enemy.levels.length > 1 && (
                      <Pick
                        label={t('target.enemyLevel')}
                        value={level}
                        options={enemy.levels.map((l) => l.level)}
                        change={(v) => selectEnemy(enemy, enemy.levels.find((l) => l.level === +v)!, formId)}
                      />
                    )}
                    {enemyForm && enemyLevel.forms && (
                      <Pick
                        label={t('target.enemyForm')}
                        value={enemyForm.id}
                        options={enemyLevel.forms.map(form => ({ value: form.id, label: form.name }))}
                        change={id => {
                          const form = enemyLevel.forms?.find(entry => entry.id === id);
                          if (!form) return;
                          setFormId(id);
                          setTarget(previous => ({ ...previous, def: form.def, res: form.res }));
                        }}
                      />
                    )}
                    <button className="btn btn-sm" onClick={() => setEnemy(null)}>
                      {t('target.customize')}
                    </button>
                  </div>
                </>
              )}
              <div className={css.controls}>
                {(['def', 'res', 'elementalRes', 'injuryRes'] as const).map((key, i) => capabilities.defenses.has(key) && (
                  <label key={key} className={css.field}>
                    {t(`target.${key}`)}
                    <input
                      type="number"
                      min="0"
                      readOnly={!!enemy}
                      max={i && !enemy ? 100 : undefined}
                      value={target[key]}
                      onChange={(e) =>
                        setTarget(previous => ({
                          ...previous,
                          [key]: Math.min(i ? 100 : Infinity, Math.max(0, Number(e.target.value))),
                        }))
                      }
                    />
                  </label>
                ))}
                {capabilities.recoveryTier && !enemy && !capabilities.buildup && (
                  <Pick label={t('target.tier')} value={target.tier}
                    options={tiers.map(tier => ({ value: tier, label: word(say(`tier.${tier}`)) }))}
                    change={value => setTarget(previous => ({ ...previous, tier: value as Target['tier'], thresholdOverride: undefined }))} />
                )}
              </div>
              {defenseNote && <small lang={defenseNote.lang}>{defenseNote.text}</small>}
              {(capabilities.bursts.length > 0 || capabilities.buildup) && (
                <details className={css.chartSettings}>
                  <summary>{t('target.scenario')}</summary>
                  <div className={css.controls}>
                    {capabilities.buildup && !enemy && (
                      <Pick label={t('target.tier')} value={target.tier}
                        options={tiers.map(tier => ({ value: tier, label: word(say(`tier.${tier}`)) }))}
                        change={value => setTarget(previous => ({ ...previous, tier: value as Target['tier'], thresholdOverride: undefined }))} />
                    )}
                    {capabilities.buildup && (
                      <label className={css.field}>
                        {t('target.threshold')}
                        <input type="number" min={1} max={10000} readOnly={!!enemy}
                          placeholder={String(threshold(target.tier))}
                          value={enemy ? burstThreshold(target) : (target.thresholdOverride ?? '')}
                          onChange={event => {
                            const n = event.currentTarget.valueAsNumber;
                            setTarget(previous => ({ ...previous, thresholdOverride: Number.isFinite(n) ? Math.min(10000, Math.max(1, n)) : undefined }));
                          }} />
                      </label>
                    )}
                    {capabilities.bursts.length > 0 && (
                      <Pick label={t('target.activeBurst')} value={target.burst}
                        options={['None', ...capabilities.bursts].map(burst => ({ value: burst, label: word(elementText(burst)) }))}
                        change={burst => setTarget(previous => ({ ...previous, burst }))} />
                    )}
                  </div>
                </details>
              )}
              {(enemy || targetInput !== initialTarget) && (
                <button type="button" className="ghost btn-sm" onClick={() => { setEnemy(null); setTarget(initialTarget); }}>
                  {t('target.reset')}
                </button>
              )}
            </section>}
          </div>
          <div className={css.right}>
            {!builds.length ? (
              <section className={css.panel}>
                <h2 className="section-title">{t('compare.title')}</h2>
                <p>{t('compare.empty')}</p>
                <OperatorShortcuts label={t('builds.add')} choices={pickOps} pick={(id, keyboard) => {
                  const build = createBuild(id, next.current++);
                  if (keyboard) focusEdit.current = build.id;
                  add([build]);
                }} />
              </section>
            ) : (
              <>
                {hasFriendlyFire && <section className={css.panel}>
                  <h2 className="section-title">{t('friendly.title')}</h2>
                  <div className={css.readings} aria-live="polite">
                    {targetResults.map(({ friendlyFire: shot }, index) => {
                      if (!shot) return null;
                      const b = builds[index];
                      return <div className={css.reading} key={b.id}>
                        <div className={css.resultLine}>
                          <Image src={profile(b).icon ?? getOperatorIconPath(profile(b))} alt="" width={48} height={48} />
                          <div>
                            <div className={css.resultName}>{t('healing.rowSkill', { number: index + 1, name: profile(b).name, slot: b.skill })}</div>
                            <small>{t(shot.rawPerHit - shot.def < shot.perHit ? 'friendly.floor' : 'friendly.formula', {
                              raw: fmt(shot.rawPerHit), def: fmt(shot.def), perHit: fmt(shot.perHit),
                            })}</small>
                          </div>
                          <div className={css.answer}>
                            <strong>{t('friendly.total', { amount: fmt(shot.damage) })}</strong>
                            <small>{t('friendly.shots', { hits: shot.hits, perHit: fmt(shot.perHit), total: fmt(shot.damage) })}</small>
                          </div>
                        </div>
                      </div>;
                    })}
                  </div>
                  <small>{t('friendly.note')}</small>
                </section>}
                {hasModeledSource ? <ComparisonPlot
                  timelineRef={timelineRef}
                  targetName={targetName}
                  targetNote={defenseNote?.text}
                  damageEnemy={damageEnemy}
                  enemyAttackInterval={enemyLevel?.attackInterval}
                  builds={builds}
                  target={target}
                  baselineId={baselineId}
                  allies={allies}
                  setAllies={setAllies}
                /> : !hasFriendlyFire && <section className={css.panel}><h2 className="section-title">{t('compare.title')}</h2>
                  <p>{t('compare.noModel')}</p>
                </section>}
                {hasDamageSource && <section className={css.panel}>
                  <h2 className="section-title">{t('breakdown.title')}</h2>
                  <div className={css.scroll}>
                    <table>
                      <thead>
                        <tr>
                          <th>{t('breakdown.build')}</th>
                          <th>{t('breakdown.damage')}</th>
                          <th>{word(dpsLabel(builds))}</th>
                          {capabilities.buildup && <><th>{t('breakdown.injury')}</th><th>{t('breakdown.injuryRate')}</th></>}
                        </tr>
                      </thead>
                      <tbody>
                        {builds.map((b, index) => {
                          const r = targetResults[index];
                          if (!usesEnemyTarget(r)) return null;
                          return (
                            <tr key={b.id}>
                              <th>
                                <details>
                                  <summary>
                                    {t('breakdown.row', { number: index + 1, name: profile(b).name, source: word(r.source) })}
                                  </summary>
                                  <BuildDetails b={b} target={target} />
                                </details>
                              </th>
                              <td>{fmt(r.damage)}<small>{word(damageBasis(r))}</small></td>
                              <td>{fmt(r.dps)}</td>
                              {capabilities.buildup && <>
                                <td>{fmt(r.injury)}<small>{word(damageBasis(r))}</small></td><td>{fmt(r.injuryRate)}</td>
                              </>}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <small>
                    {t(multipleTargets ? 'breakdown.note.multiple' : 'breakdown.note.single')}
                    {t('breakdown.note.dps')}
                  </small>
                </section>}
                <HealingBreakdown builds={builds} results={targetResults} allies={allies} />
              </>
            )}
          </div>
        </div>
        {openingResults.some(hasBuildup) && (
          <section className={css.panel}>
            <h2 className="section-title">{t('burst.title')}</h2>
            {columns.length === 1 && (
              <small>
                {[enemy?.name, word(say(`tier.${target.tier}`)), t('burst.toBurst', { amount: fmt(burstThreshold(target)) })]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            )}
            <div className={css.scroll}>
              <table>
                <thead>
                  <tr>
                    <th>{t('burst.source')}</th>
                    {columns.length === 1
                      ? (['injury', 'count', 'first', 'recovery', 'next'] as const).map(
                          (label) => <th key={label}>{t(`burst.${label}`)}</th>,
                        )
                      : columns.map((tier) => (
                          <th key={tier}>
                            {enemy
                              ? t('burst.column.enemy', { enemy: shownEnemy ?? enemy.name, tier: word(say(`tier.${tier}`)), threshold: fmt(burstThreshold({ ...target, tier })) })
                              : t('burst.column', { tier: word(say(`tier.${tier}`)), threshold: fmt(burstThreshold({ ...target, tier })) })}
                          </th>
                        ))}
                  </tr>
                </thead>
                <tbody>
                  {builds.flatMap((b, index) => {
                    const action = openingResults[index];
                    if (!hasBuildup(action)) return [];
                    const equipped = selectedModule(b);
                    const eliteScale = equipped?.name === 'RIT-X'
                      ? equipped.stages[b.stage - 1]?.trait.ep_damage_scale
                      : undefined;
                    const amountLabel = word(damageBasis(action));
                    const sources: ('build' | 'summon')[] =
                      action.summon && !b.plotSummon ? ['build', 'summon'] : ['build'];
                    return sources.map((source) => (
                      <tr key={b.id + source}>
                        <th>
                          {b.skill > 0 ? t('burst.row.skill', { number: index + 1, name: profile(b).name, slot: b.skill, rank: rankLabel(b.rank) })
                            : t('burst.row', { number: index + 1, name: profile(b).name })}
                          <small>{word(source === 'summon' ? say('summon.bloodsWhisper') : action.source)}</small>
                          {eliteScale && eliteScale > 1 && (
                            <small>{t('burst.ritx', { value: fmt((eliteScale - 1) * 100) })}</small>
                          )}
                        </th>
                        {columns.map((tier) => {
                          const r = firstBurst(b, { ...target, tier }, source);
                          if (columns.length === 1) {
                            const seconds = (time: number | null) => (time === null ? '—' : t('unit.seconds', { value: fmt(time) }));
                            return (
                              <Fragment key={tier}>
                                <td>
                                  {fmt(r.amount)} <small>{r.summon ? t('burst.perSummon') : amountLabel}</small>
                                </td>
                                <td>
                                  {r.count ? word(say(`burst.count.${r.unit}`, { count: r.count })) : r.limited ? t('burst.belowThreshold') : '—'}
                                </td>
                                <td>{seconds(r.seconds)}</td>
                                <td>{seconds(r.recovery)}</td>
                                <td>
                                  {r.limited && r.seconds !== null && r.repeat === null
                                    ? t('burst.once')
                                    : seconds(r.repeat)}
                                </td>
                              </Fragment>
                            );
                          }
                          return (
                            <td key={tier}>
                              {r.count ? word(say(`burst.count.${r.unit}`, { count: r.count })) : r.limited ? t('burst.belowThreshold') : '—'}
                              <small>
                                {t('burst.injuryAmount', { amount: fmt(r.amount), basis: r.summon ? t('burst.perSummon') : amountLabel })}
                              </small>
                              {r.seconds !== null && (
                                <small>
                                  {r.repeat !== null ? t('burst.firstAt.next', { time: fmt(r.seconds), next: fmt(r.repeat) })
                                    : t('burst.firstAt', { time: fmt(r.seconds) })}
                                </small>
                              )}
                              {r.recovery !== null && (
                                <small>
                                  {t(r.repeat === null && r.limited ? 'burst.recoveryValue.once' : 'burst.recoveryValue', { time: fmt(r.recovery) })}
                                </small>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ));
                  })}
                </tbody>
              </table>
            </div>
            <small>
              {t('burst.note')}
            </small>
          </section>
        )}
        {hasDamageSource && <DamageComposition builds={builds} target={target} />}
        <Deployment timelineRef={timelineRef} builds={builds} target={target} roster={profiles} />
        <details className={css.panel}>
          <summary>{t('formulas.title')}</summary>
          <p>
            {t('formulas.1')}
          </p>
          <p>
            {t('formulas.2')}
          </p>
          <p>{t('formulas.3')}</p>
          <p className="hint">
            <a
              href={dataSource
                .replace('raw.githubusercontent.com', 'github.com')
                .replace('/ArknightsGamedata/', '/ArknightsGamedata/tree/')}
            >
              {t('formulas.enTables')}
            </a>{' '}
            ·{' '}
            <a
              href={dataSource
                .replace('raw.githubusercontent.com', 'github.com')
                .replace('/ArknightsGamedata/', '/ArknightsGamedata/tree/')
                .replace('/en/', '/cn/')}
            >
              {t('formulas.cnTables')}
            </a>{' '}
            ·{' '}
            <a href="https://github.com/arkpedia/arkpedia-stage-simulator-standalone/blob/5ded8215ae50330577d031093d73aec8c992e811/server/sim/content/arkpedia-svash2.js">
              {t('formulas.deployment')}
            </a>
          </p>
        </details>
    </>
  );
}

async function reviewedCalculatorData() {
  const { default: archive } = await import('@/config/dps-profiles.json');
  return { profiles: archive.operators as unknown as Profile[], dataSource: archive.source };
}

export const getStaticProps = withContentPage<CalculatorProps>('/dps-calculator', async () => {
  const enemies = process.env.ARKPEDIA_EXPORT_CONTENT === '1'
    ? (await import('@/lib/dps/enemyTargets')).enemyTargets()
    // The Worker's build reads it from its static files (lib/content/shippedTable.ts): compiled
    // in, it was 0.45 MB of handler.mjs on 2026-12-15. The import stays in the other branch.
    : process.env.ARKPEDIA_WORKER === '1'
      ? await (await import('@/lib/content/shippedTable')).readShippedTable<EnemyPreset[]>('dps-enemy-presets.json')
      : (await import('@/data/dps-enemy-presets.json')).default as EnemyPreset[];
  return {
    props: {
      enemies,
      ...await reviewedCalculatorData(),
    },
  };
}, {
  bundledWhenUnpublished: true,
  finalize: async props => {
    const { readPublicPageVisibility } = await import('@/lib/page-visibility/store');
    const visibility = await readPublicPageVisibility();
    // Reviewed profiles belong to the deployed calculator, as in Trends.
    // The live content release can still carry a snapshot from the previous build.
    return { ...props, ...await reviewedCalculatorData(), listed: visibility.listed.includes('dps') };
  },
});
