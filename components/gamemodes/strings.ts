import { defineText } from '@/lib/i18n/siteText';

/**
 * The Stronghold Protocol companion's own text: its page, its setup steps, its controls and
 * the guide's written advice (kukki's tips, kept in kukki's words).
 *
 * The game's own words stay records: operator, alliance, item, strategy and enemy group names,
 * effect texts and boss names come from the season's data and are printed as they are. So do
 * the mode's own terms inside a sentence (Dispatch, Funds, Star, Committed), until the game-term
 * glossary carries them from the clients.
 *
 * The companion also has a tip language of its own (strongholdCompanionText.ts) with thirteen
 * languages for the tips, the setup sentences and the button labels. Its tables are keyed by
 * these messages' keys: a reader who picks a language there reads those tables, anyone else
 * reads this catalogue in the site's language.
 */
export const STRONGHOLD_TEXT = defineText('stronghold', 'Stronghold companion', {
  // The companion's own page.
  'page.metaTitle': 'Stronghold companion',
  'page.metaDescription': 'A one-screen companion for a Stronghold Protocol run: the enemies you drew, the plan for each alliance you are building, and what your board can already do.',
  'page.mode': 'Stronghold Protocol',
  'page.crumb': '// Run companion',
  'page.title': 'Run Companion',
  'page.sub': 'One screen for a run in progress. On a phone this page IS the companion; on a desktop the Stronghold page opens it in a window or a tab of its own.',
  'page.ontop': 'A tab can’t sit above the game. On Chrome or Edge, the Stronghold page’s {button} button opens one that does — otherwise keep this on a second screen, or beside a windowed game.',
  'page.ok': 'OK',

  // The launcher on the Stronghold Protocol page.
  'launch.name': 'Stronghold Companion',
  'launch.kind': 'Tool',
  'launch.about': 'A small companion app that keeps track of your run and recommends operators, from Kukkikaze’s own experience of the mode.',
  'launch.pipTitle': 'Picture-in-Picture: a small window the system keeps above the game, so it stays readable while you play.',
  'launch.close': 'Close',
  'launch.onTop': 'On top',
  'launch.tabTitle': 'An ordinary browser tab, which you can drag to another screen. It will not stay above the game.',
  'launch.newTab': 'New tab',
  'launch.unavailable': 'Always-on-top is unavailable in this browser.',
  'launch.failed': 'Could not open the pop-out: {detail}',
  'launch.keepOpen': 'Leave this tab open — the companion is drawn by it.',

  // The button labels the companion's tip language also covers.
  'button.setup': 'Setup',
  'button.newPlayer': 'New Player',
  'button.reset': 'Reset',
  'button.resetSure': 'Sure? Reset all',
  'button.collapse': 'Collapse',
  'button.showTip': 'Show Tip',
  'button.tips': 'Tips',
  'button.icons': 'Icons',
  'button.descriptions': 'Descriptions',
  'button.owned': 'Owned',
  'button.recommended': 'Recommended',
  'button.filler': 'Filler',
  'button.return': 'Return',
  'button.backToRun': 'Back to run',
  'button.startRun': 'Start run',
  'button.guide': 'Guide',
  'button.gotIt': 'Got it',

  // The controls around them.
  'control.smaller': 'Smaller',
  'control.defaultSize': 'Back to the default size',
  'control.bigger': 'Bigger',
  'control.dismissHint': 'Dismiss hint',
  'control.openUp': 'Open it back up',
  'control.guideTitle': 'How the mode itself is played',
  'control.newPlayerOn': 'Back to the full tool',
  'control.newPlayerOff': 'A simpler starting point: pick up to three core alliances and see just their star operators',
  'control.resetArmed': 'Press again to clear the run',
  'control.resetTitle': 'Clear the run and start a new one',
  'control.collapseTitle': 'Shrink to a strip',
  'control.showTipTitle': 'Show the current tip again',
  'control.tipsOn': 'Tips are on — turn them off',
  'control.tipsOff': 'Tips are off — turn them on',
  'control.icons': 'Alliance icons',
  'control.iconsOn': 'Alliance icons are on — hide the sigils and combos over the portraits',
  'control.iconsOff': 'Alliance icons are off — show the sigils and combos over the portraits',
  'control.descriptionsOn': 'Descriptions are on — hide what each alliance does',
  'control.descriptionsOff': 'Descriptions are off — show what each alliance does',
  'control.tipLanguageTitle': 'Tips are in {language} — view them in another language',
  'control.tipLanguage': 'Tip language: {language}',
  'control.stepLanguageTitle': 'Reading in {language} — read this step in another language',
  'control.stepLanguage': 'Language: {language}',
  'control.hideOwned': 'Hide owned operators',
  'control.showOwned': 'Show every operator marked so far',
  'control.showLevel': 'Show LVL {tier}',
  'control.returnTitle': 'Close {alliance} and show the Tier shelf again',

  // The Dispatch level bands and the alliance rows.
  'band.level': 'LVL {tier}',
  'band.label': 'LVL {tier}, rounds {rounds}',
  'band.title': 'LVL {tier} — rounds {rounds}',
  'kind.core': 'Core',
  'kind.addOn': 'Add-on',
  'kind.coreLower': 'core',
  'kind.addOnLower': 'add-on',
  'strip.empty': 'Stronghold',
  'term.funds': 'Funds',

  // Setup, in three steps.
  'setup.step': 'Step {step} of 3',
  'setup.pools': 'Enemy groups',
  'setup.selected': '{count} selected',
  'setup.none': 'none selected',
  'setup.poolsSay': 'Select the 2 (solo simulation) or 3 (team simulation) enemy groups that appear in your run.',
  'setup.boss': 'Boss',
  'setup.bossLabel': '{boss}, {hp} HP',
  'setup.bossTitle': '{boss} — {hp} HP',
  'setup.bans': 'Restricted alliances',
  'setup.restricted': '{count} restricted',
  'setup.noBans': 'none',
  'setup.bansSay': 'Select the alliances that are restricted. You can come back to this during the run — the {setup} button reopens on this step.',
  'setup.allow': 'Allow {alliance} again ({count} operators come back)',
  'setup.capCores': 'A run can restrict {count} cores; allow one back first',
  'setup.capAddOns': 'A run can restrict {count} add-ons; allow one back first',
  'setup.ban': 'Ban {alliance} ({count} more operators drop out)',
  'setup.strategy': 'Strategy',
  'setup.strategySay': 'Select the strategy you are using.',
  'setup.deadLabel': '{leader}, favours {alliances}, which you restricted',
  'setup.deadTitle': '{leader} — favours {alliances}, which you restricted',
  'setup.back': '‹ Back',
  'setup.skipTitle': 'Go straight to the run — Setup reopens whenever you want it',
  'setup.skip': 'Skip',
  'setup.needPools': 'Select the 2 or 3 enemy groups in your run first',
  'setup.next': 'Next ›',

  // What a drawn enemy group asks of the squad.
  'needs.Flying': 'Needs anti-air',
  'needs.Frequency': 'Needs multi-target or poison',
  'needs.Elements': 'Needs elemental healing',
  'needs.Continuous': 'Needs healing',
  'needs.Invisible': 'Needs block',
  'needs.said': '{pool}. {needs}',
  'boss.title': '{boss} — {hp} HP',
  'boss.label': 'Boss: {boss}, {hp} HP',

  // An operator's portrait, said in full for a screen reader.
  'face.tier': '{operator}, Tier {tier}',
  'face.noAlliance': 'no alliance',
  'face.commit': 'commit unit',
  'face.recommended': 'recommended',
  'face.copiedBy': 'copied by {operator}',
  'face.feeding': 'feeding the committed core {core}',
  'face.got': 'got',
  'face.join': ', ',
  'face.summary': '{operator} · Tier {tier}',
  'face.marked': '{operator} marked as got',
  'face.unmarked': '{operator} unmarked',

  // An alliance chip.
  'ally.count': '{alliance} · {count}',
  'ally.countOf': '{alliance} · {count} of {needed}',
  'ally.active': 'active',
  'ally.committed': 'committed',
  'ally.advised': 'advised add-on',
  'ally.banned': 'banned',
  'ally.onlyThis': 'showing only this',
  'ally.picked': 'picked',
  'ally.unpick': '{alliance} — press to un-pick',
  'ally.pick': '{alliance} — press to pick (up to three)',
  'ally.showAll': 'showing only this — press to show all',
  'ally.showOnly': 'press to show only this',
  'ally.join': ' · ',

  // The Damazti Isomorph badge.
  'isomorph.equipped': '{count, plural, one {# Damazti Isomorph pair equipped — click to remove} other {# Damazti Isomorph pairs equipped — click to remove}}',
  'isomorph.mark': 'Damazti Isomorph + {item} — click to mark one equipped',
  'isomorph.more': 'One more Isomorph pair equipped (maximum x3)',
  'isomorph.tip': 'If you have equipped someone with the Damazti Isomorph Pair, click the pair to activate it. Click the x1/x2 counter to raise it further or click the pair again to remove it.',

  // An alliance's block.
  'block.restrictedTitle': 'Restricted this run — these are the members you can still reach through another alliance',
  'block.restricted': 'Restricted',
  'block.scales': 'scales with stacks',
  'block.sellOff': 'Sell these off — {cores} is the run now.',
  'block.activationEnough': 'Activation is Enough',
  'block.goodWith': 'Good With',
  'block.helpsAny': 'Helps any alliance',
  'copier.label': '{copier}, copies {operator}',
  'copier.restEnds': 'copies their When Rest Phase ends attribute',
  'copier.restStarts': 'copies their When entering Rest Phase attribute',
  'copier.obtained': 're-fire their When obtained attribute',
  'copier.inBattle': 'adds a stack whenever they add stacks in battle',
  'copier.title': '{copier} — {why}',
  'copier.why': '{copier} {why}',

  // New Player mode.
  'newPlayer.start': 'If you’re a new player, it would be ideal to pick core alliances to play and switch around when you’re done playing them. Try choosing up to three now. The tool will then advise who you should borrow.',
  'newPlayer.borrow': 'The first 20 highlighted are who you should borrow, the rest are not possible unless you have available slots.',
  'newPlayer.overflow': '+{count} more beyond the first {cap}, greyed out above.',

  // The one-time hints.
  'hint.tips': 'If you feel confident from here, you can turn off tips from now on.',
  'hint.descriptions': 'Descriptions can bloat up the interface of this helper, turn it off when you\'re ready to stop seeing it.',

  // kukki's tips: one per Dispatch tier, then what the board itself says.
  'tip.tier.I': 'Right now, you do not have to commit to any core alliances. However, you can aim early for Swift, Agile, Raid (40/50 stacks can buff all operators), and Aid (gives stacks to all active alliances later). Click on the four add-on alliances above to see who you can get. From Round 1 to 5, there are no bad choices, freely choose anyone, but having more operators to use up the deployment limit helps to win more. Do not go for triple copies (promote) until Dispatch Level 3. Get out of Dispatch Level 1 as fast as possible. Ideally by Round 2, which you can upgrade the Dispatch Level and buy an item. Leaking is okay, even when in co-op, think of leaks as leaking early to become stronger for later (hopefully).',
  'tip.tier.II': 'You still do not have to commit to any core alliances. Thumbs Up operators are good at stacking their specific alliances. You can get them to lean into core or add-on alliances, but again, you are not locking yourself to any alliances yet. Get out of Dispatch Level 2 as fast as possible as you want to access better alliance stackers quicker.',
  'tip.tier.III': 'You may try for triple copies (promote) now. From Dispatch Level 3 to 4, you need to hunt for Star operators. These are \'Committed\' operators that makes you play into the core alliance. As long as you receive one, you can fully send it into playing that core alliance. Greyed out operators are not recommended to obtain until you have found the \'Committed\' operators that synergizes with them via the alliances.',
  'tip.tier.IV': 'You need to aggressively hunt for \'Committed\' operators (the Star operators). If you are in co-op mode, please pay attention to your teammates team\'s that they\'re committing towards so as to not play the same alliance as them. Operator pools are shared in this game mode.',
  'tip.star1': 'You can now play into this core alliance. You may still pick another \'Committed\' operator if you want to make a sudden switch. Once you have found 3 operators, you can lock down this alliance.',
  'tip.star2': 'You have 2 \'Committed\' operators, please remove/sell one to decide on which core you want to play.',
  'tip.locked': 'This core alliance has been locked down successfully. Happy hunting for the full team!',
  'tip.unlocked': 'This core alliance has not been locked down yet, you need to get the \'Committed\' operator to truly sink in. Else you may need to make a sudden switch now by finding another \'Committed operator of a different core alliance.',

  // kukki's tip for each core alliance, keyed by the alliance's name folded to letters.
  'tip.core.yan': 'Yan relies on continuously getting units, which would need a lot of funds. Investor, Marvel and Foresight are great pairings for this. Arcane is a good late-game pairing. Consider Damazti Cluster and Arcane Arts Circle on Blaze the Igniting Spark or Yu.',
  'tip.core.sargon': 'Sargon farms stacks via skill activations especially Philae, Gavial the Invincible and Titi. Precision is naturally triggered from Titi and Passenger, while Swift is extremely popular to boost skill activations.',
  'tip.core.victoria': 'Victoria wants multiple tiers and items. Getting a variety of units is ideal. Foresight and Marvel are great pairings for Victoria to buy units and items more aggressively. Precision is a good late-game pairing. Consider Damazti Cluster and Precision Scope on Vina Victoria, Horn, Blaze the Igniting Spark and Mint. Agile is a consideration to enjoy higher ATK and higher speed.',
  'tip.core.laterano': 'Laterano relies on exhaustion on ammunition especially with Mostima. Precision can naturally occur in Laterano, while Agile is a consideration to make units exhaust bullets quicker. Durable may be considered for extra health due to the fragility of Laterano units.',
  'tip.core.aegir': 'Ægir relies on consumption of others to stack hard. Resilient, Raid and Durable are good add-ons to consider.',
  'tip.core.siracusa': 'Siracusa relies on refreshes to stack. Marvel can naturally occur in Siracusa. Once attaining Aroma and Angelina, hunt for free refreshes to stack more. Swift, Raid and Foresight are additional considerations.',
  'tip.core.kazimierz': 'Kazimierz relies on multiple deployments. Raid is almost vital for Kazimierz due to Blemishine and Nearl the Radiant Knight, Resilient is a considerable add-on.',
  'tip.core.kjerag': 'Kjerag relies on freezing within range and also obtaining more units. Swift can naturally occur in Kjerag. Agile is a strong consideration for faster freezing. Investor, Foresight, Arcane are additional considerations for the team.',

  // The Guide panel: how the mode itself is played.
  'guide.solo': 'Solo',
  'guide.coop': 'Co-op',
  'guide.roundByRound': 'Round by round',
  'guide.livesHead': 'Losing lives is allowed',
  'guide.lives': 'It is okay to lose lives as long as you do not lose them all. Leaking is a legitimate strategy in Stronghold Protocol.',
  'guide.livesCoop': 'It is okay to lose lives as long as you do not lose them all. Leaking is a legitimate strategy here -- you can build up while your allies clear for the moment. Just help them back after.',
  'guide.poolHead': 'The operator pool is shared',
  'guide.pool': 'There is a set number of every operator in the game. Two people chasing copies of the same unit can still be fine, but the odds of seeing your third copy get worse. Three people on the same units and the game can disintegrate -- so watch what your allies are building and build differently.',
  'guide.reposition': 'Do not keep your units in the same position all the time. Repositioning is crucial against the different types of enemies.',
  'guide.round1': 'Choose any two units and try to win the stage',
  'guide.round2a': 'Upgrade to Dispatch Level 2',
  'guide.round2b': 'Buy the previous round’s item by freezing it, or the current round’s',
  'guide.round3': 'Buy more units to attempt winning the round',
  'guide.round4a': 'Pursue Dispatch Level 3',
  'guide.round4b': 'Buy more units with the coins left',
  'guide.round4c': 'Activate and stack Aid, Agile, Swift and/or Raid with good low-tier units',
  'guide.round4d': 'Do not chase triple copies until Dispatch Level 3',
  'guide.round6a': 'Pursue Dispatch Level 4',
  'guide.round6b': 'Stack Raid, Aid, Agile and/or Swift to the 40 (50 for Raid) that pays the sweeter bonus',
  'guide.round6c': 'Watch for Commit operators: the best farmers for a core or add-on. Getting one plans the direction of the run',
  'guide.round6d': 'Commit beats Leaning for turbo-sizing a squad',
  'guide.round8a': 'Pursue Dispatch Level 5',
  'guide.round8b': 'Commit to the lock-down alliance and one or more stacked add-ons, finding the bridge units that count for both',
  'guide.round10': 'The game is yours to control. Enjoy the stacks and work out how you want to reach the peak of your teams',
});

export type StrongholdMessage = keyof typeof STRONGHOLD_TEXT.messages & string;
