// Editorial instructions follow each season's linked guide and English in-game choices.
// Preserve step order: the run's original steps identify saved checklist progress.
export interface GuideItem {
  id: string;
  kind?: 'optional' | 'avoid';
  how: string;
  name?: string;
  icon?: string;
  description?: string;
}

export interface GuideStep {
  title: string;
  tip?: string;
  items?: GuideItem[];
  itemsHint?: string;
  optional?: boolean;
}

export interface EndingGuide {
  art?: string;
  steps: GuideStep[];
}

function art(bgId: string) {
  return `/content-art/integrated-strategies/cg/${bgId}.webp`;
}

function avoid(item: GuideItem): GuideItem {
  return { ...item, kind: 'avoid' };
}

const cloudPaint: GuideItem = {
  id: 'rogue_5_relic_final_1',
  how: 'Take the board from A Game of Weiqi. Burn it at Pathfinder and win Clarity to receive Cloud & Paint.',
};
const inklessScroll: GuideItem = {
  id: 'rogue_5_relic_final_6',
  how: 'Buy the Unsealed Case at Trade. At a Scout node, choose “Apply for a case-carrier” and send an operator into the scroll.',
};
const littleMoji: GuideItem = {
  id: 'rogue_5_relic_final_8',
  how: 'Take the Memory Scope from a Tavern to Wander into Wonderland. Choose “Gaze at the instrument” and win Recorded Memory.',
};

const wornPuppet: GuideItem = {
  id: 'rogue_1_relic_m16',
  how: 'After clearing Crimson Finale on Formal Investigation, find Reprieve? Choose to look closer, losing 1 Hope and 1 Max Hope, then pick up the puppet.',
};
const realization: GuideItem = {
  id: 'rogue_1_relic_m21',
  how: 'Take the free outfit in Attending a Banquet, then Stand-in Actor after the Floor 3 boss. Enter the doors at A Gathering of Followers.',
};
const actOne: GuideItem = {
  id: 'rogue_1_relic_n02',
  how: 'Win Bound by Self in Don’t Disturb Them by Floor 3. From Floor 4, inspect the writing at Revenge Story and win Observation.',
};

// Foldartals and Lingerers are route items, outside the planner's relic catalogue.
// Use the client item IDs with the lowercase keys in the image archive.
function routeItem(id: string, name: string, description: string, how: string): GuideItem {
  return { id, name, description, how, icon: `/content-art/integrated-strategies/itempic/${id.toLowerCase()}.webp` };
}

const scarVoid = 'Unlock Balanced Benefit in Cross-cultural Comparison. At Lost and Found, accept 4 Collapse for an unusual Foldartal. You get both pieces.';
const helm: GuideItem = {
  id: 'rogue_3_relic_boss_1',
  how: 'Pair Scar and Void from Lost and Found to create Shattered Omen. Enter the new node and choose “Search the camp”.',
};
const gift: GuideItem = {
  id: 'rogue_3_relic_boss_2',
  how: 'Get Routeweave Net at Scout, then follow the next floor’s bottom path through an Emergency Operation. Hold the altar flower in Pessimist’s Cage.',
};
const fluid: GuideItem = {
  id: 'rogue_3_relic_boss_4b',
  how: 'Bring Horizon Invitation to an Encounter outside the Secluded Passage. Show it in Change and win Illusions in the Sand.',
};

const timeAndLight: GuideItem = {
  id: 'rogue_4_relic_final_4',
  how: 'Refresh a node with Prophet Horn, spend 2 Plans in Truth to Be Told and pull the trigger in The Dissident’s Sound.',
};
const karma: GuideItem = {
  id: 'rogue_4_relic_final_6',
  how: 'Take the Petal from Lost and Found to Face-Off. Spend 2 Plans, then beat Padmasana of Rebirth in The Boat Home.',
};
const endlessKey: GuideItem = {
  id: 'rogue_4_relic_final_11',
  how: 'Defeat Finale Cadence after accepting the vision in Omen in the Void. In All or Nothing, forge a key with Despair, Salvation or Stasis.',
};
const rollingAncestors: GuideItem = {
  id: 'rogue_4_relic_explore_7',
  kind: 'optional',
  how: 'Spend 2 Plans on “Resist as best as you can” in Desire to Express. This makes the Floor 5 boss harder. Skip it for a first clear.',
};
const coronation = 'Choose “The two of them crowning each other” at Coronation. You receive both Lingerers together.';

export const endingGuides: Record<string, EndingGuide> = {
  ro_ending_1: {
    art: art('24_rl01'),
    steps: [
      {
        title: 'Take the ordinary route to Floor 5',
        tip: 'For your first clear, play Formal Investigation to unlock the next route. No special items are needed. Leave the puppet, the banquet outfit and the writing alone.',
        items: [avoid(wornPuppet), avoid(realization), avoid(actOne)],
      },
      {
        title: 'Defeat Lucian in The Point of No Return',
        tip: 'This is the default Dreadful Foe on Floor 5. Winning the fight ends the run.',
      },
    ],
  },
  ro_ending_2: {
    art: art('24_rl02'),
    steps: [
      {
        title: 'Clear Crimson Finale on Formal Investigation',
        tip: 'On your next run, visit Encounter nodes. Save 1 Hope for the puppet and 3 Life Points if you want to weaken the boss.',
      },
      {
        title: 'In Reprieve? choose to look closer and pick up the puppet',
        tip: 'This costs 1 Hope and 1 Max Hope. Keep looking for Encounters if you want to stop the boss from healing.',
        items: [wornPuppet],
      },
      {
        title: 'Disable Big Sad Lock’s self-healing',
        optional: true,
        tip: 'In Crazy Puppets, shield the puppet three times for 3 Life Points and take the scissors. Find Reprieve (without the question mark) and ask for a name.',
        items: [
          {
            id: 'rogue_1_relic_m17',
            how: 'Carry the Worn-out Puppet into Crazy Puppets. Choose “Shield the puppet” three times, then “Take it”.',
          },
          {
            id: 'rogue_1_relic_m18',
            how: 'Carry Useless Scissors into Reprieve. Choose “Ask their name” to get the note before the Floor 5 boss.',
          },
        ],
      },
      {
        title: 'Win All I Ask of You on Floor 5',
        tip: 'Skip the two items that open Floor 6. If you missed the note, you can still win by dealing damage faster than Big Sad Lock can heal.',
        items: [avoid(realization), avoid(actOne)],
      },
    ],
  },
  ro_ending_3: {
    art: art('24_rl03'),
    steps: [
      {
        title: 'Clear Ridiculous Comedy on Formal Investigation',
        tip: 'On your next run, prioritize Encounters early. You need the banquet before the Floor 3 boss.',
      },
      {
        title: 'Get the outfit, then take Stand-in Actor',
        tip: 'Choose “Get a free outfit” in Attending a Banquet. After the Floor 3 boss, select Stand-in Actor from the rewards.',
        items: [
          { id: 'rogue_1_relic_m19', how: 'Accept the free outfit at the Attending a Banquet encounter before the Floor 3 boss.' },
          { id: 'rogue_1_relic_m20', how: 'Defeat the Floor 3 boss with the Mantle of the Wrongly Condemned, then pick Stand-in Actor.' },
        ],
      },
      {
        title: 'Enter the doors at A Gathering of Followers',
        tip: 'With Stand-in Actor, look for this Encounter and choose “Swing the doors open and walk in”. Check for Abrupt Realization and skip Act 1.',
        items: [realization, avoid(actOne)],
      },
      {
        title: 'Clear Floor 5, then win Twisted Every Way',
        tip: 'Abrupt Realization extends the run to Floor 6. Defeat the Dreadful Foe there.',
      },
    ],
  },
  ro_ending_4: {
    art: art('24_rl04'),
    steps: [
      {
        title: 'Finish a Formal Investigation run after Expansion II',
        tip: 'On your next run, enter Encounters on Floors 1–3. Both special Encounters on this route lead straight into combat.',
      },
      {
        title: 'Find Don’t Disturb Them by Floor 3',
        tip: 'Choose “Get closer and eavesdrop” and win Bound by Self. Once you reach Floor 4, it is too late to start this route.',
        items: [{ id: 'rogue_1_relic_n01', how: 'Eavesdrop at Don’t Disturb Them before leaving Floor 3. Win Bound by Self for Dance of the Condemned.' }],
      },
      {
        title: 'From Floor 4, find Revenge Story',
        tip: 'Choose “See what they’re writing” and win Observation for Act 1. Leave the doors closed in A Gathering of Followers.',
        items: [actOne, avoid(realization)],
      },
      {
        title: 'Clear Floor 5, then win New Chapter',
        tip: 'Act 1 opens Floor 6. Defeat the Dreadful Foe there to finish Silent Chapter.',
      },
    ],
  },
  ro2_ending_1: {
    art: art('pic_rogue_2_48'),
    steps: [{
      title: 'Defeat the Dreadful Foe in Curse of Cognition on Floor 5',
      tip: 'Play Surging Waves to unlock the next route. No special items are needed. Stay silent in Delusions of Lunacy and leave The Beginning to keep the default ending.',
    }],
  },
  ro2_ending_2: {
    art: art('pic_rogue_2_49'),
    steps: [
      {
        title: 'Clear Precious Days on Surging Waves',
        tip: 'On your next run, visit Encounters and keep 2 Hope for a guaranteed way to recruit the knight.',
      },
      {
        title: 'Find Delusions of Lunacy and recruit the knight',
        tip: '“Rage” costs 2 Hope and 2 Max Hope. Alternatively, choose “Call out” and roll at least 2. Check for Breath of the Tide.',
        items: [{ id: 'rogue_2_relic_grace_83', how: 'Choose “Rage” in Delusions of Lunacy, or spend a die roll on “Call out” and roll 2 or higher.' }],
      },
      {
        title: 'Keep the Tide-Hunt Knight alive through Floor 4',
        tip: 'Protect him every time he appears. If Regressed Rocinante appears in your collection, this ending is no longer possible on this run.',
        items: [{ id: 'rogue_2_relic_grace_84', kind: 'avoid', how: 'You receive this automatically if the Tide-Hunt Knight falls. Start a new run to try this ending again.' }],
      },
      {
        title: 'Reduce the boss’s DEF by 80%',
        optional: true,
        tip: 'Choose “Break free” in The Knight Persists by Floor 4. Your allied knight also loses 80% DEF, so keep him safe until Floor 5.',
        items: [{ id: 'rogue_2_relic_grace_86', how: 'While the knight is alive, find The Knight Persists on or before Floor 4 and choose “Break free”.' }],
      },
      {
        title: 'Defeat the Last Knight in Fate’s Favored Child',
        tip: 'On Floor 5 the knight becomes your opponent. Avoid the garden in Caerula Animus and the Sublimation rewards that extend the run to Floor 6.',
      },
    ],
  },
  ro2_ending_3: {
    art: art('pic_rogue_2_50'),
    steps: [
      {
        title: 'Clear Age of the Silence on Surging Waves',
        tip: 'On your next run, visit Encounters. You need two in order, with at least 20 Light left for the second.',
      },
      {
        title: 'Dive into the abyss in The Beginning',
        tip: 'Bishop’s Research costs an extra 5 Light after every battle. Prioritize Encounters until you find Caerula Animus.',
        items: [{ id: 'rogue_2_relic_curse_7', how: 'Choose “Decide to dive into the abyss” in The Beginning. Asking about Caerula starts another route.' }],
      },
      {
        title: 'Choose “Search the garden” in Caerula Animus',
        tip: 'Enter with at least 20 Light. Go straight to the garden. You lose 50 Light and a random operator gains a Rejection, but Floor 6 opens.',
        items: [
          { id: 'rogue_2_relic_curse_8', how: 'Carry Bishop’s Research and keep 20 or more Light for the Caerula Animus encounter. Search the garden.' },
          { id: 'rogue_2_relic_grace_87', kind: 'optional', how: 'After obtaining Caerula Animus, look for Paean. Take the Hunters’ artifacts for two Revelations.' },
        ],
      },
      {
        title: 'Clear Floor 5, then win Destiny of We Many',
        tip: 'The final Dreadful Foe is on Floor 6. You can proceed even if you never saw Paean.',
      },
    ],
  },
  ro2_ending_4: {
    art: art('pic_rogue_2_55'),
    steps: [
      {
        title: 'Complete a Surging Waves run after Expansion II',
        tip: 'On your next run, look for The Beginning in Encounter nodes. All three Light ranges can reach this ending.',
      },
      {
        title: 'In The Beginning, ask about Caerula',
        tip: 'Caerula Memory removes 100 Light and gives a random operator a Rejection. If you find Caerula Ritual, shut down the process for 30 Light or take Caerula Arbor to recover Light in battle.',
        items: [
          { id: 'rogue_2_relic_curse_9', how: 'Choose the “Caerula” question in The Beginning. Diving into the abyss starts a different route.' },
          { id: 'rogue_2_relic_curse_10', kind: 'optional', how: 'With Caerula Memory, choose “Make no changes” at Caerula Ritual. Battles without Life Point loss then restore 15 Light each.' },
        ],
      },
      {
        title: 'Take the available reward in Sublimation',
        tip: 'Your Light determines the reward. Take it even if your Light is 0 to open Floor 6.',
        itemsHint: 'You receive one of these three.',
        items: [
          { id: 'rogue_2_relic_grace_88', how: 'At 90–100 Light, select the response about fulfilling the Doctor’s request in Sublimation.' },
          { id: 'rogue_2_relic_grace_89', how: 'At 50–89 Light, select “Let time answer” in Sublimation.' },
          { id: 'rogue_2_relic_grace_90', how: 'At 0–49 Light, select the response about We Many in Sublimation.' },
        ],
      },
      {
        title: 'Clear Floor 5, then win Glory of Humanity',
        tip: 'Defeat the Dreadful Foe on Floor 6 to finish Stella Caerula.',
      },
    ],
  },
  ro3_ending_1: {
    art: art('pic_rogue_3_31'),
    steps: [
      {
        title: 'Choose “Proceed” at Crossing Sami’s Arm on Floor 5',
        tip: 'Leave the helmet off. Skip the altar flower at Pessimist’s Cage and the invitation at Change to keep the run on Floor 5.',
        items: [avoid(gift), avoid(fluid)],
      },
      {
        title: 'Win Lofty Silverfrost',
        tip: 'At Braving Nature 12 or higher the boss stage may be Ice-Cold Image. Both lead to this ending.',
      },
    ],
  },
  ro3_ending_2: {
    art: art('pic_rogue_3_32'),
    steps: [
      {
        title: 'Clear To Talk with the Mountains',
        tip: 'Before your next run, unlock Balanced Benefit in Cross-cultural Comparison so Lost and Found can appear.',
      },
      {
        title: 'Get Scar and Void at Lost and Found, then declare them together',
        tip: 'Accept 4 Collapse for the unusual Foldartal. Target an adjacent node to the right before Crossing Sami’s Arm. A Dreadful Foe wastes the pair.',
        items: [
          routeItem('rogue_3_totem_boss2_a', 'Scar', 'Selects an adjacent node to the right. Pair with Void.', scarVoid),
          routeItem('rogue_3_totem_boss2_b', 'Void', 'Turns the selected node into Shattered Omen. Pair with Scar.', scarVoid),
        ],
      },
      {
        title: 'Enter Shattered Omen and search the camp',
        tip: 'Take the Treescar Helm. When you reach Crossing Sami’s Arm on Floor 5, choose “Put on the helmet”.',
        items: [helm],
      },
      {
        title: 'Clear Sami’s Entropy on Floor 5',
        tip: 'Skip the items that open another floor. At Braving Nature 12 or higher, Hollow Visage may replace Sami’s Entropy.',
        items: [avoid(gift), avoid(fluid)],
      },
    ],
  },
  ro3_ending_3: {
    art: art('pic_rogue_3_33'),
    steps: [
      {
        title: 'Clear Winterfall',
        tip: 'Before your next run, unlock Accurate Observation in Cross-cultural Comparison so Scout nodes can appear.',
      },
      {
        title: 'At Scout, choose “Solicit Valarqvin’s opinion”',
        tip: 'On the next floor, take the bottom path and win the Emergency Operation. This leads to Pessimist’s Cage.',
        items: [{ id: 'rogue_3_relic_boss_2b', how: 'After clearing Winterfall, visit a Scout node and ask Valarqvin for her opinion. Plan for extra enemies from now on.' }],
      },
      {
        title: 'Choose “Hold the altar flower” in Pessimist’s Cage',
        tip: 'Take Boundless Gift for 3 more Collapse. Skip Dimensional Fluid, then clear Floor 5 to reach Floor 6.',
        items: [gift, avoid(fluid)],
      },
      {
        title: 'Win Gardener on Floor 6',
        tip: 'At Braving Nature 12 or higher the stage may be Sentinel. Either win completes this route.',
      },
    ],
  },
  ro3_ending_4: {
    art: art('pic_rogue_3_35'),
    steps: [
      {
        title: 'Complete a run after Expansion II, then look for Horizon Invitation',
        tip: 'On your next run, check the Rogue Trader. If you see the invitation, buy it for 1 Originium Ingot.',
        items: [{ id: 'rogue_3_relic_boss_4a', how: 'Check the Rogue Trader for a 1-Ingot invitation. It can also appear as a random reward.' }],
      },
      {
        title: 'Enter an Encounter outside the Secluded Passage',
        tip: 'The invitation turns it into Change. Choose “Display the Horizon Invitation” and win Illusions in the Sand. After Floor 5 or 6 you will reach Dust of Eternity.',
        items: [fluid],
      },
      {
        title: 'Prepare for the three decisions in Reconstruction',
        tip: 'Reserve 3 Anti-Interference Index, 50 Ingots and 20 Hope. You can trade the helm instead of Ingots or the gift instead of Hope. Missing a payment gives a penalty, but you can continue.',
        itemsHint: 'Optional substitutes for a payment',
        items: [
          { id: 'rogue_3_relic_explore_6', kind: 'optional', how: 'Look for Amma’s Affection at shops or as a random reward. “Rely on Amma’s legacy” consumes it to skip one of the three costs.' },
          { ...helm, kind: 'optional' },
          { ...gift, kind: 'optional' },
        ],
      },
      {
        title: 'Win Sands of Time in Dust of Eternity',
        tip: 'At Braving Nature 12 or higher, Enter Eternity may replace Sands of Time. Winning either stage finishes the run.',
      },
    ],
  },
  ro3_ending_c: {
    steps: [{
      title: 'Start a Deep Investigation mission and finish the run',
      tip: 'Choose Deep Investigation from this theme’s menu. Follow the mission objective and defeat the Floor 5 boss. This mode has no Prophecy nodes and awards a separate ending.',
    }],
  },
  ro4_ending_1: {
    art: art('pic_rogue_4_34'),
    steps: [
      {
        title: 'Stay on the five-floor route',
        tip: 'Skip the square box and lotus petal in Lost and Found, and leave the key unmade in All or Nothing.',
        items: [avoid(timeAndLight), avoid(karma), avoid(endlessKey)],
      },
      {
        title: 'Choose “Owwie!” at Final Page on Floor 5',
        tip: 'Win Emergency Lecture. If you took Rolling Ancestors, win Cognitive Correction instead.',
        items: [rollingAncestors],
      },
    ],
  },
  ro4_ending_2: {
    art: art('pic_rogue_4_35'),
    steps: [
      {
        title: 'Finish the first ending, The End?',
        tip: 'Keep the run on Floor 5 by skipping these three items.',
        items: [avoid(timeAndLight), avoid(karma), avoid(endlessKey)],
      },
      {
        title: 'Have the two rulers crown each other at Coronation',
        tip: 'Keep both Lingerers. At a False to Truth node before Final Page, interpret Pure-White Petals and Wordless Deed together for Pledge of Babel.',
        items: [
          routeItem('rogue_4_fragment_D_01', 'Pure-White Petals', 'Pair with Wordless Deed to obtain Pledge of Babel.', coronation),
          routeItem('rogue_4_fragment_D_02', 'Wordless Deed', 'Pair with Pure-White Petals to obtain Pledge of Babel.', coronation),
          { id: 'rogue_4_relic_final_1', how: 'Take both Lingerers from Coronation to False to Truth. Interpret the pair together before Final Page on Floor 5.' },
        ],
      },
      {
        title: 'Choose Amiya in Courtyard of the Departed',
        optional: true,
        tip: 'After getting the pledge, look for this Encounter. Ten Rings halves the HP of the shadows the boss summons.',
        items: [{ id: 'rogue_4_relic_final_3', how: 'Carry Pledge of Babel into Courtyard of the Departed and choose “Amiya”.' }],
      },
      {
        title: 'Declare the Kings’ true names at Final Page',
        tip: 'Win Court Visit on Floor 5. Rolling Ancestors changes this fight to The Court of Souls.',
        items: [rollingAncestors],
      },
    ],
  },
  ro4_ending_3: {
    art: art('pic_rogue_4_36'),
    steps: [
      {
        title: 'Finish the first ending, The End?',
        tip: 'Unlock Reality Swap in Historical Reconstruction so Lost and Found can appear. Keep 3 Plans for the next step and avoid these items.',
        items: [avoid(karma), avoid(endlessKey)],
      },
      {
        title: 'Take “A square box” at Lost and Found, then refresh a reachable node',
        tip: 'With Prophet Horn, spend 1 Plan to refresh a node outside a Bizarre Fragment. Enter Truth to Be Told and spend 2 Plans on “Fill the gap with your plans”.',
        items: [{ id: 'rogue_4_relic_final_2', how: 'Choose “A square box” at Lost and Found. The first node you refresh outside a Bizarre Fragment becomes Truth to Be Told.' }],
      },
      {
        title: 'Pull the trigger in The Dissident’s Sound',
        tip: 'Inside the Bizarre Fragment, fight through the Emergency Operations. Take Time and Light from the Prophecy and win Victory Rewind.',
        items: [timeAndLight],
      },
      {
        title: 'Clear Floor 5, then win Holy City',
        tip: 'Time and Light opens Radiant Zenith on Floor 6. Defeat the Dreadful Foe there.',
      },
    ],
  },
  ro4_ending_4: {
    art: art('pic_rogue_4_39'),
    steps: [
      {
        title: 'Complete a run after Expansion I',
        tip: 'Unlock Reality Swap in Historical Reconstruction for Lost and Found. On your next run, save 2 Plans and avoid these route items.',
        items: [avoid(timeAndLight), avoid(endlessKey)],
      },
      {
        title: 'Choose “A lotus petal” at Lost and Found',
        tip: 'Spend your Ingots first. Accept the choice about Teekaz or Anasa to give up all remaining Ingots and take the Petal.',
        items: [{ id: 'rogue_4_relic_final_5', how: 'At Lost and Found select the lotus petal, then “Teekaz or Anasa is but a thought apart”. This costs all your Originium Ingots.' }],
      },
      {
        title: 'Spend 2 Plans to toss the lotus petal into the tale at Face-Off',
        tip: 'In The Boat Home pick the hard opponent, Padmasana of Rebirth. Win to obtain Anasa’s Karma. The easier opponents do not give it.',
        items: [karma],
      },
      {
        title: 'Clear Floor 5, then win The Dharma Sermon',
        tip: 'Expect a harder Floor 5 boss. Anasa’s Karma opens the Temple of Shattered Shackles on Floor 6.',
      },
    ],
  },
  ro4_ending_5: {
    art: art('pic_rogue_4_48'),
    steps: [
      {
        title: 'Complete a run after Expansion II, then find Omen in the Void',
        tip: 'In this Encounter, choose “Try to accept it” for Prophetic Image. Watch for Finale Cadence in your following battles.',
        items: [{ id: 'rogue_4_relic_final_7', how: 'Accept the vision in Omen in the Void. Finale Cadence will appear in battles until defeated.' }],
      },
      {
        title: 'Defeat Finale Cadence to get Despair',
        tip: 'Despair is enough. For a harder final battle, interpret it with 1 Plan at False to Truth for Salvation. Repeat with Salvation for Stasis.',
        itemsHint: 'Bring any one of these to All or Nothing.',
        items: [
          routeItem('rogue_4_fragment_D_20', 'Despair', 'Forges the key with the beginning, or becomes Salvation with 1 Plan.', 'Carry Prophetic Image into battle and defeat Finale Cadence.'),
          routeItem('rogue_4_fragment_D_21', 'Salvation', 'Forges the key with change, or becomes Stasis with 1 Plan.', 'Interpret Despair with 1 Plan at False to Truth.'),
          routeItem('rogue_4_fragment_D_22', 'Stasis', 'Forges the key with the end.', 'Interpret Salvation with 1 Plan at False to Truth.'),
        ],
      },
      {
        title: 'Forge the Endless Key at All or Nothing',
        tip: 'Choose the forge option that matches your Lingerer. Each gives the key and one penalty. Keep Despair for the lightest penalty.',
        itemsHint: 'The key and its possible penalties',
        items: [
          endlessKey,
          { id: 'rogue_4_relic_final_8', how: 'Forge with the beginning using Despair at All or Nothing.' },
          { id: 'rogue_4_relic_final_9', how: 'Forge with change using Salvation at All or Nothing.' },
          { id: 'rogue_4_relic_final_10', how: 'Forge with the end using Stasis at All or Nothing.' },
        ],
      },
      {
        title: 'Win Fate’s Finale in Endless Rest',
        tip: 'After Floor 5 or 6 the key takes you straight to this battle. Finish preparing your squad before you leave the preceding floor.',
      },
    ],
  },
  ro5_ending_1: {
    art: art('pic_rogue_5_47'),
    steps: [
      {
        title: 'Stay on the ordinary path to Floor 5',
        tip: 'You need no special items. Skip the board at Pathfinder, the scroll at Scout and the instrument at Wander into Wonderland.',
        items: [avoid(inklessScroll), avoid(cloudPaint), avoid(littleMoji)],
      },
      {
        title: 'Choose “Begin the rite” at Memorial Hall Entrance',
        tip: 'Even if you have the inkstick, keep it. Win The Suppression of Sui to finish the run.',
      },
    ],
  },
  ro5_ending_2: {
    art: art('pic_rogue_5_48'),
    steps: [
      {
        title: 'Finish Orderly Placation once, then start a new run',
        tip: 'Save 30 Originium Ingots. Use Wander into Wonderland to enter Sui’s Remnant Consciousness. Avoid these items to finish on Floor 5.',
        items: [avoid(inklessScroll), avoid(cloudPaint), avoid(littleMoji)],
      },
      {
        title: 'Find Butterfly of Elm in Sui’s Remnant Consciousness',
        tip: 'Choose “Pay” for a guaranteed result. Check that you received the ink before continuing.',
        items: [{
          id: 'rogue_5_relic_final_3',
          how: 'Pay 30 Originium Ingots at Butterfly of Elm. If you are short, “Send her back first” can cost all your Ingots and may fail.',
        }],
      },
      {
        title: 'Drive off the Body of Sui before Memorial Hall Entrance',
        tip: 'Take combat nodes and attack the Body whenever it appears. Damage carries over between battles.',
        items: [{
          id: 'rogue_5_relic_final_4',
          how: 'Bring the Body of Sui below half HP. At the end of the battle the ink turns into the Carved Inkstick Remnant.',
        }],
      },
      {
        title: 'Offer the inkstick at Memorial Hall Entrance',
        tip: 'On Floor 5 choose “Offer the inkstick, then begin the rite”. Win Words Past Like Smoke.',
      },
    ],
  },
  ro5_ending_3: {
    art: art('pic_rogue_5_50'),
    steps: [
      {
        title: 'Finish Scroll of Scars once, then start a new run',
        tip: 'At Pathfinder, use a saved Recruitment Voucher to light an operator’s candle. Aim for five purple seals on portraits. Only Candleguests can join the final battle.',
        items: [avoid(inklessScroll), avoid(littleMoji)],
      },
      {
        title: 'Visit A Game of Weiqi with five Candleguests',
        tip: 'Use Wander into Wonderland to enter Sui’s Remnant Consciousness. Look for this Doubts event, then flip the board and take it with you.',
        items: [{
          id: 'rogue_5_relic_final_2',
          how: 'With five or more Candleguests, choose “Flip the board” followed by “Take the board away” in A Game of Weiqi.',
        }],
      },
      {
        title: 'Burn the board at Pathfinder',
        tip: 'Choose “Board to flame, characters to light” and win Clarity. Check for Cloud & Paint before finishing Floor 5.',
        items: [cloudPaint],
      },
      {
        title: 'Clear The Sui Strategist at Shimo Tomb',
        tip: 'After Floor 5, build your final squad on Floor 6 from your Candleguests.',
      },
    ],
  },
  ro5_ending_4: {
    art: art('pic_rogue_5_60'),
    steps: [
      {
        title: 'Complete a run after Expansion I, then start another',
        tip: 'Unlock Book of Premonitions in Ageless Erudition so Scout nodes can appear. Operators sent ahead leave your active team until the final battle.',
        items: [avoid(littleMoji)],
      },
      {
        title: 'Buy the Unsealed Case for 5 Life Points',
        tip: 'Use Wander into Wonderland to enter Sui’s Remnant Consciousness. Buy the case at your first Trade node.',
        items: [{
          id: 'rogue_5_relic_final_5',
          how: 'Save 5 Life Points for the first Trade node in Sui’s Remnant Consciousness. Buy the case before leaving the shop.',
        }],
      },
      {
        title: 'At Scout, choose “Apply for a case-carrier”',
        tip: 'Send one operator into the scroll to open Floor 6. Choose “Touch the scroll” at later Scouts to send more. Keep enough operators for Floor 5.',
        items: [inklessScroll],
      },
      {
        title: 'Clear Floor 5 and win The Last Hunt at Mingmie Peak',
        tip: 'Expect a harder boss on Floor 5. Only operators sent into the scroll can fight The Last Hunt.',
      },
    ],
  },
  ro5_ending_5: {
    art: art('pic_rogue_5_64'),
    steps: [
      {
        title: 'Complete a run after Expansion II, then get the Memory Scope',
        tip: 'On your next run, use Wander into Wonderland to find a Tavern in Sui’s Remnant Consciousness. Choose “Use ink to birth a tool”, then “Bring ink to paper”. This costs 5 Max Life Points and all Hope and Ingots.',
        items: [{
          id: 'rogue_5_relic_final_7',
          how: 'At a Tavern in Sui’s Remnant Consciousness, choose “Use ink to birth a tool” and then “Bring ink to paper”.',
        }],
      },
      {
        title: 'Choose “Gaze at the instrument” in Wander into Wonderland',
        tip: 'Do this by Floor 5. Win Recorded Memory to get Little Moji. From here, DP recovers at half speed.',
        items: [littleMoji],
      },
      {
        title: 'Choose a final battle at Laiqu Point',
        tip: 'After Floor 5 or 6, enter Strategizing. Pick “Shuo’s form becomes clearer” for Defining the World, or “Look towards the shadow” then “Go for a suppressive strike” for Stasis. Win either battle.',
      },
    ],
  },
};
