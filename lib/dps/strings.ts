import { defineText, formatMessage, SOURCE_LANGUAGE } from '../i18n/siteText';

/**
 * What the DPS model says about a build: source names, notes, conditions and event labels.
 * The model returns these as kinds (`say`) or record text (`named`), and the page words them
 * through this catalogue, so a site language can replace the English later.
 */
export const DPS_MODEL_TEXT = defineText('dps-model', 'DPS Calculator: model notes', {
  // A build at a glance.
  'rank.level': 'Lv {level}',
  'rank.mastery': 'M{level}',
  'build.level': 'E{elite} Lv {level}',
  'build.potential': 'P{potential}',
  'build.skill': 'S{slot} {rank}',
  'build.module': '{name}{stage}',
  'build.noModule': 'No module',
  'build.targets': '{count} targets',

  // What a build attacks or heals with when no named source applies.
  'source.normalAttack': 'Normal attack',
  'source.normalHeal': 'Normal heal',
  'source.noNormalAttack': 'No normal attack',
  'source.talentAura': 'Talent aura',
  'source.regenerationAura': 'Regeneration aura',
  'source.directHealing': 'Direct healing',
  'source.groupHeal': 'Instant group heal',
  'source.skillAttacks': 'Skill attacks',
  'source.tokenActivation': '{name} activation',
  'source.tokenAura': '{name} aura',
  'source.tokenAttack': '{name} attack',
  'source.bloodsWhisperTick': 'Blood’s Whisper tick',

  // Named damage sources.
  'source.chen.1': 'Sheathed Strike',
  'source.chen.2': 'Chi Xiao · Unsheath',
  'source.chen.3': 'Chi Xiao · Shadowless',
  'source.volley': '{shots}-shot volley',
  'source.chargedVolley': 'Charged three-shot volley',
  'source.chargedStrike': 'Charged strike',
  'source.chargedTripleStrike': 'Charged triple strike',
  'source.twoStrikes': 'Two strikes',
  'source.primaryAndSplash': 'Primary and splash hits',
  'source.sensorySpiritTick': 'Sensory Spirit tick',
  'source.retaliation': 'Retaliation',
  'source.crackingDamStack': 'Cracking Dam stack',
  'source.empoweredAttack': 'Empowered attack',
  'source.burningFieldTick': 'Burning field tick',
  'source.trueDamageAura': 'True damage aura',
  'source.oldDayRemnant': 'Old Day Remnant',
  'source.ammunitionHit': 'Ammunition hit',
  'source.allyCentredPulse': 'Ally-centred pulse',
  'source.paralysisOverflow': 'Paralysis overflow',
  'source.primaryChainHit': 'Primary chain hit',
  'source.resonanceCollapse': 'Resonance Collapse',
  'source.goldenEcstasy': 'Golden Ecstasy',
  'source.requiemMassAttack': 'Requiem Mass attack',
  'source.liberalTangoAura': 'Liberal Tango aura',
  'source.blockedEnemyAura': 'Blocked enemy aura',
  'source.glueTick': 'Glue tick',
  'source.conveyorTick': 'Conveyor tick',
  'source.fireWave': 'Fire wave',
  'source.whirlpoolTick': 'Whirlpool tick',
  'source.s2Pulse': 'S2 pulse',
  'source.grzmotMine': 'Grzmot Mine',
  'source.trapDetonation': 'Trap detonation',
  'source.welcomeMat': 'Welcome Mat and follow-up shots',
  'source.countergambitCast': 'Countergambit cast',
  'source.bloodyOpusOpening': 'Bloody Opus opening attack',
  'source.nightRaidOnDeploy': 'Night Raid on deploy',
  'source.anchorThrow': 'Anchor throw',

  // Notes on a named damage source.
  'note.chen.sameTarget': 'All slashes land on the same target.',
  'note.oneTarget': 'One target.',
  'note.angel.shots': 'Each shot is mitigated separately.',
  'note.angel.charged': 'One charged attack.',
  'note.phonor': 'During the deployment talent window. Outside it the robot loses the fixed injury and fragility.',
  'note.caledo': 'One blocked target. Outgoing Rampage only.',
  'note.graceb': 'Before the first kill of a target in Paralysis fallout.',
  'note.spirit': 'Direct attack or spirit only. Burst-entry talents and ongoing fallout are separate events.',
  'note.philae': 'One retaliation against a blocked attacker, before receiving injury. Limited by the skill cooldown of {cooldown} s.',
  'note.tanya': 'Consumes one stored stack when struck while blocking.',
  'note.threye': 'One target outside Integrated Strategies.',
  'note.bobb': 'Field only, on a grounded target.',
  'note.mlyss': 'Muelsyse herself. The copied operator determines Flowing Shape’s damage.',
  'note.skadi2': 'One aura on one enemy. The Seaborn can add a second overlapping damage aura.',
  'note.logos': 'Primary hit on an already debuffed enemy. Random Lexical Evolution hits are separate.',
  'note.ebnhlz': 'One remnant detonation. Placement and stored charges determine how many connect.',
  'note.blaze2.field': 'One field on one target, excluding direct attacks.',
  'note.blaze2.pulse': 'One target beside the chosen ally. Excludes the separate talent hit on burst entry.',
  'note.mantra.overflow': 'One excess stack on the target. Requires gaining Paralysis above the skill limit.',
  'note.mantra.chain': 'One target, before jumps.',
  'note.cello.held': 'The charge is held while the target is in fallout.',
  'note.cello.1': 'Burst timing estimates start with full charges and an aura tick at first contact. Casts use the attack interval, with 1 SP/s and no animation lockout. Charges replenish during fallout.',
  'note.cello.2': 'One target. Timing includes her attacks and aura. Allied hits are excluded.',
  'note.cello.aura': 'One aura tick per second while the target stays in range.',
  'note.yu': 'Target is blocked by Yu.',
  'note.thumpy': 'Unblocked target, zero talent stacks. Secondary hits from other allies are excluded.',
  'note.thorns': 'Melee primary strike. Venom ticks and conversion are separate sources.',
  'note.vvana': 'One attack during the first skill activation.',
  'note.oxi': 'Single lane, zero idle stacks, before overload.',
  'note.clemnt': 'Unenhanced hit. Burst-triggered ammunition is a separate event.',
  'note.cairn': 'Target is blocked. S2 pulse and talent aura shown individually.',
  'note.ela': 'Applies crowd control or Fragile. The mine itself deals zero HP damage.',
  'note.trap': 'One ground target, one trap, owner ATK at placement. No chained explosions or previous trap stacks.',
  'note.rfrost': 'The enemy triggers one trap inside Frost’s attack range. Each follow-up shot applies DEF independently.',
  'note.phatom': 'Full charges on deployment. Each of Phantom’s own attacks spends one charge.',
  'note.custom': 'Custom estimate using the build’s base ATK and the entered damage values.',
  'note.archive.splash': 'Nearby enemies take half the primary attack’s raw damage. Uses defenses before the RES debuff.',
  'note.archive.cluster': 'Assumes enemies are grouped within every blast.',
  'note.archive.mlynr': 'Full trait stacks at activation, before kills. Kazimierz follow-up damage is separate.',
  'note.archive.amiya': 'All projectiles hit one enemy.',
  'note.archive.lord': 'Assumes ranged attacks.',
  'note.archive.spreadshooter': 'Assumes enemies outside the boosted row.',
  'note.summon.window': 'Tick rate only during the summon’s active damage window. Redeployment and lure travel are excluded.',
  'note.token.one': 'One summon.',
  'note.token.owner': 'Scales from the owner’s ATK.',
  'note.token.own': 'Uses the summon’s own level-scaled ATK.',
  'note.token.active': 'Skill active.',

  // Notes on healing.
  'heal.skadi2': 'One ally in Skadi’s or her Seaborn’s range. Overlapping ranges share the same regeneration.',
  'heal.haruka.first': 'First activation.',
  'heal.haruka.later': 'Second activation onward. The skill stays active.',
  'heal.haruka.arts': 'The Arts hit after healing depends on HP actually restored.',
  'heal.haruka.bubble': 'Healing when a bubble pops',
  'heal.monstr.reconstruction': 'Assumes Reconstruction is deployed next to Mon3tr and both chains can reach the same allies. Per heal shows one chain. HPS and total include both chains. Reconstruction’s own healing is excluded.',
  'heal.monstr.chain': 'Assumes the chain starts on an ally. Healing falls off on each bounce.',
  'heal.agoat2.barrier': 'Instant group heal with one shared Elemental Injury barrier.',
  'heal.agoat2.pulses': 'Per heal sums all five pulses. The same eligible allies share each sequence.',
  'heal.agoat2.mist': 'HPS includes sustained Replenishing Mist on the allies reached.',
  'heal.lumen.cleanse': 'Each heal cleanses a status and spends one of {ammo} ammo. Quick Fix heals are excluded.',
  'heal.lumen.ordinary': 'Ordinary heals spend no ammo. The skill stays active until cancelled or the ammo is spent. Quick Fix heals are excluded.',

  // The conditions a build assumes.
  'condition.abyssalAlly': 'Abyssal Hunter in range',
  'condition.twoAllies': 'Two allies in range',
  'condition.firstActivation': 'First activation',
  'condition.laterActivation': 'Second activation onward',
  'condition.injuredAlly': 'Ally with Elemental Injury',
  'condition.cleanses': 'Every heal cleanses',
  'condition.noStatus': 'No status to cleanse',
  'condition.distantAlly': 'Distant ally',
  'condition.cheapAlly': 'Ally costs 10 DP or less',
  'condition.allyBelowHalf': 'Ally below 50% HP',
  'condition.maxTenacity': 'Maximum Tenacity',
  'condition.minTenacity': 'Minimum Tenacity',
  'condition.lastStand': 'Last stand',
  'condition.outsideLastStand': 'Outside last stand',
  'condition.control.none': 'No control',
  'condition.control.one': 'Slow or Bind',
  'condition.control.both': 'Slow and Bind',
  'condition.maxAspd': 'Maximum ASPD stacks',
  'condition.initialAspd': 'Initial ASPD',
  'condition.groundEnemy': 'Ground enemy in range',
  'condition.aerialTarget': 'Aerial target',
  'condition.defIgnoreStacks': '{count} DEF ignore stacks',
  'condition.targetBlocked': 'Target blocked',
  'condition.afterRevival': 'After revival',
  'condition.phantomAlone': 'No adjacent allies · clone undeployed',
  'condition.enhancedTrap': 'Enhanced trap',
  'condition.trapInRange': 'Target within attack range',
  'condition.trapOutOfRange': 'Target outside attack range',

  // Extra damage a source causes.
  'effect.talentHit': 'Talent hit',
  'effect.talentTick': 'Talent tick',
  'effect.lexicalEvolution': 'Lexical Evolution',
  'effect.venom': 'Venom',
  'effect.flowingShape': 'Flowing Shape talent',
  'effect.ammunitionExplosion': 'Ammunition explosion',
  'effect.glueHit': 'Ally hit on glue',
  'effect.firstContact': 'First-contact talent',
  'effect.when.burnBurst': 'Per Burn burst in talent range',
  'effect.when.paralysis': 'Per Paralysis trigger',
  'effect.when.necrosisSecond': 'Per second after hitting a target in Necrosis fallout',
  'effect.when.necrosisProc': 'Per talent proc against a target in Necrosis fallout',
  'effect.when.nervousSecond': 'Per second against a melee enemy in Nervous Impairment fallout',
  'effect.when.corrosionModule': 'Per Corrosion burst in range with the module talent unlocked',
  'effect.when.corrosionAmmo': 'Per Corrosion burst with ammunition',
  'effect.when.allyPhysical': 'Per other ally’s physical damage instance, unblocked',
  'effect.when.firstContact': 'Per second for the first-contact duration',

  // What a figure is measured per.
  'basis.attack': 'per attack',
  'basis.volley': 'per volley',
  'basis.tick': 'per tick',
  'basis.pulse': 'per pulse',
  'basis.wave': 'per wave',
  'basis.cast': 'per cast',
  'basis.activation': 'per activation',
  'basis.detonation': 'per detonation',
  'basis.retaliation': 'per retaliation',
  'basis.stack': 'per stack',
  'basis.trigger': 'per trigger',
  'basis.deployment': 'per deployment',
  'basis.cycleAverage': 'per attack (cycle average)',
  'basis.mixed': 'per attack, tick or use',
  'dps.skill': 'Skill DPS',
  'dps.attack': 'Attack DPS',
  'dps.mixed': 'DPS',

  // How many strikes a first burst takes.
  'burst.count.attack': '{count} attacks',
  'burst.count.volley': '{count} volleys',
  'burst.count.tick': '{count} ticks',
  'burst.count.pulse': '{count} pulses',
  'burst.count.wave': '{count} waves',
  'burst.count.cast': '{count} casts',
  'burst.count.activation': '{count} activations',
  'burst.count.detonation': '{count} detonations',
  'burst.count.retaliation': '{count} retaliations',
  'burst.count.stack': '{count} stacks',
  'burst.count.trigger': '{count} triggers',
  'burst.count.deployment': '{count} deployments',
  'burst.count.injury-event': '{count} injury events',

  // The SilverAsh deployment timeline.
  'deploy.allyDeployed': 'Ally deployed',
  'deploy.nightRaidHit': 'Night Raid hit',
  'deploy.bloodyOpus': 'Bloody Opus · {charges} charges',
  'deploy.allySkill': 'Ally skill active',
  'deploy.storedStrike': 'Stored S2 strike {number}',
  // Game terms the model and the PNG name.
  'tier.Grunt': 'Grunt',
  'tier.Elite': 'Elite',
  'tier.Boss': 'Boss',
  'damageType.Physical': 'Physical',
  'damageType.Arts': 'Arts',
  'damageType.True': 'True',
  'damageType.Elemental': 'Elemental',
  'damageType.Injury': 'Injury',
  'element.none': 'None',
  'element.necrosis': 'Necrosis',
  'element.burn': 'Burn',
  'element.corrosion': 'Corrosion',
  'element.nervousImpairment': 'Nervous Impairment',
  'element.rampage': 'Rampage',

  // The comparison PNG.
  'image.brand': 'ARKPEDIA  /  DPS CALCULATOR',
  'image.seconds': '{value} s',
  'image.sourceAtk': '{atk} source ATK',
  'image.repeats': 'Repeats every {seconds}',
  'image.damage': '{damage} damage {basis}',
  'image.dps': '{dps} {label}',
  'image.injury': '{injury} injury {basis}',
  'image.injuryRate': '{rate} injury per second',
  'image.component': '{amount} {type} HP',
  'image.recipients': '{count, plural, one {# ally} other {# allies}}',
  'image.heal.perSequence': '{amount} per sequence',
  'image.heal.perHeal': '{amount} per heal',
  'image.heal.every': 'every {seconds}',
  'image.heal.onCast': '{amount} HP on cast',
  'image.heal.barrier': '{amount} shared Elemental Injury barrier',
  'image.heal.regeneration': '{amount} regeneration per second',
  'image.heal.elemental': '{amount} Elemental Injury recovery per second',
  'image.heal.perPop': '{amount} per pop',
  'image.heal.hps': '{amount} HPS',
  'image.heal.perActivation': '{amount} HP per activation',
  'image.splash': '{amount} adjacent-target injury {basis}',
  'image.periodic': '{amount} additional injury per second',
  'image.empowered': 'Empowered attack · {hits} hits of {damage} HP and {injury} injury',
  'image.summon': 'Blood’s Whisper · full summon · {ticks} ticks · {damage} Arts HP · {injury} potential injury',
  'summon.bloodsWhisper': 'Blood’s Whisper',
  'image.burst.belowThreshold': '{label} · below threshold during this window',
  'image.burst.none': '{label} · no burst from this source',
  'image.burst.toBurst': '{count} to burst',
  'image.burst.first': 'first {seconds}',
  'image.burst.recovery': 'recovery {seconds}',
  'image.burst.next': 'next interval {seconds}',
  'image.burst.once': 'one burst this window',
  'image.fallout': 'Fallout · {count} × {amount} elemental HP',
  'image.rampage': 'Rampage fallout · ramps to 2,110 elemental damage per second before resistance over 15 s',
  'image.effect': '{label} · {amount} {type} · {condition}',
  'image.def': '{value} DEF',
  'image.res': '{value} RES',
  'image.injuryRes': '{value} injury RES',
  'image.elementalRes': '{value} elemental RES',
  'image.probe': 'Probe · {probe}',
  'image.threshold': '{value} injury threshold',
  'image.activeBurst': 'Active burst · {element}',
  'image.timeline': 'Deployment timeline',
  'image.allyAtk': '{atk} ally ATK',
  'image.hp': '{amount} HP',
  'image.footer.healing': 'Builds use 100% trust. Healing assumes the affected allies can receive the full heal. Timed totals estimate one skill activation.',
  'image.footer.damage': 'Builds use 100% trust. DPS averages the source while active. Burst timing starts at first contact with an empty gauge on one surviving target.',
  'image.error.create': 'Your browser could not create the PNG.',
  'image.error.save': 'Your browser could not save this PNG.',
});

export type ModelKey = keyof typeof DPS_MODEL_TEXT.messages;
type ModelParams = Record<string, string | number | ModelText>;
/** One sentence or label the model says: a kind the page words, or record text shown as it is. */
export type ModelText = { key: ModelKey; params?: ModelParams } | { text: string };
export type ModelSaying = ModelText | readonly ModelText[] | null | undefined;
/** Words one model message, as a page's `t` does. */
export type ModelFormat = (key: ModelKey, params?: Record<string, string | number>) => string;

export const say = (key: ModelKey, params?: ModelParams): ModelText => (params ? { key, params } : { key });
/** Text from a record, such as a skill or module name, that the catalogue does not word. */
export const named = (text: string): ModelText => ({ text });

/** Words what the model said, joining several pieces with `separator`. */
export function wordModel(format: ModelFormat, saying: ModelSaying, separator = ' '): string {
  if (!saying) return '';
  const one = (text: ModelText): string => {
    if ('text' in text) return text.text;
    if (!text.params) return format(text.key);
    const params: Record<string, string | number> = {};
    for (const [name, value] of Object.entries(text.params)) params[name] = typeof value === 'object' ? one(value) : value;
    return format(text.key, params);
  };
  return 'key' in saying || 'text' in saying ? one(saying as ModelText)
    : (saying as readonly ModelText[]).map(one).filter(Boolean).join(separator);
}

const english: ModelFormat = (key, params) => formatMessage(DPS_MODEL_TEXT.messages[key], params, SOURCE_LANGUAGE);
/** The English the model says, for tests and for keys that must not change with the language. */
export const inEnglish = (saying: ModelSaying, separator = ' ') => wordModel(english, saying, separator);

const elementKeys: Record<string, ModelKey> = {
  None: 'element.none', Necrosis: 'element.necrosis', Burn: 'element.burn', Corrosion: 'element.corrosion',
  'Nervous Impairment': 'element.nervousImpairment', Rampage: 'element.rampage',
};
/** An Elemental Injury by its game name, as the model and target presets store it. */
export const elementText = (element: string): ModelText => elementKeys[element] ? say(elementKeys[element]) : named(element);
