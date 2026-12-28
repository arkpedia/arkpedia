import type { TerraFind } from './terraFind';

export const findsA = {
  sami: [
    {
      label: 'Tree', title: 'The walking tree', stage: 'Shadows of Trees',
      image: '40_i04.png', x: .43, y: .30,
      lore: 'A rumble drowns out the crowd as the tree draws its roots together and lifts off the ground.',
    },
    {
      label: 'Houses', title: 'Homes in the branches', stage: 'Shadows of Trees',
      image: '40_g5_samitribe.png', x: .25, y: .69,
      lore: 'The settlement reminds Magallan of a nomadic city stacked vertically. She reaches for her camera.',
    },
    {
      label: 'Canoe', title: 'The wetlands crossing', stage: 'Homecoming',
      image: '40_i05.png', x: .52, y: .81,
      lore: 'At the sound of the horn, the boatmen set out under orders to keep their eyes ahead.',
    },
  ],
  ursus: [
    {
      label: 'Street', title: 'The Bresk Times', stage: '16-3 Before',
      image: '66_g1_bleskstreet.png', x: .34, y: .38,
      lore: 'On a snowy street in Bresk, a newsboy offers Amiya the day’s paper for twenty para.',
    },
    {
      label: 'Aurora', title: 'The far north', stage: '16-17 Before',
      image: '66_g8_farnorthtundra_aurora.png', x: .69, y: .70,
      lore: 'The pool reflects the sky over the tundra, where Elysium scouts five klicks ahead for Amiya.',
    },
  ],
  higashi: [
    {
      label: 'Warning', title: 'Emergency broadcast', stage: 'AT-7 Before',
      image: '64_i07.png', x: .46, y: .33,
      lore: 'Red signs interrupt the glow of Mitsukue’s shopping district. A voice insists this is no drill.',
    },
    {
      label: 'Oden', title: 'The roadside stall', stage: 'AT-ST-1',
      image: '64_g11_odenstall.png', x: .65, y: .76,
      lore: 'Momoka asks the vendor if the one-horned Oni from a local ghost story has come to haunt her.',
    },
    {
      label: 'Storefront', title: 'Nita Street', stage: 'AT-1 Before',
      image: '64_g1_jindastreet_d.png', x: .26, y: .60,
      lore: 'One turn from the police station, Hoshiguma sees the bare concrete behind Nita Street’s neon.',
    },
  ],
  kazimierz: [
    {
      label: 'Crest', title: 'National Arena', stage: 'NL-ST-1',
      image: 'bg_23_g01.png', x: .49, y: .38,
      lore: 'Greatmouth Mob welcomes the crowd to the Major after a long stretch of qualifying matches.',
    },
    {
      label: 'Stands', title: 'A divided crowd', stage: 'NL-2 Before',
      image: 'bg_23_g08.png', x: .25, y: .50,
      lore: 'Fans shout advice to Brassrust from the stands. One wants his opponent’s hand broken.',
    },
    {
      label: 'Field', title: 'The Blood Knight', stage: 'NL-10 Before',
      image: 'bg_arena_1.png', x: .50, y: .64,
      lore: 'A newcomer in red armor catches Mob’s eye. The blade in his hand is forged from his own blood.',
    },
  ],
  columbia: [
    {
      label: 'Tower', title: 'Davistown’s energy tower', stage: 'CV-1 Before',
      image: '42_i01.png', x: .57, y: .26,
      lore: 'When the fog lifts, a thin puff of steam gives away the stranded plate in the valley.',
    },
    {
      label: 'Mine', title: 'Winter at the mine', stage: 'CV-ST-1',
      image: '42_g1_mine.png', x: .51, y: .69,
      lore: 'A power plant explosion left the mining platform leaking fuel. The state ignored the report.',
    },
  ],
  kjerag: [
    {
      label: 'Temple', title: 'The Saintess arrives', stage: 'BI-1 After',
      image: '24_g2_temple_indoor.png', x: .487933, y: .427233,
      lore: 'Bell strokes cut through the blizzard. Every noble rises as the Saintess passes.',
    },
    {
      label: 'Peak', title: 'Mount Karlan', stage: 'BI-8 Before',
      image: '24_g12_mountpath.png', x: .378943, y: .172922,
      lore: 'On the mountain trail, Ensia remembers taking her sister climbing when they were girls.',
    },
    {
      label: 'Monument', title: 'The three clans', stage: 'BI-4 After',
      image: '24_g6_square.png', x: .523137, y: .591343,
      lore: 'In the square, Ratatos grumbles about the man keeping two clans waiting. Arctosz defends him.',
    },
  ],
  lungmen: [
    {
      label: 'Helipad', title: 'A rooftop trap', stage: '5-9 Before',
      image: 'bg_rooftop.png', x: .35, y: .51,
      lore: 'Ch’en reaches the rooftop alone. Mephisto seems to have been counting on it.',
    },
    {
      label: 'Uptown', title: 'Upper Lungmen', stage: '5-2 Before',
      image: 'bg_uptown_1.png', x: .52, y: .30,
      lore: 'Ch’en wants to know how many operators Rhodes Island can still field. The answer is classified.',
    },
    {
      label: 'Harbor', title: 'A cargo ship at night', stage: 'CB-3 After',
      image: 'bg_lungmen_n.png', x: .73, y: .70,
      lore: 'In Code of Brawl, Bison jumps aboard a cargo ship to throw off the Mafia.',
    },
  ],
  leithania: [
    {
      label: 'Glass', title: 'Afterglow Hall', stage: 'LE-ST-1',
      image: '28_g7_concerthall_outside.png', x: .29, y: .47,
      lore: 'At first sight, Hibiscus can’t tell whether the red hall is a building or a giant instrument.',
    },
    {
      label: 'Piano', title: 'The audition', stage: 'LE-ST-1',
      image: '28_g10_stage.png', x: .48, y: .55,
      lore: 'A Czerny duet calls for flute and cello, with the piano keeping them company.',
    },
    {
      label: 'Organ', title: 'The auditorium', stage: 'LE-3 After',
      image: '28_g9_auditorium.png', x: .63, y: .35,
      lore: 'Czerny praises the arrangements for his farewell concert. He means the instruments.',
    },
  ],
  sui: [
    {
      label: 'Tower', title: 'A century on watch', stage: 'WB-ST-1',
      image: '35_g3_yumenobservationtower_d.png', x: .496566, y: .234493,
      lore: 'Chongyue counts a century in urgent reports, departing scouts and returning Messengers.',
    },
    {
      label: 'Gate', title: 'A crowd at the gate', stage: 'WB-1 After',
      image: '35_g6_yumengate.png', x: .515902, y: .63088,
      lore: 'A passerby counts five straight wins for the Feline fighter. Waai Fu finally catches her breath.',
    },
    {
      label: 'Rampart', title: 'Flowers after dark', stage: 'WB-1 Before',
      image: '35_g3_yumenobservationtower_n.png', x: .254866, y: .553536,
      lore: 'Petals drift across Ling’s gathering. She invites the stranger who scattered them to stay.',
    },
  ],
  bolivar: [
    {
      label: 'Cruise', title: 'Iberian engineering', stage: 'DH-ST-1',
      image: '20_i01.png', x: .45, y: .62,
      lore: 'Candela built the pride of Dossoles’s artificial sea with refurbished Iberian technology.',
    },
    {
      label: 'Shops', title: 'A holiday in Bolívar', stage: 'DH-1 Before',
      image: 'bg_20_g02.png', x: .61, y: .32,
      lore: 'The crowds remind Ch’en of Siesta, but here she sees bars and casinos on every corner.',
    },
    {
      label: 'Boat', title: 'Out on the bay', stage: 'DH-9 After',
      image: '20_i06.png', x: .61, y: .72,
      lore: 'From a small boat, Lin Yühsia hints to Ch’en that she has one more surprise in store.',
    },
  ],
  victoria: [
    {
      label: 'Bridge', title: 'Keeping a low profile', stage: '10-5 Before',
      image: '27_g9_lightinduarea_street_d.png', x: .466481, y: .526952,
      lore: 'Horn tells her companion to relax and let go of the crossbow. The locals see all sorts here.',
    },
    {
      label: 'Train', title: 'The factory railway', stage: '10-17 Before',
      image: '27_g14_lightinduarea_railway.png', x: .389818, y: .680277,
      lore: 'The Self-Salvation Corps spots a train. The trick is getting to the controls unseen.',
    },
    {
      label: 'Cannon', title: 'Londinium’s defenses', stage: '10-4 After',
      image: '27_g4_giantwall.png', x: .68795, y: .339554,
      lore: 'Manfred says even a tenth of an auxiliary cannon’s firepower can melt ordinary buildings.',
    },
  ],
  siracusa: [
    {
      label: 'Towers', title: 'On the way to court', stage: 'IS-1 After',
      image: '33_g1_srcstreet.png', x: .36, y: .25,
      lore: 'Under the arches of Volsinii, Lavinia turns a new case over in her mind on the walk back to court.',
    },
    {
      label: 'Café', title: 'A guidebook lunch', stage: 'IS-ST-1',
      image: '33_g10_smallrestaurant.png', x: .42, y: .70,
      lore: 'Exusiai has ordered every pizza her guide recommends. Croissant reminds her why they came.',
    },
    {
      label: 'Alley', title: 'A witness calls out', stage: 'IS-1 After',
      image: '33_g2_srcalley.png', x: .72, y: .55,
      lore: 'A witness mistakes Lavinia for a police officer. The municipal judge has to explain Siracusa.',
    },
  ],
  laterano: [
    {
      label: 'Cathedral', title: 'The Pope’s Messengers', stage: 'GA-ST-1',
      image: '26_i02.png', x: .53, y: .38,
      lore: 'The Pope founded a special group of Messengers called the Legati to carry Laterano’s voice abroad.',
    },
    {
      label: 'Obelisk', title: 'Outside the cathedral', stage: 'GA-ST-1',
      image: '26_g1_laterano_cathedralfront.png', x: .35, y: .57,
      lore: 'Mostima calls Fiammetta by her real name for once. Would she prefer “Shimmering Vigil”?',
    },
    {
      label: 'Rooftop', title: 'A watch over Cecelia', stage: 'GA-ST-1',
      image: '26_g10_laterano_roof.png', x: .59, y: .16,
      lore: 'High above the city, Patia orders her companions to follow Cecelia and keep her safe.',
    },
  ],
  'rim-billiton': [
    {
      label: 'Crane', title: 'A shopkeeper’s tale', stage: 'Boiling Point',
      image: '46_g3_rmbttown.png', x: .654, y: .164,
      lore: 'The storekeeper swears a metal crab woke up and cut a tower crane to pieces in two snips.',
    },
    {
      label: 'Cage', title: 'The first descent', stage: 'Grinning Mineshaft',
      image: '46_g6_rmbtmine.png', x: .5625, y: .823,
      lore: 'Each morning Ray rides the mine cage down alone to check the shaft. As the voices overhead fade, her senses sharpen.',
    },
  ],
  siesta: [
    {
      label: 'Stage', title: 'Garrison Amusement Park', stage: 'OF-ST1',
      image: 'bg_festival_1.png', x: .31, y: .58,
      lore: 'Siesta’s biggest stage is here. During the festival the park stays open around the clock.',
    },
    {
      label: 'Crater', title: 'An unusual reading', stage: 'OF-ST2',
      image: 'ac3_volcano.png', x: .61, y: .26,
      lore: 'Eyjafjalla compares isotopes in the samples and confirms the volcano is growing more active.',
    },
    {
      label: 'Beach', title: 'The Siesta welcome', stage: 'OF-ST1',
      image: 'bg_island.png', x: .57, y: .70,
      lore: 'Cronin’s pitch to visitors starts with the mountains, clear water and a refreshing breeze.',
    },
  ],
  sargon: [
    {
      label: 'Obelisk', title: 'Beside the canal', stage: 'AS-ST-1',
      image: '53_g3_menatmainstreet_river.png', x: .46, y: .27,
      lore: 'Onlookers debate whether a girl by the water is studying irrigation or cleaning old inscriptions.',
    },
    {
      label: 'Market', title: 'The Grand Bazaar', stage: 'AS-ST-1',
      image: '53_g10_grandbazaar_d.png', x: .18, y: .62,
      lore: 'Pepe takes a sip of apricot juice. It tastes just as she remembers from her school days.',
    },
    {
      label: 'Gate', title: 'A missing guest', stage: 'AS-ST-1',
      image: '53_g1_menatmainstreet_d.png', x: .55, y: .61,
      lore: 'Medjehtiqedti has people waiting at every gate, but no one has seen the visiting shahzada.',
    },
  ],
  temple: [
    {
      label: 'Temple', title: 'The age of machines', stage: 'RI-4 After',
      image: 'bg_temple_2.png', x: .47, y: .37,
      lore: 'At the temple, Eunectes argues that Acahualla can’t keep settling everything with its fists.',
    },
    {
      label: 'Speakers', title: 'A familiar sound', stage: 'RI-2 After',
      image: 'bg_temple_1.png', x: .63, y: .69,
      lore: 'Gavial stops to listen. Is that really an AUS song playing all the way out here?',
    },
    {
      label: 'Palms', title: 'Back in the rainforest', stage: 'RI-2 Before',
      image: 'bg_jungleentrance.png', x: .8246, y: .41,
      lore: 'Gavial remembers the stifling air and the way the ground gives under every step.',
    },
  ],
  iberia: [
    {
      label: 'Sails', title: 'Canvas and finleather', stage: 'EP-1 After',
      image: '57_g3_newdeck_1.png', x: .52, y: .40,
      lore: 'The sails do more than catch the wind. They’ve just broken Isidro and Pascuala’s fall.',
    },
    {
      label: 'Bow', title: 'Salt on the horizon', stage: 'EP-7 Before',
      image: '57_i08.png', x: .75, y: .48,
      lore: 'Pascuala lowers her spyglass. A salt ship is heading straight for her through a cloud of dust.',
    },
    {
      label: 'Bones', title: 'A sea without water', stage: 'EP-1 Before',
      image: '57_g1_saltdesert_d.png', x: .34, y: .75,
      lore: 'Isidro reaches into the pale sea and comes up with salt crystals. Skeletons litter the shore.',
    },
  ],
  aegir: [
    {
      label: 'Beacon', title: 'The beacon launcher', stage: 'BP-1 After',
      image: '51_g1_beaconsquare.png', x: .49, y: .45,
      lore: 'Specter remembers seeing launchers like this one as a child on trips with her parents.',
    },
    {
      label: 'Shell', title: 'Milliarium’s framework', stage: 'BP-7 After',
      image: '51_i09_1.png', x: .68, y: .31,
      lore: 'Milliarium has traveled thousands of miles. Its framework holds the city together as it changes.',
    },
    {
      label: 'Streets', title: 'Power for the city', stage: 'BP-1 Before',
      image: '51_g4_aegirstreet_1.png', x: .29, y: .58,
      lore: 'Ægir researchers consider tapping a volcano. How would they defend such a long pipeline?',
    },
  ],
  chernobog: [
    {
      label: 'Taxi', title: 'The central district', stage: '7-13 Before',
      image: 'bg_chercen_1.png', x: .62, y: .75,
      lore: 'The yellow taxi comes from a later view of Chernobog, where Kal’tsit checks in with Raidian.',
    },
    {
      label: 'Fires', title: 'House to house', stage: '0-1 Before',
      image: 'avg_2_2.png', x: .73, y: .38,
      lore: 'As families flee the flames, Reunion orders a search of every room in the neighborhood.',
    },
    {
      label: 'Crossing', title: 'An early meeting', stage: '0-4 Before',
      image: 'bg_cher_5.png', x: .31, y: .68,
      lore: 'Dobermann runs into Ace well short of the rendezvous. Reunion is right behind them.',
    },
  ],
  'rhine-lab': [
    {
      label: 'Ascent', title: 'A light over Trimounts', stage: 'CW-8 After',
      image: '38_i16.png', x: .40, y: .17,
      lore: 'Justin Jr. watches the light climb and jokes that Rhine Lab should charge the city for the show.',
    },
    {
      label: 'Well', title: 'The energy well', stage: 'CW-8 After',
      image: '38_g15_energywell_glowed.png', x: .50, y: .64,
      lore: 'Silence picks up a powerful transmitter signal. Then she hears Director Jara’s voice.',
    },
    {
      label: 'Vivarium', title: 'Muelsyse’s vivarium', stage: 'CW-5 Before',
      image: '38_g10_ecolab.png', x: .75, y: .66,
      lore: 'Rosmontis studies the plants in Muelsyse’s lab, carefully recording each one in her notebook.',
    },
  ],
  minos: [
    {
      label: 'Sailboat', title: 'A rough crossing', stage: 'ME-ST-1',
      image: '69_i02.png', x: .65, y: .49,
      lore: 'Titi is turning green on deck. Xanthos offers her an apple and suggests closing her eyes.',
    },
    {
      label: 'Quay', title: 'The Delphi Canal', stage: 'ME-ST-1',
      image: '69_g1_rivercrossing.png', x: .47, y: .65,
      lore: 'Lykeion has been keeping time. Master Xanthos is ten minutes late for the first time.',
    },
    {
      label: 'Houses', title: 'Rent by the canal', stage: 'ME-4 Before',
      image: '69_g5_athenusalley.png', x: .33, y: .33,
      lore: 'An innkeeper pays dearly to get fresh fins from the boats. Today the ferrymen are late.',
    },
  ],
  kazdel: [
    {
      label: 'Brazier', title: 'A song in the square', stage: 'Falling Like Fireworks',
      image: '52_mini02_katzdalesquare_n.png', x: .5005, y: .2305,
      lore: 'A guitarist sings of the Soul Furnace as Kazdel’s sun. A burdenbeast stamps along in time.',
    },
    {
      label: 'Coals', title: 'Deep in the Soul Furnace', stage: 'What\'s in the Can?',
      image: '52_mini03_sarkazfurnace.png', x: .50, y: .55,
      lore: 'Nymph spots a faint glow. Qalaiša tells her she’s looking at the witchcraft core.',
    },
    {
      label: 'Workshops', title: 'Tracking a meteor', stage: 'The Streets on the Way Back',
      image: '49_g2_kazdelstreet_d.png', x: .75, y: .46,
      lore: 'A witness leads Nymph to a spot where a meteor fell. Ermi’s detector stays quiet.',
    },
  ],
  'who-is-real': [
    {
      label: 'Bridge', title: 'Lanterns in daylight', stage: 'WR-1 Before',
      image: 'bg_town.png', x: .48, y: .68,
      lore: 'Mr. Nothing wonders why someone has lit the lanterns across the bridge in broad daylight.',
    },
    {
      label: 'Lanterns', title: 'The village exit', stage: 'WR-2 After',
      image: 'bg_plankroad.png', x: .68, y: .63,
      lore: 'When Saga shows the way out of town, Mr. Nothing can barely see without a lantern.',
    },
    {
      label: 'Peaks', title: 'The scholar’s painting', stage: 'WR-1 Before',
      image: 'bg_landscape.png', x: .37, y: .41,
      lore: 'A storyteller tells of a scholar who promised to paint something the world had never seen.',
    },
  ],
  'under-tides': [
    {
      label: 'Ribs', title: 'The edge of Sal Viento', stage: 'SV-2 Before',
      image: 'ac18_02.png', x: .60, y: .24,
      lore: 'The map has led Skadi to a town under giant ribs. The smell of the sea makes a poor welcome.',
    },
    {
      label: 'Chapel', title: 'A roof in the distance', stage: 'SV-2 After',
      image: 'bg_ibcoastd.png', x: .33, y: .31,
      lore: 'As Skadi walks toward the shore, the chapel roof stays in sight but never seems any closer.',
    },
    {
      label: 'Houses', title: 'An unanswered greeting', stage: 'SV-2 Before',
      image: 'bg_ibtownd.png', x: .49, y: .55,
      lore: 'Skadi greets the people in the street. They have their eyes open, but no one turns to look.',
    },
  ],
  'ideal-city': [
    {
      label: 'Dome', title: 'Daylight beneath Acahualla', stage: 'IC-1 Before',
      image: '30_i01.png', x: .414, y: .31,
      lore: 'Inam can hardly believe Zeruertza lies below Acahualla. Elysium marvels at how the dome mimics sunlight.',
    },
    {
      label: 'Slide', title: 'The Great Aquapit', stage: 'IC-3 After',
      image: '30_g2_fountainlake.png', x: .62, y: .537,
      lore: 'A tipsy Durin challenges Elysium to a race. The first to shoot out of the slide face-first wins.',
    },
    {
      label: 'Tunnel', title: 'A path through the rock', stage: 'IC-6 Before',
      image: '30_g9_collapsedtunnel.png', x: .613, y: .83,
      lore: 'With the cutting equipment wrecked, Gavial clears a path to the tunnel wide enough for two people to walk side by side.',
    },
  ],
  'caerula-arbor': [
    {
      label: 'Roots', title: 'The experiment', stage: 'Caerula Ritual',
      image: 'pic_rogue_2_56.png', x: .50, y: .29,
      lore: 'What look like roots are tentacles. They draw energy from magma beneath the experimental hub.',
    },
    {
      label: 'Tide', title: 'A luminous tide', stage: 'Farewell',
      image: 'pic_rogue_2_51.png', x: .40, y: .70,
      lore: 'In “Farewell,” the tide glows under the stars as another year of unspoken promises comes due.',
    },
    {
      label: 'Stones', title: 'Carved stones', stage: 'At a Glance',
      image: 'pic_rogue_2_28.png', x: .78, y: .40,
      lore: 'The inscriptions shift. In one future you fight the Seaborn. In another, you lead them.',
    },
  ],
  'lake-silberneherze': [
    {
      label: 'Train', title: 'The Saintess Express', stage: 'RS-1 After',
      image: '45_g2_trainwalkway.png', x: .39, y: .59,
      lore: 'The conductor invites passengers to take in the view from either side of the express.',
    },
    {
      label: 'Statue', title: 'Monument to Kjeragandr', stage: 'RS-6 After',
      image: '45_g9_underkjerastastue.png', x: .63, y: .29,
      lore: 'Sciurus credits the Browntails with building the body of the statue, some thirty meters tall.',
    },
    {
      label: 'Ice', title: 'Lake Silberneherze', stage: 'RS-3 Before',
      image: '45_g6_lakescenery_d.png', x: .52, y: .78,
      lore: 'Leto finally sees the lake her mother spoke of. What impresses her is the depth of the ice.',
    },
  ],
  'karlan-pass': [
    {
      label: 'Peak', title: 'The avalanche', stage: 'OS-ST-1',
      image: '67_i02.png', x: .42, y: .31,
      lore: 'The first warning is a sharp crack. Then snow, rocks and black crystals sweep down Karlan Pass.',
    },
    {
      label: 'Station', title: 'Rescue at the railway', stage: 'OS-1 Before',
      image: '67_g1_stationruins.png', x: .48, y: .57,
      lore: 'Matterhorn directs the rescuers to set up medical tents with help from Paleroche reinforcements.',
    },
    {
      label: 'Lab', title: 'The Rhine Lab outpost', stage: 'OS-2 Before',
      image: '67_g2_rhineobservatory_o.png', x: .73, y: .38,
      lore: 'Villagers gather outside the station, convinced the foreigners’ iron house has angered Kjeragandr.',
    },
  ],
  wolumonde: [
    {
      label: 'Crescent', title: 'The Eighth Moon', stage: 'TW-1 Before',
      image: 'ac11_2.png', x: .45, y: .24,
      lore: 'Suzuran reads that Wolumonde means “The Eighth Moon.” Seven trading towns are its neighbors.',
    },
    {
      label: 'Square', title: 'Unexpected visitors', stage: 'TW-1 Before',
      image: 'bg_ltstreet1.png', x: .54, y: .54,
      lore: 'Outsiders have become so rare in this trading town that one resident fears a bad omen.',
    },
    {
      label: 'Ruins', title: 'Fire in the streets', stage: 'TW-8 Before',
      image: 'bg_ltstreet2.png', x: .35, y: .81,
      lore: 'As flames spread from house to house, the townspeople call for Tatjana and Severin.',
    },
  ],
  zwillingsturme: [
    {
      label: 'White', title: 'Ewigegnade', stage: 'ZT-6 Before',
      image: '44_g8_towersquare.png', x: .37, y: .27,
      lore: 'Ebenholz sees the white dress of the Eternal Grace in the pale stone of her spire.',
    },
    {
      label: 'Black', title: 'Grimmacht', stage: 'ZT-6 Before',
      image: '44_i09_2.png', x: .61, y: .32,
      lore: 'To Ebenholz, the dark spire resembles the black blade of Grimmacht, the Austere Authority.',
    },
    {
      label: 'Light', title: 'Arts above the spires', stage: 'ZT-6 Before',
      image: '44_i09_1.png', x: .49, y: .07,
      lore: 'The instruments double as Arts Units. As the crowd plays, rays of light cross in the clouds.',
    },
  ],
  'hortus-de-escapismo': [
    {
      label: 'Abbey', title: 'Winter provisions', stage: 'HE-ST-1',
      image: '39_g1_monasteryentrance.png', x: .43, y: .32,
      lore: 'A hunter brings meat to the monastery. Salted and dried in time, it could last the winter.',
    },
    {
      label: 'Viaduct', title: 'A road past the shelters', stage: 'HE-1 Before',
      image: '39_g4_gatheringplace_d.png', x: .7854, y: .4016,
      lore: 'Serpilia is surprised to find a road stretching from the monastery to the very edge of the city.',
    },
    {
      label: 'Flowers', title: 'The last blooms', stage: 'HE-ST-1',
      image: '39_g2_abandonsancturay.png', x: .4835, y: .6135,
      lore: 'An old man tells Arturia that the flowers in the sacrarium once grew all around the abbey.',
    },
  ],
} satisfies Record<string, TerraFind[]>;
