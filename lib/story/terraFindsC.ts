import type { TerraFind } from './terraFind';

export const findsC = {
  'wanderer-hamlet': [
    {
      label: 'Cottages', title: 'The village brew', stage: 'Only the Stars',
      image: '31_g4_mini12_village.png', x: 0.3, y: 0.47,
      lore: 'Deszcz invites Młynar for a drink. The local beer gets its flavor from Twierdza’s hops.',
    },
    {
      label: 'Shelter', title: 'A door after dark', stage: 'Sunken Sun',
      image: '31_g5_mini12_village_n.png', x: 0.68, y: 0.54,
      lore: 'Late at night, Młynar asks Toland to find a bed for an Infected man accused of stirring up riots.',
    },
    {
      label: 'Stream', title: 'The river at night', stage: 'Sunken Sun',
      image: '31_mini12_i5.png', x: 0.56, y: 0.69,
      lore: 'As the wind turns cold, only the rush of water breaks the silence around Młynar and Toland.',
    },
  ],
  'reefsteep-market': [
    {
      label: 'Stalls', title: 'Reefsteep Black Market', stage: 'WD-7 After',
      image: 'bg_srgmarket.png', x: 0.33, y: 0.58,
      lore: 'Old Isin calls this underground bazaar the heart of Ibut. The traders still know him by name.',
    },
    {
      label: 'Street', title: 'The old market entrance', stage: 'WD-7 After',
      image: 'bg_deserttownd.png', x: 0.48, y: 0.28,
      lore: 'Old Isin leads the way through Reefsteep. Anyone can come looking for the old market.',
    },
    {
      label: 'Goods', title: 'An offer for Elliot', stage: 'WD-7 After',
      image: 'avg_ac18_1.png', x: 0.69, y: 0.57,
      lore: 'Among the wares, one box catches a trader’s eye. Even 400 gold coins won’t persuade Kal’tsit.',
    },
  ],
  'crisscrossing-shadows': [
    {
      label: 'Chair', title: 'A seat in the light', stage: 'Crisscrossing Shadows',
      image: 'avg_ac13_2.png', x: 0.5, y: 0.56,
      lore: 'In the spotlight sits a single rose-colored chair. A voice from the past recognizes Phantom.',
    },
    {
      label: 'Spotlight', title: 'Phantom’s entrance', stage: 'Crisscrossing Shadows',
      image: 'avg_ac13_1.png', x: 0.5, y: 0.265,
      lore: 'A single note sounds beneath the columns. Phantom is getting ready to take the stage.',
    },
    {
      label: 'Curtain', title: 'Voices from the wings', stage: 'Crisscrossing Shadows',
      image: 'bg_stage.png', x: 0.24, y: 0.41,
      lore: 'Performers from Phantom’s past remember this as the stage where he first sang.',
    },
  ],
  'dewville': [
    {
      label: 'Cottages', title: 'A call from Dewville', stage: 'GT-1 Before',
      image: 'bg_county_1.png', x: 0.32, y: 0.35,
      lore: 'Carol takes Grani for a Kazimierz knight. The former Mounted Police officer asks for no tribute.',
    },
    {
      label: 'Cave', title: 'A share for Big Bob', stage: 'GT-4 Before',
      image: 'bg_caveentrance.png', x: 0.39, y: 0.59,
      lore: 'At the cave, Carol promises Big Bob a share. Dewville only needs enough to settle its troubles.',
    },
    {
      label: 'Treasure', title: 'The knights’ treasure', stage: 'GT-6 Before',
      image: 'bg_cave_2.png', x: .5294, y: .7194,
      lore: 'For Carol, the treasure could save Dewville. Big Bob has people of his own to look after.',
    },
  ],
  'sand-oasis': [
    {
      label: 'Campfire', title: 'A toast in the sand', stage: 'Fire Within the Sand',
      image: 'pic_sandbox_1_1.png', x: 0.66, y: 0.67,
      lore: 'The tribe has built homes on barren land and earned a place in the black market. Time for a toast.',
    },
    {
      label: 'Treasure', title: 'A trail of gold', stage: 'Fire Within the Sand',
      image: 'pic_sandbox_1_2.png', x: 0.33, y: 0.73,
      lore: 'Old Isin heads north in search of Sargon’s royal capital, muttering about treasure along the way.',
    },
    {
      label: 'Arch', title: 'Buried ruins', stage: 'Fire Within the Sand',
      image: 'pic_sandbox_1_3.png', x: 0.4, y: 0.22,
      lore: 'Old Isin’s directions lead to a deep pit. A rooftop peeks out of the sand at the bottom.',
    },
  ],
  'no-sequel': [
    {
      label: 'Motorcycle', title: 'Hoshiguma’s partner', stage: 'No Sequel',
      image: 'bg_uptown_1.png', x: 0.47, y: 0.45,
      lore: 'On her day off, Hoshiguma takes her old partner out for a spin at the Ngai Kang racetrack.',
    },
    {
      label: 'Bridge', title: 'A familiar engine', stage: 'No Sequel',
      image: 'bg_lungmenbridge.png', x: 0.21, y: 0.55,
      lore: 'Hoshiguma knows the rival model by its engine note alone. She suspects a few modifications, too.',
    },
  ],
  'forgotten-lighthouse': [
    {
      label: 'Lantern', title: 'An Iberian energy core', stage: 'Forgotten Lighthouse',
      image: 'bg_towerinside.png', x: 0.43, y: 0.28,
      lore: 'At the top of the lighthouse, Glaucus asks to take the core back to Closure for inspection.',
    },
    {
      label: 'Passage', title: 'Failed lights', stage: 'Forgotten Lighthouse',
      image: 'bg_cherunder_2.png', x: 0.69, y: 0.74,
      lore: 'Glaucus knows Raythean wiring. These old Iberian circuits would take her days to fix.',
    },
    {
      label: 'Entrance', title: 'A way into the ruins', stage: 'Forgotten Lighthouse',
      image: 'bg_barracks.png', x: 0.72, y: 0.51,
      lore: 'Blue Poison finds an opening the builders never planned. She wants to try going up first.',
    },
  ],
  'crimson-castle': [
    {
      label: 'Doors', title: 'Calais-Blason', stage: 'IS2 · The Castle’s Doors',
      image: 'pic_rogue_1_2.png', x: 0.5, y: 0.39,
      lore: 'Artists have opened the crumbling castle to actors and spectators alike.',
    },
    {
      label: 'Sword', title: 'A knight’s claim', stage: 'IS2 · The Sword in the Stone',
      image: 'pic_rogue_1_8.png', x: 0.51, y: 0.65,
      lore: 'A knight in battered armor needs this holy sword to claim his throne. He can’t budge it.',
    },
    {
      label: 'Curtains', title: 'The missing actor', stage: 'IS2 · A Tiny Stage',
      image: 'pic_rogue_1_16.png', x: 0.22, y: 0.52,
      lore: 'One knight waits on a tiny stage for a second actor. A coin slot offers a clue.',
    },
  ],
  'azure-dream': [
    {
      label: 'Lightning', title: 'Thunder over the Gyorin', stage: 'TD-8 Before',
      image: '71_i09.png', x: 0.49, y: 0.34,
      lore: 'The people of Houei look up as a bolt strikes the snowy mountain beneath the arch.',
    },
    {
      label: 'Bamboo', title: 'The way to Houei', stage: 'TD-1 Before',
      image: '71_g4_bambooforest.png', x: 0.22, y: 0.5,
      lore: 'Hofukaru warns her guests how easily travelers lose their way in the bamboo around Houei.',
    },
    {
      label: 'Houses', title: 'Houei City', stage: 'TD-1 Before',
      image: '71_g1_impermanence_street.png', x: 0.72, y: 0.63,
      lore: 'Hofukaru welcomes the travelers to her capital. Catapult can’t take her eyes off the steel arch.',
    },
  ],
  'siesta-farewell': [
    {
      label: 'Beach', title: 'One last barbecue', stage: 'Harmony in Difference',
      image: 'bg_beach_1.png', x: 0.356661, y: 0.655789,
      lore: 'Before moving to the new city, a Siesta vendor offers Bison a taste of grilled sandworm legs.',
    },
    {
      label: 'Hotel', title: 'A meeting in Siesta', stage: 'Harmony in Difference',
      image: 'bg_hotel.png', x: 0.375947, y: 0.318297,
      lore: 'Bison joins his father for talks with Mayor Herman, who politely declines the gift of a watch.',
    },
  ],
  'furnaceside': [
    {
      label: 'Furnace', title: 'A furnace on deck', stage: 'IS5 · Plausible But False',
      image: 'pic_rogue_4_44.png', x: 0.36, y: 0.4,
      lore: 'The deck looks like Rhodes Island, but what is Kazdel’s furnace doing aboard the ship?',
    },
    {
      label: 'City', title: 'A city made of stories', stage: 'IS5 · Final Page',
      image: 'pic_rogue_4_32.png', x: 0.67, y: 0.47,
      lore: 'One tale at a time, Kazdel grows from a lone furnace into a bustling city. It still needs an ending.',
    },
    {
      label: 'Pages', title: 'A book of prophecies', stage: 'IS5 · Epochal Revision',
      image: 'pic_rogue_4_20.png', x: 0.53, y: 0.67,
      lore: 'A Sarkaz prophecy reads like a list of your recent misfortunes. Could a few edits change your luck?',
    },
  ],
  'castle-of-dreams': [
    {
      label: 'Chairs', title: 'Familiar faces', stage: 'SS-1 After',
      image: '65_i02_2.png', x: 0.52, y: 0.63,
      lore: 'The curtains part and chairs rise through the stage. Sakiko knows the faces in every seat.',
    },
    {
      label: 'Hall', title: 'Footsteps in the castle', stage: 'SS-1 Before',
      image: '65_g2_dreamcastlehall.png', x: 0.44, y: 0.3,
      lore: 'Sakiko wakes in a vast castle. The sound of heels on stone comes out of the shadows.',
    },
    {
      label: 'Piano', title: 'Hours of practice', stage: 'SS-7 Before',
      image: '65_g6_sakikopianoroom.png', x: 0.32, y: 0.74,
      lore: 'Sakiko’s mother can hear the practice in her playing, even with so little time away from work.',
    },
  ],
  'hillock': [
    {
      label: 'Banner', title: 'Jane’s torn banner', stage: '9-14 Before',
      image: '21_i15.png', x: 0.47, y: 0.32,
      lore: 'Jane tears a strip from the cleanest cloth she has to bandage a child’s forehead.',
    },
    {
      label: 'Square', title: 'County Hillock', stage: '9-2 Before',
      image: '21_g3_victoria_street_d.png', x: 0.65, y: 0.51,
      lore: 'Blaze has tried calling fifteen times. Outcast finally has a signal and finds Hillock quite ordinary.',
    },
    {
      label: 'Shards', title: 'Active Originium', stage: '9-14 Before',
      image: '21_g4_victoria_street_d_ruins.png', x: 0.23, y: 0.69,
      lore: 'Jane won’t risk using bandages dusted with Originium, even after a wash.',
    },
  ],
  'galeria-krysztauowa': [
    {
      label: 'Glass', title: 'Galería Krysztauowa', stage: 'CR-5 Before',
      image: '48_g2_galleriessquare.png', x: 0.57, y: 0.26,
      lore: 'The gallery and a street arts festival open on the same day. Reporters press Miłosz for a comment.',
    },
    {
      label: 'Atrium', title: 'An early appointment', stage: 'CR-1 Before',
      image: '48_g5_galleries.png', x: 0.61, y: 0.55,
      lore: 'Under the glass roof, Miłosz finds Ela already waiting. It’s nine on the dot.',
    },
    {
      label: 'Plaza', title: 'A nocturnal visitor', stage: 'CR-ST-1',
      image: '48_g3_galleriessquare_n.png', x: 0.4, y: 0.67,
      lore: 'A Durin slips away from the gallery after a single doodle. Reynell got lucky tonight.',
    },
  ],
  'babel-council': [
    {
      label: 'Council', title: 'A new order in Kazdel', stage: 'BB-1 After',
      image: '49_g7_councilchamber.png', x: 0.5, y: 0.54,
      lore: 'Theresis tells the court that the Military Commission will replace the War Council in Kazdel.',
    },
    {
      label: 'Door', title: 'The mark of Babel', stage: 'BB-4 After',
      image: '49_i15.png', x: .475, y: .33,
      lore: 'As the elevator doors open, Theresa rests a hand on Amiya’s shoulder. This is her home now, too.',
    },
    {
      label: 'Stairs', title: 'An appeal for peace', stage: 'BB-10 After',
      image: '49_i12.png', x: 0.55, y: 0.79,
      lore: 'On the red steps, a plea to end Kazdel’s cycle of hatred meets a rising call for vengeance.',
    },
  ],
  'darknights': [
    {
      label: 'Pennant', title: 'Orders for Ursus', stage: 'DM-6 Before',
      image: 'avg_ac9_2.png', x: 0.55, y: 0.27,
      lore: 'Under the scorched flag, Hoederer tells W his squad is bound for Ursus.',
    },
    {
      label: 'Ruins', title: 'The ambush', stage: 'DM-1 Before',
      image: 'bg_battlefield.png', x: 0.23, y: 0.5,
      lore: 'Two hours after losing contact, Hoederer tells Ines how a blast in the ruins let his squad escape.',
    },
    {
      label: 'Weapons', title: 'A mercenary’s legacy', stage: 'DM-1 Before',
      image: 'avg_ac9_3.png', x: 0.66, y: 0.73,
      lore: 'Hoederer asks a stranger if she knows what it means to pick up a fallen mercenary’s weapons.',
    },
  ],
  'highbury': [
    {
      label: 'Assembly', title: 'Factory No. 11', stage: '11-3 Before',
      image: '32_g5_ordnancefactory_ex.png', x: 0.55, y: 0.67,
      lore: 'Even Feist can’t go up to the assembly line. Catherine reserves the walkway for people she trusts.',
    },
    {
      label: 'Factory', title: 'The Highbury contract', stage: '11-3 Before',
      image: '32_g4_ordnancefactory.png', x: 0.36, y: 0.44,
      lore: 'Catherine has a deadline to meet, and she tells the Sarkaz she can’t spare a single worker.',
    },
    {
      label: 'Red tie', title: 'One of the workers', stage: '11-9 After',
      image: '32_i04.png', x: 0.69, y: 0.52,
      lore: 'Catherine’s grandson Feist pins on his badge and joins the workers in the factory where he grew up.',
    },
  ],
  'blackflow-plantation': [
    {
      label: 'Coffee', title: 'A poor harvest', stage: 'Soil Sickness',
      image: '75_mini01_plantation.png', x: 0.57, y: 0.7,
      lore: 'The Coalition wants higher yields. Lorenz knows what the liquid fertilizer does to her workers.',
    },
    {
      label: 'Highlands', title: 'Overlooking Tecoma', stage: 'The Great Pandemic',
      image: '75_mini03_highland.png', x: 0.29, y: 0.32,
      lore: 'A breeze carries the scent of wet earth as Beagle takes in Tecoma’s white walls and clock tower.',
    },
    {
      label: 'Blackflow', title: 'Beagle’s shield', stage: 'The Great Pandemic',
      image: '075_mini03.png', x: 0.78, y: 0.55,
      lore: 'Against the setting sun, Beagle’s raised shield looks like a banner above a town stained black.',
    },
  ],
  'white-volcano': [
    {
      label: 'Diner', title: 'The White Volcano', stage: 'SL-1 Before',
      image: '41_g9_purewhitevolcano_inside.png', x: 0.24, y: 0.6,
      lore: 'Snowsant orders another dessert of the day. Tourist prices haven’t spoiled her appetite.',
    },
    {
      label: 'Crater', title: 'Mount Siesta', stage: 'SL-8 Before',
      image: '41_g11_volcanomountainside.png', x: 0.5, y: 0.33,
      lore: 'Adele sets out from the foot of Mount Siesta. Even the familiar ridgeline looks different now.',
    },
    {
      label: 'Water park', title: 'Flying surfboards', stage: 'SL-5 Before',
      image: '41_i05.png', x: 0.65, y: 0.77,
      lore: 'Steam sends surfboards flying. Only Adele sees the sheep riding them.',
    },
  ],
  'wrankwood-studio': [
    {
      label: 'Camera', title: 'A change of script', stage: 'AD-ST-1',
      image: '62_g3_filmset.png', x: 0.3, y: 0.61,
      lore: 'Director Quay calls cut. He thinks a few shots of an empty room could replace the whole scene.',
    },
    {
      label: 'Lobby', title: 'Lady Dupont’s household', stage: 'AD-ST-1',
      image: '62_g1_setting_lobby.png', x: 0.5, y: 0.52,
      lore: 'In front of the curtain, two servants gossip about why Lady Dupont hasn’t come out for three days.',
    },
    {
      label: 'Stairs', title: 'A stage for a duel', stage: 'AD-7 After',
      image: '62_g5_duelscene.png', x: 0.59, y: 0.73,
      lore: 'A Catastrophe sweeps Lady Dupont’s manor off the set. Only the grand staircase is left.',
    },
  ],
  'sami-trail-supper': [
    {
      label: 'Stew', title: 'Senshi’s jungle recipe', stage: 'DT-2 After',
      image: '54_i3.png', x: 0.51, y: 0.49,
      lore: 'In the jungle, Senshi adds fruit, mushrooms and potatoes to fatty bird broth.',
    },
    {
      label: 'Forest', title: 'A fire in the woods', stage: 'DT-4 After',
      image: '40_g1_blackforest.png', x: 0.22, y: 0.55,
      lore: 'Tired of wandering, Senshi starts a fire. Marcille has doubts about the strange meat on the menu.',
    },
    {
      label: 'Snowfield', title: 'A blink in Sami', stage: 'DT-4 After',
      image: '54_i7.png', x: 0.7, y: 0.32,
      lore: 'Chilchuck blinks once. In that instant, three familiar figures have crossed the snow toward him.',
    },
  ],
  'joklumarkar-gate': [
    {
      label: 'Ring', title: 'Rebuilding the Stargate', stage: 'IS4 · Reconstruction',
      image: 'pic_rogue_3_46.png', x: 0.48, y: 0.18,
      lore: 'Kal’tsit divides the supplies among the teams. At a signal, the scientists begin the repairs.',
    },
    {
      label: 'Portal', title: 'A breach in the north', stage: 'IS4 · Ancient Enemies',
      image: 'pic_rogue_3_kv2.png', x: 0.52, y: 0.43,
      lore: 'The stars spiral into darkness above the ice. Three ancient nightmares can pass through this gate.',
    },
    {
      label: 'Glade', title: 'Signal station 756', stage: 'IS4 · Station 756',
      image: 'pic_rogue_3_12.png', x: 0.54, y: 0.71,
      lore: 'Step into the clearing and the snow vanishes underfoot, exposing lines of light in the ground.',
    },
  ],
  'glasgow-gym': [
    {
      label: 'Ring', title: 'Glasgow’s boxing gym', stage: '12-2 After',
      image: '37_g1_glasgowboxinggym.png', x: 0.36, y: 0.57,
      lore: 'Safe in the gym for now, Baird suggests scouting the area from the old loading tower.',
    },
    {
      label: 'Couch', title: 'A flea market find', stage: '12-9 Before',
      image: '37_g2_glasgowoldroom.png', x: 0.72, y: 0.58,
      lore: 'It took four friends to haul this sofa upstairs. Siege can still feel the cut from Hannah’s knife.',
    },
    {
      label: 'Bottles', title: 'Morgan’s spill', stage: '12-9 Before',
      image: '37_i03.png', x: 0.54, y: 0.7,
      lore: 'Morgan once spilled an entire bottle on the sofa. Every pass with her cleaner made the stain worse.',
    },
  ],
  'spine-waystation': [
    {
      label: 'Strands', title: 'Visions in the Spine', stage: 'TR-24 Before',
      image: '43_i10.png', x: 0.47, y: 0.3,
      lore: 'Space trembles. A knot unravels into countless threads, and broken pieces form a distant city.',
    },
    {
      label: 'Ribs', title: 'A precarious path', stage: '13-8 After',
      image: '43_g2_giantmonsterspine.png', x: 0.7, y: 0.48,
      lore: 'The Spine is hard going for Ines. The guardians scrambling up the skeleton behind her are faster.',
    },
    {
      label: 'Tracks', title: 'A station inside a hill', stage: 'TR-24 Before',
      image: '43_g5_spinestops.png', x: 0.39, y: 0.74,
      lore: 'The tracks and loading gear give Ines a sense of the sheer size of the cargo.',
    },
  ],
  'the-shard': [
    {
      label: 'Summit', title: 'The Shard', stage: '14-13',
      image: '50_i10.png', x: 0.5, y: 0.3,
      lore: 'As the clouds stop gathering over the Shard, its tangle of branches begins to bear red fruit.',
    },
    {
      label: 'Branches', title: 'Originium over Londinium', stage: '14-2 Before',
      image: '50_i01.png', x: 0.31, y: 0.41,
      lore: 'From the tower’s summit, Originium reaches out to engulf whole buildings, ships and armies.',
    },
    {
      label: 'Streets', title: 'Under the canopy', stage: '14-8 Before',
      image: '50_g2_mainbattlefield.png', x: 0.69, y: 0.65,
      lore: 'Morgan is still trying to make out the shapes overhead when Delphine tells her to get down.',
    },
  ],
  'green-spark': [
    {
      label: 'Bar', title: 'The Green Spark', stage: 'Maybe',
      image: '25_mini01_naturalspark.png', x: 0.33, y: 0.56,
      lore: 'When the factory shift changes at nine, workers come to Quercus’s shop for cutlets and potato soup.',
    },
    {
      label: 'Mugs', title: 'A new clientele', stage: 'Something\'s Gotta Give',
      image: '25_mini01.png', x: 0.5, y: 0.72,
      lore: 'Quercus asks if Susie would try tending bar somewhere else. Grani knows just the place.',
    },
    {
      label: 'Awning', title: 'Payday in Caladon', stage: 'Maybe',
      image: '25_mini02_victoria_street_n.png', x: 0.72, y: 0.48,
      lore: 'Inside, Susie pours another round for workers celebrating a bonus in their pay.',
    },
  ],
  'westhaleg': [
    {
      label: 'Throne', title: 'A question for Vina', stage: 'GO-ST-1',
      image: '55_g3_westlobbythroneroom.png', x: 0.49, y: 0.45,
      lore: 'Here in the throne room, Clovisia asks Vina who she wants to be when she leaves the palace.',
    },
    {
      label: 'Carpet', title: 'The Earl of March', stage: 'GO-1 After',
      image: '55_g2_westlobbyhall.png', x: 0.51, y: 0.72,
      lore: 'Eleanor remembers paying her respects to King Alistair here, under a dome that mirrored both moons.',
    },
    {
      label: 'Scrapbook', title: 'Isabelle’s granary', stage: 'GO-ST-1',
      image: '55_i17_2.png', x: .7165, y: .6235,
      lore: 'Knight of the Tower Isabelle Montague likens history to a granary, each life a harvest of grain.',
    },
  ],
  'gastrell': [
    {
      label: 'Gastrell', title: 'An offer from Wellington', stage: 'Adhaint an Ghrian',
      image: '34_g11_hispdwarshipdeck.png', x: 0.7, y: 0.68,
      lore: 'The Duke offers Eblana the Gastrell for a show of force. She has a welcome in mind for her sister.',
    },
    {
      label: 'Flames', title: 'Fire from the bow', stage: 'Adhaint an Ghrian',
      image: '58_mini01.png', x: 0.31, y: 0.55,
      lore: 'At the bow, the leader of Dublinn raises a spear. Violet fire spreads from its tip to the walls.',
    },
    {
      label: 'Guns', title: 'The siege of Londinium', stage: 'Adhaint an Ghrian',
      image: '27_g4_giantwall.png', x: 0.5, y: 0.34,
      lore: 'A Sarkaz scout reports a Vouivre treating wounded soldiers outside the wall, even the Sarkaz.',
    },
  ],
  'gaeil': [
    {
      label: 'Tower', title: 'King Gaeil’s ruins', stage: 'FC-8 Before',
      image: '34_g7_galekingruins.png', x: 0.43, y: 0.32,
      lore: 'Mist helps the refugees slip away, but Reed warns that even a cut in this rubble risks infection.',
    },
    {
      label: 'Tents', title: 'Shelter for the night', stage: 'FC-5 Before',
      image: '34_g9_tent.png', x: 0.72, y: 0.61,
      lore: 'Reed and Bagpipe finish pitching the last tent together, to the amazement of a Taran refugee.',
    },
    {
      label: 'Reeds', title: 'First aid in the marsh', stage: 'FC-1 Before',
      image: '34_g2_reedmarshes.png', x: 0.35, y: 0.76,
      lore: 'Fionn tells the refugees their healer learned first aid while working at a medicine shop.',
    },
  ],
  'na-saoirsi': [
    {
      label: 'Dragon', title: 'The iron dragon', stage: 'EA-8 Before',
      image: '59_g4_dragonsquare_n.png', x: 0.62, y: 0.52,
      lore: 'Curfew has emptied the square. When Nemos looks up at the statue, violet fire dances in its eyes.',
    },
    {
      label: 'Candles', title: 'Returning the flame', stage: 'EA-8 Before',
      image: '59_i10.png', x: 0.47, y: 0.71,
      lore: 'One by one, the people of Na Saoirsí set down their candles and give the purple fire back.',
    },
    {
      label: 'Square', title: 'A Samhain custom', stage: 'EA-1 Before',
      image: '59_g3_dragonsquare_d.png', x: 0.23, y: 0.45,
      lore: 'A resident tells Loughshinny they can light the bonfire days early, if only they had firewood.',
    },
  ],
  'rhodes-landship': [
    {
      label: 'Landship', title: 'Rhodes Island', stage: '15-3 Before',
      image: 'bg_0_rhodes3.png', x: 0.2, y: 0.45,
      lore: 'With trouble brewing aboard Rhodes Island, Lava puts her trust in Amiya, Kal’tsit and the Doctor.',
    },
    {
      label: 'Crystals', title: 'Originium on deck', stage: '15-16',
      image: '60_g13_rhodesdeck_origin.png', x: 0.49, y: 0.51,
      lore: 'Amiya spots black dust underfoot. Tiny clusters of Originium are sprouting across the deck.',
    },
    {
      label: 'Halo', title: 'Rain in reverse', stage: '15-16',
      image: '60_i24_3.png', x: 0.62, y: 0.1649,
      lore: 'Black drops seem to rise from the deck. Sunlight bends through them into a curtain of color.',
    },
  ],
  'vigilo-bridge': [
    {
      label: 'Bridge', title: 'A storm on the route', stage: 'Memoria',
      image: 'bg_bridge.png', x: 0.37, y: 0.45,
      lore: 'The crew planned for a sandstorm. When Pavel detects thunderclouds, Amiya orders the ship to slow.',
    },
    {
      label: 'Railing', title: 'A quiet moment on deck', stage: 'Anterior',
      image: 'avg_ac8mi_sidebyside_dusk.png', x: 0.66, y: 0.72,
      lore: 'As the sun sets, Kal’tsit reminds the Doctor to rest before Blaze arrives with her report.',
    },
  ],
} satisfies Record<string, TerraFind[]>;
