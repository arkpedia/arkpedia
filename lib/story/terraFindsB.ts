import type { TerraFind } from './terraFind';

export const findsB = {
  'shrine-of-nurtury': [
    {
      label: 'Spire', title: 'Shrine of Nurtury', stage: 'MT-ST-1',
      image: '61_i02.png', x: .50, y: .24,
      lore: 'The shrine nearly touches the clouds. Nobody remembers when it joined Laterano’s skyline.',
    },
    {
      label: 'Fountain', title: 'The shrine square', stage: 'MT-1 Before',
      image: '61_g1_nurserytemplesquare.png', x: .414, y: .61,
      lore: 'A call interrupts Lemuen in the shrine square. There’s a possible bombing on Via Jovita.',
    },
    {
      label: 'Arcade', title: 'A game of Halo', stage: 'MT-2 Before',
      image: '61_g3_nurserytemplecorridor.png', x: .79, y: .58,
      lore: 'The children catch their Senior Nurturer in the corridor. Is there time for one more game?',
    },
  ],
  mansfield: [
    {
      label: 'Tower', title: 'C-Zone tower', stage: 'MB-6 After',
      image: 'avg_ac15_5_2.png', x: .49, y: .26,
      lore: 'A gap under C-Zone shows up on the plans. The entire tower can sink below ground.',
    },
    {
      label: 'Chassis', title: 'A prison on the move', stage: 'MB-2 Before',
      image: 'avg_ac15_3.png', x: .37, y: .79,
      lore: 'Mansfield spends months in the barrens between stops for supplies and new inmates.',
    },
    {
      label: 'Guard post', title: 'Paired switches', stage: 'MB-6 After',
      image: 'avg_ac15_5.png', x: .842, y: .35,
      lore: 'To lower C-Zone, someone has to flip switches in two guardhouses at the same time.',
    },
  ],
  'nuova-volsinii': [
    {
      label: 'Taxi', title: 'Lappland’s cab', stage: 'PV-ST-1',
      image: '56_i02.png', x: .49, y: .76,
      lore: 'The cab looks like any other in Nuova Volsinii. Its passenger has to ask Lappland to slow down.',
    },
    {
      label: 'Pier', title: 'Wine at the port', stage: 'PV-1 Before',
      image: '56_g11_newvolsiniipier.png', x: .71, y: .46,
      lore: 'Waybill SZ990183 lists wine. The driver thinks the clerk should ask which famiglia it’s for.',
    },
    {
      label: 'Pennants', title: 'Carnevale lights', stage: 'PV-9 After',
      image: '56_g2_newvolsiniistreet_n.png', x: .34, y: .57,
      lore: 'Shop lights spill onto the street for a rare sight in Siracusa, a festival open to everyone.',
    },
  ],
  'crossing-cellar': [
    {
      label: 'Cellar', title: 'The competition wines', stage: 'The Red Wine Murder',
      image: '56_g12_saluzzowinery.png', x: .53, y: .76,
      lore: 'One row holds every entry. The guests can drink what’s left once the judging ends.',
    },
    {
      label: 'Piano', title: 'Wine and music', stage: 'The Red Wine Murder',
      image: '33_g4_srctheater.png', x: .41, y: .42,
      lore: 'Under the bright theater lights, a musician raises the first glass, takes a sip and stops.',
    },
  ],
  'dahuang-weir': [
    {
      label: 'Weir', title: 'Water at the weir', stage: 'HS-3 After',
      image: '47_g8_crestofweir.png', x: .48, y: .36,
      lore: 'The river lies still as a mirror. Then the whole channel booms with the roar of water.',
    },
    {
      label: 'Grain', title: 'A sea of grain', stage: 'HS-ST-1',
      image: '47_i01.png', x: .25, y: .72,
      lore: 'Loose stalks catch at a woman’s clothes as she wades deeper into the golden grain.',
    },
    {
      label: 'Plots', title: 'A search in the fields', stage: 'HS-3 Before',
      image: '47_g3_fieldpath.png', x: .72, y: .59,
      lore: 'Grain Buds takes one wrong step on the field path. A figure rises from the swaying rice.',
    },
  ],
  'shangshu-inn': [
    {
      label: 'Inn', title: 'Xingyu Inn', stage: 'IW-ST-1',
      image: '25_g04_yaninn.png', x: .24, y: .58,
      lore: 'Ten jars of Husong, three of Yunliao. Why did the inn across the river sell so much more?',
    },
    {
      label: 'Pavilion', title: 'Zuanjiang Peak', stage: 'IW-2 After',
      image: '25_g08_pavilion.png', x: .64, y: .21,
      lore: 'A visitor spots a pavilion through the snow and learns Shangshu has eighteen peaks.',
    },
    {
      label: 'Stairs', title: 'Paths in the clouds', stage: 'IW-2 After',
      image: '25_g06_mountainroad_d.png', x: .73, y: .51,
      lore: 'Shangshu’s mountain walkways wind between peaks so steep they disappear into the clouds.',
    },
  ],
  'yu-restaurant': [
    {
      label: 'Noodles', title: 'Longevity noodles', stage: 'OR-9 After',
      image: '58_i01_1.png', x: .61, y: .56,
      lore: 'A bowl for the True Lung marks a birthday that most people celebrate a day early.',
    },
    {
      label: 'Woks', title: 'A suspicious order', stage: 'OR-1 Before',
      image: '58_g13_yuskitchen.png', x: .26, y: .58,
      lore: 'Five dishes, including Mala Tofu and Jade Surprise. Has a food critic come to Yu’s kitchen?',
    },
    {
      label: 'Baizao', title: 'The changing city', stage: 'OR-2 After',
      image: '58_g2_downtownarea.png', x: .32, y: .23,
      lore: 'A letter names a bookstore, a garden and an academy. Ten years can change all of Baizao.',
    },
  ],
  'yishan-temple': [
    {
      label: 'Rafters', title: 'Above the offerings', stage: 'Courtyard Valley',
      image: '35_mini02_wanedtemple.png', x: .51, y: .46,
      lore: 'Fang Xiaoshi refuses to climb down. Below, the villagers argue over moving the temple.',
    },
    {
      label: 'Lane', title: 'Return to Moushan', stage: 'Afraid to Return Home',
      image: '35_mini01_villagevacancy.png', x: .43, y: .804,
      lore: 'Dawn lifts the mist over Moushan. Someone in the lane can hardly believe Dayuan is alive.',
    },
  ],
  'sky-mirror-pavilion': [
    {
      label: 'Ring', title: 'The pavilion gate', stage: 'TA-1 After',
      image: '70_g1_tjoutside.png', x: .48, y: .50,
      lore: 'The geists vanish at sunrise. A voice challenges the new arrivals at the Sky Mirror Pavilion.',
    },
    {
      label: 'Dome', title: 'A library of reflections', stage: 'TA-3 Before',
      image: '70_g2_tjlibrary.png', x: .46, y: .23,
      lore: 'Under the dome, shelves and their reflections spread like a weiqi board with no edge.',
    },
    {
      label: 'Gazebo', title: 'The old pavilion', stage: 'TA-2 Before',
      image: '70_g11_oldpavilion.png', x: .74, y: .695,
      lore: 'Among the rocks, two players trace a lost game of weiqi back to its hundredth move.',
    },
  ],
  'mangshan-market': [
    {
      label: 'Umbrella', title: 'The tofu stall', stage: 'Hu Jun',
      image: '63_mini01_market.png', x: .56, y: .72,
      lore: 'A girl promises to meet someone at the tofu stall. Lin Qingyan spots her umbrella again.',
    },
    {
      label: 'Inn', title: 'The missing Tianshi', stage: 'Mr. Pu',
      image: '63_mini02_marketn.png', x: .28, y: .46,
      lore: 'Mr. Pu hears that the Tianshi entered an inn at night. A search turns up no trace of her.',
    },
    {
      label: 'Lightning', title: 'A question in the storm', stage: 'Errant Swordsman',
      image: '63_mini01.png', x: .527, y: .212,
      lore: 'Lightning forks above Mt. Mang as a swordsman faces a question. Has he let go of his sword?',
    },
  ],
  'lungmen-new-year': [
    {
      label: 'Fireworks', title: 'The night shift', stage: 'Ancient Forge - Act I',
      image: 'bg_rooftop_2.png', x: .24, y: .30,
      lore: 'An alert at 11:15 p.m. has the night shift wondering if someone set off fireworks in the park.',
    },
    {
      label: 'Park', title: 'A toast to Ch’en', stage: 'Ancient Forge - Act I',
      image: 'bg_park.png', x: .77, y: .72,
      lore: 'Ch’en recites last year’s offenses in Lungmen Park. Madame Oni offers a toast.',
    },
    {
      label: 'Avenue', title: 'Learning Lungmen', stage: 'Ancient Forge - Act I',
      image: 'bg_lmstreet_1.png', x: .50, y: .69,
      lore: 'On a late patrol, Ch’en gets a promise. By tomorrow, every level will be mapped from memory.',
    },
  ],
  'luo-park': [
    {
      label: 'Causeway', title: 'Luo Park causeway', stage: 'Time of Farewell',
      image: '31_g1_luo_park.png', x: .54, y: .63,
      lore: 'Xiaobai remembers the park’s flowers as she plans a farewell for Xiaoyuan’s lost pet.',
    },
    {
      label: 'Bridge', title: 'Sunset over Lungmen', stage: 'Time of Farewell',
      image: 'bg_lungmenbridge.png', x: .64, y: .29,
      lore: 'Xiaoyuan’s bags are packed. Before she leaves Lungmen, she wants to say goodbye to Sixty-Seven.',
    },
  ],
  'sui-garden': [
    {
      label: 'Scroll', title: 'The painted path', stage: 'Where Then Meets Now',
      image: 'pic_rogue_5_56.png', x: .76, y: .23,
      lore: 'In the depths of the tomb, the veil between reality and Sui’s memories is thin as silk.',
    },
    {
      label: 'Pavilion', title: 'The garden pond', stage: 'Seclusion',
      image: 'pic_rogue_5_11.png', x: .69, y: .43,
      lore: 'Wooden burdenbeasts watch copper fins break the surface. Overhead, stone fowl take flight.',
    },
    {
      label: 'Line', title: 'An empty basket', stage: 'Lone Angler',
      image: 'pic_rogue_5_15.png', x: .34, y: .69,
      lore: 'The old angler needs no bait. He says the only thing he catches on that line is himself.',
    },
  ],
  'roka-lake': [
    {
      label: 'Spear', title: 'The hunter’s spear', stage: 'CF-ST-1',
      image: '36_g5_redleaflake.png', x: .48, y: .76,
      lore: 'The old hunter pulls his spear from the lake mud. He can’t remember putting it down.',
    },
    {
      label: 'Camp', title: 'A pause in the hunt', stage: 'CF-ST-2',
      image: '36_g7_lakecamp.png', x: .79, y: .60,
      lore: 'The fire is finally lit. After dark, it’s hard to follow the tracks of the Rathalos.',
    },
    {
      label: 'Mine', title: 'Heat in the mine', stage: 'CF-7 After',
      image: '36_g8_minecavity.png', x: .59, y: .52,
      lore: 'The mine runs so close to a volcano that the Felyne Scholar’s tail catches fire.',
    },
  ],
  'sauin-lungmen': [
    {
      label: 'Bar', title: 'Sunset Boulevard', stage: 'ENTRY',
      image: 'bg_bar_1.png', x: .31, y: .65,
      lore: 'At the last unwiped table, the jack of spades gives Capone a straight flush against Gambino.',
    },
    {
      label: 'Car', title: 'The convertible', stage: 'CB-1 Before',
      image: 'bg_motorway.png', x: .39, y: .49,
      lore: 'A warning reaches the pursuers on the expressway. Old friends are coming in a convertible.',
    },
    {
      label: 'Stage', title: 'A guest at Sauin', stage: 'CB-ST3',
      image: 'ac5_7.png', x: .61, y: .69,
      lore: 'Penguin Logistics shares the closing credits with the Rat King, who was just out for a walk.',
    },
  ],
  'catastrophe-avenue': [
    {
      label: 'Shards', title: 'Originium over the city', stage: '1-6 Before',
      image: 'avg_9_3.png', x: .56, y: .41,
      lore: 'As the sky turns crimson over Chernobog, Talulah recites a verse about falling Originium.',
    },
    {
      label: 'Wreck', title: 'Across the street', stage: '1-7 Before',
      image: 'bg_cher_10.png', x: .56, y: .73,
      lore: 'A cluster brings down the building opposite the squad. The Doctor lunges to shield a medic.',
    },
    {
      label: 'Windows', title: 'The first fires', stage: '1-1 Before',
      image: 'bg_cher_1.png', x: .27, y: .55,
      lore: 'As the sky darkens, the rescue team spots vehicles and buildings burning along the route.',
    },
  ],
  'district-five': [
    {
      label: 'Alley', title: 'Misha’s hiding place', stage: '2-3 Before',
      image: 'bg_lungmen_b.png', x: .48, y: .57,
      lore: 'Before slipping away, Misha gives the children a handmade doll to keep them safe.',
    },
    {
      label: 'Gate', title: 'Inspection point', stage: '2-1 After',
      image: 'bg_lungmen_station.png', x: .54, y: .74,
      lore: 'Rhodes Island arrives at 10:14 p.m. Ch’en counts every one of the fourteen minutes lost.',
    },
    {
      label: 'Bicycle', title: 'A quieter route', stage: '2-9 After',
      image: 'bg_lungmen_r.png', x: .75, y: .72,
      lore: 'Even after the last wave of pursuers, the squad suspects someone is watching the alleys.',
    },
  ],
  'abandoned-mine': [
    {
      label: 'Mine', title: 'A temporary base', stage: '3-2 After',
      image: 'bg_wild_a.png', x: .538, y: .64,
      lore: 'Reunion has made camp in an abandoned mine. Misha finds people tending to the wounded.',
    },
    {
      label: 'Phone', title: 'A call for Amiya', stage: '3-5 After',
      image: 'bg_1_call.png', x: .435, y: .77,
      lore: 'W hands over an ordinary phone. Amiya knows the voice on the other end almost at once.',
    },
    {
      label: 'Fire', title: 'The ambush site', stage: '3-1 Before',
      image: 'bg_wild_m.png', x: .274, y: .75,
      lore: 'In the scorched scrub outside Lungmen, Ch’en tells Amiya about the woman in red.',
    },
  ],
  'extinguished-flames': [
    {
      label: 'Flames', title: 'A burning tower', stage: '4-9 Before',
      image: 'avg_40_1.png', x: .56, y: .35,
      lore: 'Jessica falters in front of the burning tower as the smoke carries a terrible smell.',
    },
    {
      label: 'Frost', title: 'Ice on the steps', stage: '4-9 After',
      image: 'avg_40_2.png', x: .46, y: .64,
      lore: 'Mephisto calls out FrostNova’s name. Where flames climbed the tower, dark ice now stands.',
    },
    {
      label: 'Booth', title: 'The satellite city', stage: '4-1 After',
      image: 'bg_cher_3.png', x: .28, y: .69,
      lore: 'Among the ruins, Frostleaf is still worrying about whether Amiya’s group made it back.',
    },
  ],
  'frost-rings': [
    {
      label: 'Rings', title: 'Ten frozen rings', stage: '6-16 Before',
      image: 'bg_undergroud_f.png', x: .52, y: .73,
      lore: 'Amiya tries to loosen her rings to draw on her Arts. All ten have frozen solid.',
    },
    {
      label: 'Roof', title: 'Blaze on patrol', stage: '6-1 Before',
      image: 'bg_rooftop.png', x: .55, y: .28,
      lore: 'At 9:20 a.m. on the rooftops near the L.G.D., a Reunion squad tries to break past Blaze.',
    },
    {
      label: 'Homes', title: 'The city’s edge', stage: '6-3 Before',
      image: 'bg_outcity_1.png', x: .21, y: .43,
      lore: 'Among the outlying homes, Faust questions what Mephisto’s Arts are doing to his herd.',
    },
  ],
  'core-city': [
    {
      label: 'Clock', title: 'Town hall clocktower', stage: '7-13 Before',
      image: 'bg_chercen_1.png', x: .34, y: .23,
      lore: 'A report pinpoints the third floor of the clocktower. One team heads for the town hall.',
    },
    {
      label: 'Plates', title: 'Core city foundation', stage: '7-5 After',
      image: 'avg_7_8.png', x: .47, y: .73,
      lore: 'In a fierce sandstorm, Kal’tsit grabs the Doctor and pulls them onto the zipline.',
    },
    {
      label: 'Wreck', title: 'A stand in the street', stage: '7-18 After',
      image: 'bg_chercen_2.png', x: .57, y: .52,
      lore: 'Patriot keeps moving through the ruined street. Kal’tsit calls Mon3tr out of his reach.',
    },
  ],
  'command-tower': [
    {
      label: 'Doors', title: 'The sealed entrance', stage: 'M8-3',
      image: 'bg_topout.png', x: 0.500064, y: 0.528818,
      lore: 'Sarkaz mercenaries dig in at the approaches as sealing layers close off the tower entrances.',
    },
    {
      label: 'Flames', title: 'Through the fire', stage: 'JT8-2 Before',
      image: 'bg_topburning.png', x: 0.679681, y: 0.638584,
      lore: 'Ch’en cuts a path through the flames and calls for Amiya to jump as far right as she can.',
    },
    {
      label: 'Helipad', title: 'A flight out', stage: 'END8-1',
      image: 'bg_topruins.png', x: 0.3506, y: 0.7606,
      lore: 'An aircraft is approaching the tower. Kal’tsit tells the team to get ready to leave.',
    },
  ],
  peterheim: [
    {
      label: 'Yard', title: 'A voice in the snow', stage: 'The Chosen',
      image: 'bg_schoolyard.png', x: .50, y: .74,
      lore: 'Istina remembers two weeks locked inside the school and a voice calling her name in the yard.',
    },
    {
      label: 'Doors', title: 'A familiar corridor', stage: 'Meeting in a Dream',
      image: 'bg_school.png', x: .418, y: .595,
      lore: 'In Zima’s dream, she’s back in the corridor, taking on a dozen bullies with her fists.',
    },
    {
      label: 'Glow', title: 'Beyond the fence', stage: 'Meeting in a Dream',
      image: 'avg_9_3.png', x: .634, y: .304,
      lore: 'When the students finally see past the school walls, Chernobog’s skyline is on fire.',
    },
  ],
  katorga: [
    {
      label: 'Fire', title: 'Potatoes in the embers', stage: 'PA-6 After',
      image: '72_i08_4.png', x: .54, y: .71,
      lore: 'Fyodor remembers roasting potatoes with friends. By the time he looks up, the fire is low.',
    },
    {
      label: 'Tower', title: 'Katorga Raion', stage: 'PA-2 After',
      image: '72_g4_blockst.png', x: .28, y: .32,
      lore: 'The old penal plate still has its factories. The power went out a long time ago.',
    },
    {
      label: 'Banner', title: 'Above the wall', stage: 'PA-8 After',
      image: '72_i12.png', x: .55, y: .28,
      lore: 'A red banner rises over the crowd. The students carry Zima’s words from the night before.',
    },
  ],
  'qualifiers-bar': [
    {
      label: 'Screen', title: 'A vote for Maria', stage: 'MN-3 Before',
      image: 'ac13_7.png', x: .51, y: .22,
      lore: 'Maria Nearl faces Brassrust. The announcer invites spectators to vote from their seats.',
    },
    {
      label: 'Stools', title: 'Marcin’s sports bar', stage: 'MN-5 After',
      image: 'bg_sportsbar.png', x: .53, y: .60,
      lore: 'A visitor recognizes the man behind the bar. Marcin was once a formidable knight himself.',
    },
  ],
  zelgrad: [
    {
      label: 'Crystal', title: 'Green calcite', stage: '17-18 After',
      image: '73_i16_2.png', x: 0.4782, y: 0.4782,
      lore: 'The storage device turns transparent. A green crystal the team calls “calcite” shines inside.',
    },
    {
      label: 'Machine', title: 'The Sarcophagus', stage: '17-15 Before',
      image: '73_g8_reactor.png', x: .49, y: .31,
      lore: 'The Doctor recognizes the outline of the core. Up close, something about it has changed.',
    },
    {
      label: 'Consoles', title: 'Alita’s laboratory', stage: '17-11 Before',
      image: '73_g7_newinstitutelaboratory.png', x: .23, y: .64,
      lore: 'Alita warns that the crisis in the Originium veins has left the lab with unreliable power.',
    },
  ],
  'test-site-359': [
    {
      label: 'Splinters', title: 'Above the rubble', stage: 'DV-7 Before',
      image: '29_i04.png', x: .40, y: .184,
      lore: 'The tremors don’t explain the crack in Dorothy’s lab. Something is forcing its way out.',
    },
    {
      label: 'Dome', title: 'Test Site 359', stage: 'DV-7 Before',
      image: '29_g1_outdoorbase.png', x: .51, y: .54,
      lore: 'Director Franks asks for a syringe. The researchers dispute her authority over her own site.',
    },
    {
      label: 'Mast', title: 'Observation station', stage: 'DV-1 Before',
      image: '29_g2_edgeofbase.png', x: .18, y: .49,
      lore: 'At the edge of the site, an officer waits for Director Clooney. He’s still in a meeting.',
    },
  ],
  destroyer: [
    {
      label: 'Slab', title: 'Shelter from the rain', stage: 'Destroyer',
      image: 'avg_ac4_1.png', x: .33, y: .24,
      lore: 'Beneath the broken concrete, W warns Flamebringer he could die here. He sounds delighted.',
    },
    {
      label: 'Blades', title: 'An exchange of names', stage: 'Destroyer',
      image: 'bg_cher_3.png', x: .61, y: .71,
      lore: 'W recognizes a wandering swordmaster. To Flamebringer, trading names carries a challenge.',
    },
  ],
  'pinus-sylvestris': [
    {
      label: 'Stairs', title: 'Under the street', stage: 'Home',
      image: 'bg_23_g10.png', x: .41, y: .65,
      lore: 'Flametail meets Jamie, who took in a group of children and hopes to find them an aid station.',
    },
    {
      label: 'Crossing', title: 'The last round', stage: 'Dropping Grey',
      image: 'bg_23_g07.png', x: .62, y: .72,
      lore: 'Ashley explains why she fired her last round into the air. The match was already over.',
    },
    {
      label: 'Screen', title: 'A knight’s score', stage: 'Home',
      image: 'bg_arena_1.png', x: .565, y: .31,
      lore: 'Justyna’s score has the stands buzzing. One fan remembers her spread in Night of Knights.',
    },
  ],
  'propeller-paradise': [
    {
      label: 'Cable car', title: 'Flight pods', stage: 'UR-ST-1',
      image: '68_g5_floatingstation.png', x: .38, y: .58,
      lore: 'The lifts stop at the lowest plate. More than a hundred cable cars take visitors onward.',
    },
    {
      label: 'Balloons', title: 'Above the clouds', stage: 'UR-ST-1',
      image: '68_g4_floatingplatform.png', x: .79, y: .23,
      lore: 'Oakley welcomes visitors to Propeller Paradise. Someone spots fowlbeasts flying underfoot.',
    },
    {
      label: 'Fountain', title: 'The park experiment', stage: 'UR-ST-1',
      image: '68_g1_groundparkstreet_d.png', x: .54, y: .76,
      lore: 'Visitors see a bright plaza. Researchers are testing whether plants can carry power like cables.',
    },
  ],
  'long-spring': [
    {
      label: 'Doors', title: 'Safe house under siege', stage: 'OD-3 Before',
      image: 'bg_safehouseoutdoord.png', x: .33, y: .74,
      lore: 'Team Rainbow waits behind its traps. Blitz has the left flank as the next wave closes in.',
    },
    {
      label: 'Manor', title: 'The Lord’s storehouse', stage: 'OD-7 Before',
      image: 'bg_nobled.png', x: .47, y: .33,
      lore: 'A disguise from the Lord’s storehouse is part of a gamble to draw the creatures above ground.',
    },
    {
      label: 'Awnings', title: 'A restricted street', stage: 'OD-2 Before',
      image: 'bg_deserttownd.png', x: .70, y: .62,
      lore: 'Doctor Miarow invokes Lord Tulla’s order. Only the Infected may approach this part of town.',
    },
  ],
  'todays-kitchen': [
    {
      label: 'Lunch', title: 'A taste of Kjerag', stage: 'Today\'s Kitchen',
      image: 'bg_canteen.png', x: .28, y: .712,
      lore: 'Matterhorn adds a little Rhodes Island Special Seasoning to North Kjerag stir-fried greens.',
    },
    {
      label: 'Corridor', title: 'A request from SilverAsh', stage: 'Today\'s Kitchen',
      image: 'bg_corridor.png', x: .49, y: .30,
      lore: 'SilverAsh asks Matterhorn to heat another pot of salted milk tea. It’s a favorite of Ensia’s.',
    },
  ],
} satisfies Record<string, TerraFind[]>;
