// Reviewed English story speaker IDs at script revision 40b8daff438a09f3b560b807a8b1c69f16545fda.
// Keys include the chapter because names recur across unrelated stories. Evidence
// names the focused portrait in the script or the supporting operator file / scene.
// Keep group labels, impersonations and ambiguous voices separate. Preserve the
// printed speaker name in dialogue. The reader compiler resolves alternate forms.
//
// An exact catalogue match can still be a job, species, or another person.
// For these labels require a reviewed operator appearance. Scoped NPC claims
// (e.g. Houei speaking as Midnight) take precedence within a chapter.
const scopedNames = new Map<string, string[]>([
  ['Courier', ['act10d5', 'act7d5', 'act7mini', 'story_blackd_set_2', 'story_cerber_set_1', 'story_yak_set_1']],
  ['Doc', ['act32side', 'story_iana_set_1', 'story_rdoc_set_1']],
  ['Durin', ['story_durin_set_1', 'story_nblade_set_1']],
  ['Executor', ['act4d0', 'story_excu2_set_1']],
  ['Frost', ['act17d0', 'act32side', 'story_blitz_set_1', 'story_rfrost_set_1']],
  ['Lin', []], // The bare name is the Rat King here. Lin Yühsia has her own reviewed aliases below.
  ['Mechanist', ['act19side', 'act40side', 'main_15', 'main_17', 'sandbox_2', 'story_beagle_set_1', 'story_closur_set_1', 'story_huang_set_1']],
  ['Midnight', ['act50side', 'act7d5', 'story_ethan_set_1', 'story_midn_set_1', 'story_orchid_set_2', 'story_spot_set_1', 'story_yuki_set_1']],
  ['Passenger', ['act18d0', 'story_sesa_set_1']],
  ['Rangers', ['act17d0', 'story_12fce_set_1', 'story_durin_set_1', 'story_nblade_set_1', 'story_plosis_set_1']],
  ['Record Keeper', ['act23side', 'act31side']],
  ['Steward', ['act7d5', 'story_adnach_set_1', 'story_ansel_set_1', 'story_ardign_set_1', 'story_glassb_set_1', 'story_melan_set_1']],
  ['Tragodia', []], // The teacher speaks. Lucian inherits the title afterwards.
]);

export function operatorNameInChapter(chapter: string, name: string) {
  return scopedNames.get(name)?.includes(chapter) ?? true;
}

export const storyOperatorAliases: Record<string, string> = {
  // 12F
  "story_12fce_set_1_46A": 'char_009_12fce', // char_009_12fce_1
  // Aak
  "act6d5_Back-Alley Doctor": 'char_225_haak', // char_225_haak_1
  "story_haak_set_1_A Doctor": 'char_225_haak', // avg_225_haak_1
  // Almond
  "act28side_Laura": 'char_4105_almond', // avg_4105_almond_1
  "story_almond_set_1_Laura": 'char_4105_almond', // avg_4105_almond_1
  // Ambriel
  "story_glaze_set_1_Young Ambriel": 'char_302_glaze', // Ambriel record
  // Amiya
  "act8mini_Young Amiya": 'char_002_amiya', // act8mini flashback
  // Aosta
  "story_broca_set_2_Aosta (In the Distance)": 'char_346_aosta', // Broca record, distant line
  // Aphrissa
  "rogue_6_Lorenz": 'char_4229_aphris', // 2:14 identifies Aphrissa. Only Toni speaks in 5 and 9.
  "act21mini_Lorenz": 'char_4229_aphris', // avg_4229_aphris_1
  // April
  "story_aprl_set_1_Aerlie": 'char_365_aprl', // avg_365_aprl_1
  // Archetto
  "act15d5_Hildegard": 'char_332_archet', // char_332_archet
  "act42side_Hildegard": 'char_332_archet', // Archetto record and char_332_archet
  "story_archet_set_1_Hildegard": 'char_332_archet', // Archetto record and char_332_archet
  // Arene
  "story_spikes_set_1_Randall": 'char_271_spikes', // avg_271_arene_1
  // Ashlock
  "act13d5_Ashlock Knight": 'char_431_ashlok', // Ashlock archive and record
  "act13side_Greynuty": 'char_431_ashlok', // Ashlock archive and record
  "act9mini_Ashlock Knight": 'char_431_ashlok', // Ashlock archive and record
  "act9mini_Greynuty": 'char_431_ashlok', // Ashlock archive and record
  "story_ashlok_set_1_Greynuty": 'char_431_ashlok', // Ashlock archive and record
  "story_fartth_set_1_Greynuty": 'char_431_ashlok', // Ashlock archive and record
  "story_flamtl_set_1_Greynuty": 'char_431_ashlok', // Ashlock archive and record
  // Astesia
  "story_tomimi_set_1_Passerby Liberi": 'char_274_astesi', // avg_274_astesia_1
  // Astgenne
  "act19side_Elena": 'char_135_halo', // avg_135_halo_1
  "story_halo2_set_1_Elena": 'char_135_halo', // Astgenne archive and records
  "story_halo_set_1_Elena": 'char_135_halo', // Astgenne archive and records
  // Astgenne the Lightchaser
  "act46side_Elena": 'char_1047_halo2', // avg_1047_halo2_1
  // Bassline
  "story_kaitou_set_1_Michael": 'char_4109_baslin', // 0:179, Zwillingstürme and avg_4109_baslin_1
  "act29side_Micha": 'char_4109_baslin', // avg_4109_baslin_1
  "act29side_Michael": 'char_4109_baslin', // avg_4109_baslin_1
  "act42side_Michael": 'char_4109_baslin', // avg_4109_baslin_1
  "story_baslin_set_1_Michael": 'char_4109_baslin', // avg_4109_baslin_1
  // Beehunter
  "story_brownb_set_1_Shura": 'char_137_brownb', // avg_137_brownb_1
  // Beeswax
  "story_beewax_set_1_Ankhesena": 'char_344_beewax', // avg_344_beewax_1
  // Bellone
  "act20mini_Demetri": 'char_4037_demetr', // avg_4037_demetr_1
  "act21side_Demetri": 'char_4037_demetr', // Bellone archive and Siracusa chapters
  "act38side_Demetri": 'char_4037_demetr', // Bellone archive and Siracusa chapters
  "story_vigil_set_2_Demetri": 'char_4037_demetr', // Bellone archive and Siracusa chapters
  // Blacknight
  "act15side_Travel-Weary Woman": 'char_476_blkngt', // avg_476_blkngt_1
  // Blemishine
  "act13d5_Maria": 'char_423_blemsh', // avg_npc_061
  "act13side_Maria": 'char_423_blemsh', // avg_npc_061
  "act17side_Maria": 'char_423_blemsh', // avg_npc_061
  "act30side_Foreign Tourist B": 'char_423_blemsh', // avg_npc_061
  "act9mini_Maria": 'char_423_blemsh', // avg_npc_061
  // Bobbing
  "act37side_Eliseo": 'char_487_bobb', // avg_487_bobb_1
  "story_bobb_set_1_Eliseo": 'char_487_bobb', // avg_487_bobb_1
  // Botani
  "story_botany_set_1_Tishinna": 'char_4223_botany', // avg_4223_botany_1
  // Breeze
  "story_breeze_set_1_Grace": 'char_275_breeze', // avg_275_breeze_1
  "story_breeze_set_2_Grace": 'char_275_breeze', // avgnew_275_breeze_1
  // Bryophyta
  "act27side_Enis": 'char_4106_bryota', // avg_4106_bryota_1
  "act27side_Guiltless Man": 'char_4106_bryota', // avg_4106_bryota_1
  "act27side_Male Passerby": 'char_4106_bryota', // avg_4106_bryota_1
  "story_bryota_set_1_Enis": 'char_4106_bryota', // avg_4106_bryota_1
  // Cairn
  "act47side_Ferne": 'char_4214_cairn', // avg_4214_cairn_1
  // Cardigan
  "story_ardign_set_1_Merry": 'char_209_ardign', // char_209_ardign
  // Cement
  "story_cement_set_1_Shana": 'char_464_cement', // Cement profile and record
  // Ch'en
  "act3d0_Female Tourist C": 'char_010_chen', // char_010_chen_summer
  "act49side_Ch'en Hui-chieh": 'char_010_chen', // Full name in the Lungmen story, distinct from Chao-ch’ien
  "main_8_Ch'en Hui-chieh": 'char_010_chen', // Full name in the Lungmen story, distinct from Chao-ch’ien
  // Chongyue
  "act23side_Shuo": 'char_2024_chyue', // Chongyue record
  "act40side_Shuo": 'char_2024_chyue', // avg_2024_chyue_1
  "act49side_Shuo": 'char_2024_chyue', // avg_2024_chyue_1
  "story_chyue_set_1_Shuo": 'char_2024_chyue', // avg_2024_chyue_1
  // Civilight Eterna
  "main_14_Theresa's Phantom": 'char_4134_cetsyr', // avg_4134_cetsyr_1
  "story_cetsyr_set_1_Shadow": 'char_4134_cetsyr', // avg_4134_cetsyr_1
  // Cliffheart
  "act14side_Ensia": 'char_173_slchan', // avgnew_173_slchan_1
  "act46side_Ensia": 'char_173_slchan', // avgnew_173_slchan_1
  "story_slchan_set_1_Ensia": 'char_173_slchan', // avgnew_173_slchan_1
  // Coldshot
  "act28side_Helena": 'char_4104_coldst', // avg_4104_coldst_1
  "act42side_Helena": 'char_4104_coldst', // avg_4104_coldst_1
  "story_coldst_set_1_Helena": 'char_4104_coldst', // avg_4104_coldst_1
  "story_jesca2_set_1_Helena": 'char_4104_coldst', // Jessica the Liberated record and act28side
  // Contrail
  "story_ctrail_set_1_Claudia": 'char_4165_ctrail', // avg_4165_ctrail_1
  // Courier
  "act14side_Weiss": 'char_198_blackd', // avg_198_blackd_1
  "act30side_Weiss": 'char_198_blackd', // avg_198_blackd_1
  "act46side_Weiss": 'char_198_blackd', // avg_198_blackd_1
  "story_blackd_set_1_Weiss": 'char_198_blackd', // avg_198_blackd_1
  "story_harold_set_1_Weiss": 'char_198_blackd', // avg_198_blackd_1
  "story_slchan_set_1_Weiss": 'char_198_blackd', // avg_198_blackd_1
  // Crackborne
  "main_17_Tonya": 'char_4225_tanya', // avg_4225_tanya_1
  "story_tanya_set_1_Tonya": 'char_4225_tanya', // avg_4225_tanya_1
  // Crownslayer
  "act21side_Lyudmila": 'char_1502_crosly', // char_1502_crowns
  "act38side_Lyudmila": 'char_1502_crosly', // avg_1502_crosly_1
  "story_crosly_set_1_Lyudmila": 'char_1502_crosly', // avg_1502_crosly_1
  // Czerny
  "story_pianst_set_1_Collapsed Czerny": 'char_4047_pianst', // Czerny record
  // Diamante
  "story_kaitou_set_1_Heinz": 'char_499_kaitou', // Diamante profile, Grinden appraiser
  // Ebenholz
  "act18side_Young Noble": 'char_4046_ebnhlz', // avg_4046_ebnhlz_1
  // Elysium
  "act39side_'Pelirrojito'": 'char_401_elysm', // avg_npc_450_1
  // Enforcer
  "act16side_Ezell": 'char_4036_forcer', // avg_4036_forcer_1
  "act42side_Ezell": 'char_4036_forcer', // avg_4036_forcer_1
  // Entelechia
  "act37side_Mysterious Vampire": 'char_4010_etlchi', // avg_npc_1521_1
  // Eunectes
  "act12d0_Zumama": 'char_416_zumama', // char_416_zumama_1
  // Executor
  "act16side_Federico": 'char_279_excu', // char_279_excu_4
  "story_excu_set_1_Federico": 'char_279_excu', // Executor record and act26side
  "story_excu_set_2_Federico": 'char_279_excu', // char_279_excu_4
  // Executor the Ex Foedere
  "act26side_Federico": 'char_1032_excu2', // avg_1032_excu2_1
  "act29side_Federico": 'char_1032_excu2', // avg_1032_excu2_1
  "act42side_Federico": 'char_1032_excu2', // avg_1032_excu2_1
  // Exusiai
  "act42side_Lemuel": 'char_103_angel', // Exusiai the New Covenant archive and Laterano flashbacks
  "story_mostma_set_2_Lemuel": 'char_103_angel', // Exusiai the New Covenant archive and Laterano flashbacks
  // Eyjafjalla
  "act27side_Adele": 'char_180_amgoat', // avg_180_amgoat_1
  "story_agoat2_set_1_Young Adele": 'char_180_amgoat', // Eyjafjalla the Hvít Aska record
  // Eyjafjalla the Hvít Aska
  "story_agoat2_set_1_Adele": 'char_1016_agoat2', // avg_1016_agoat2_1
  // FEater
  "story_panda_set_1_Wan Shêng-shêng": 'char_241_panda', // avg_241_panda_1
  // Fang the Fire-Sharpened
  "act21mini_Lucia": 'char_1036_fang2', // avg_1036_fang2_1
  // Fartooth
  "act13side_Justyna": 'char_430_fartth', // avg_430_fartth_1
  "act9mini_Justyna": 'char_430_fartth', // avg_430_fartth_1
  "story_fartth_set_1_Justyna": 'char_430_fartth', // avg_430_fartth_1
  "story_flamtl_set_1_Justyna": 'char_430_fartth', // avg_430_fartth_1
  // Fiammetta
  "act16side_Shimmering Vigil": 'char_300_phenxi', // Mostima’s nicknames in act16side
  "act16side_The Liberi Formerly Known As Shimmering Vigil": 'char_300_phenxi', // Mostima’s nicknames in act16side
  "act5d0_Chosen Overseer?": 'char_300_phenxi', // char_300_phenxi_1
  "act5d0_Suffering?": 'char_300_phenxi', // char_300_phenxi_1
  "act5d0_Treasure Guardian?": 'char_300_phenxi', // char_300_phenxi_1
  "story_angel_set_2_Dawn Destroyer": 'char_300_phenxi', // Mostima’s nicknames in act16side
  "story_mostma_set_1_One-Armed Chainsaw Guy": 'char_300_phenxi', // char_300_phenxi_1
  "story_mostma_set_1_Suffering": 'char_300_phenxi', // char_300_phenxi_1
  "story_mostma_set_1_Suffering?": 'char_300_phenxi', // char_300_phenxi_1
  // Figurino
  "act38side_Apprentice Tailor": 'char_4155_talr', // avg_4155_talr_1
  "act38side_Luchino": 'char_4155_talr', // avg_4155_talr_1
  // Firewhistle
  "story_firwhl_set_1_Agni": 'char_493_firwhl', // Firewhistle's Rim Billiton record, avg_493_firwhl_1
  // Flametail
  "act13d5_Flametail Knight": 'char_420_flamtl', // Flametail archive and record
  "act13d5_Sona": 'char_420_flamtl', // Flametail archive and record
  "act13side_Sona": 'char_420_flamtl', // Flametail archive and record
  "act9mini_Flametail Knight": 'char_420_flamtl', // Flametail archive and record
  "act9mini_Sona": 'char_420_flamtl', // Flametail archive and record
  "story_fartth_set_1_Sona": 'char_420_flamtl', // Flametail archive and record
  "story_flamtl_set_1_Sona": 'char_420_flamtl', // Flametail archive and record
  "story_wildmn_set_1_Sona": 'char_420_flamtl', // Flametail archive and record
  // Franka
  "story_franka_set_1_Young Franka": 'char_106_franka', // Franka record
  // Friston-3
  "act25side_'Preserver'": 'char_4093_frston', // 23:365–366 names Trevor directly, see Friston-3's engineering record
  "act25side_Trevor Friston": 'char_4093_frston', // 23:365, also the transition in main_15/12
  "main_15_Trevor Friston": 'char_4093_frston',
  "main_15_Friston": 'char_4093_frston',
  // Gnosis
  "act14side_Boy Gnosis": 'char_206_gnosis', // avg_npc_290_1
  "act14side_Young Gnosis": 'char_206_gnosis', // act14side childhood scenes
  // Goldenglow
  "act10mini_Susie": 'char_377_gdglow', // avg_377_gdglow_1
  "story_gdglow_set_1_Susie": 'char_377_gdglow', // avg_377_gdglow_1
  // Gracebearer
  "act42side_Alert Nun": 'char_4187_graceb', // avg_4187_graceb_1
  "act42side_Nueda": 'char_4187_graceb', // avg_4187_graceb_1
  // Grain Buds
  "act31side_Mischievous Girl": 'char_4122_grabds', // avg_4122_grabds_1
  "story_grabds_set_1_Girl Passing By": 'char_4122_grabds', // avg_4122_grabds_1
  // Gravel
  "act13d5_Senomy": 'char_237_gravel', // act13side, answering the knight’s call for Gravel
  "act13side_Senomy": 'char_237_gravel', // act13side, answering the knight’s call for Gravel
  // Gummy
  "act10d5_Lada": 'char_196_sunbr', // char_196_sunbr_1
  "story_sunbr_set_1_Lada": 'char_196_sunbr', // char_196_sunbr_1
  "story_sunbr_set_2_Lada": 'char_196_sunbr', // Children of Ursus and Gummy record
  // Harmonie
  "story_hamoni_set_1_Rosalie": 'char_297_hamoni', // Harmonie record, academy flashback
  // Harold
  "act30side_Victorian Viscount": 'char_4114_harold', // avg_4114_harold_1
  // Haruka
  "act44side_Momoka": 'char_4202_haruka', // Haruka archive and avg_4202_haruka_1
  // Hellagur
  "main_17_Solemn Soldier": 'char_188_helage', // avg_188_helage_1
  // Horn
  "story_hamoni_set_1_Rita": 'char_4039_horn', // Harmonie record and Horn archive
  // Hoshiguma
  "act6d5_Madame Oni": 'char_136_hsguma', // char_136_hsguma
  // Hung
  "act6d5_Full-time Security Guard": 'char_226_hmau', // char_226_hmau_1
  // Indigo
  "act7mini_Aria": 'char_469_indigo', // avg_469_indigo_1
  // Insider
  "act16side_Richele": 'char_498_inside', // Insider archive and record
  "act26side_Richele": 'char_498_inside', // Insider archive and record
  "act42side_Richele": 'char_498_inside', // Insider archive and record
  "story_glaze_set_1_Richele": 'char_498_inside', // Insider archive and record
  "story_inside_set_1_Richele": 'char_498_inside', // Insider archive and record
  // Irene
  "act17side_Inquisitor Irene": 'char_4009_irene', // avg_4009_irene_1
  "act18d3_Inquisitor": 'char_4009_irene', // avg_npc_182 in Sal Viento and Irene record
  "act18d3_Inquisitor Irene": 'char_4009_irene', // avg_npc_182 in Sal Viento and Irene record
  "story_irene_set_1_Inquisitor Irene": 'char_4009_irene', // avg_4009_irene_1
  // Istina
  "act10d5_Anna": 'char_195_glassb', // char_195_glassb_2
  "story_sunbr_set_2_Anna": 'char_195_glassb', // Children of Ursus and Gummy record
  // Jieyun
  "act23side_Exotically Dressed Girl": 'char_4078_bdhkgt', // avg_4078_bdhkgt_1
  "act23side_Injured Girl": 'char_4078_bdhkgt', // avg_4078_bdhkgt_1
  // Ju
  "act49side_Peculiar-looking Artisan": 'char_4221_ju', // avg_4221_ju_1
  // Justice Knight
  "act13side_'Justice Knight'": 'char_4000_jnight', // avg_4000_jnight_1
  "main_15_'Justice Knight'": 'char_4000_jnight', // Justice Knight record and act13side
  "story_closur_set_1_'Justice Knight'": 'char_4000_jnight', // Justice Knight record and act13side
  "story_fartth_set_1_'Justice Knight'": 'char_4000_jnight', // Justice Knight record and act13side
  "story_jnight_set_1_'Justice Knight'": 'char_4000_jnight', // Justice Knight record and act13side
  // Kal'tsit
  "main_15_AMa-10": 'char_003_kalts', // act25side/18 names Kal'tsit
  "act18d0_Mysterious Woman": 'char_003_kalts', // char_003_kaltsn07_1
  "story_wintim_set_1_Feline Researcher": 'char_003_kalts', // char_003_kalts_1
  // Kazemaru
  "act10mini_Kite the Recorder": 'char_4016_kazema', // avg_4016_kazema_1
  "story_kazema_set_1_Kite the Recorder": 'char_4016_kazema', // Kazemaru records and act10mini
  "story_kazema_set_2_Kite the Recorder": 'char_4016_kazema', // avg_4016_kazema_1
  "story_kazema_set_2_Lively Student": 'char_4016_kazema', // avg_4016_kazema_1
  // Kjera
  "act14side_Kjarr": 'char_4013_kjera', // Kjera record and Pramanix the Prerita archive
  "act30side_Kjarr": 'char_4013_kjera', // Kjera record and Pramanix the Prerita archive
  "act46side_Kjarr": 'char_4013_kjera', // Kjera record and Pramanix the Prerita archive
  "act46side_Kjeragandr": 'char_4013_kjera', // Enya recognizes Kjarr in act46side part 22
  "story_kjera_set_1_Kjarr": 'char_4013_kjera', // Kjera record and Pramanix the Prerita archive
  "story_slchan_set_1_Kjarr": 'char_4013_kjera', // Kjera record and Pramanix the Prerita archive
  // Kroos
  "act21mini_Ashley": 'char_124_kroos', // char_124_kroos_1
  // La Pluma
  "act12side_Rafaela": 'char_421_crow', // avg_421_laplum_1
  "act21mini_Rafaela": 'char_421_crow', // avg_421_laplum_1
  // Lava
  "act6d5_Lava..": 'char_121_lava', // act6d5 punctuation
  // Leizi
  "act31side_Lin Qingyan": 'char_306_leizi', // avg_npc_039_1
  "act40side_Lin Qingyan": 'char_306_leizi', // Leizi the Thunderbringer archive and act19mini
  "act49side_Lin Qingyan": 'char_306_leizi', // Leizi the Thunderbringer archive and act19mini
  "main_6_Censor": 'char_306_leizi', // avg_npc_039_1
  "story_leizi_set_1_Lin Qingyan": 'char_306_leizi', // avg_npc_039_1
  // Leizi the Thunderbringer
  "act19mini_Lin Qingyan": 'char_1043_leizi2', // avg_1043_leizi2_1
  // Lessing
  "act29side_Stern Youth": 'char_4011_lessng', // avg_4011_lessng_1
  // Leto
  "act10d5_Rosalind": 'char_194_leto', // char_194_rosali_1
  "story_sunbr_set_2_Rosalind": 'char_194_leto', // Leto profile and Children of Ursus
  // Lin
  "act12side_Lin Yühsia": 'char_4080_lin', // Lin profile and act23side, distinct from Lin Gray
  "act23side_Lin Yühsia": 'char_4080_lin', // avg_4080_lin_1
  "act44side_Lin Yühsia": 'char_4080_lin', // avg_4080_lin_1
  "main_6_Lin Yühsia": 'char_4080_lin', // Lin profile and act23side, distinct from Lin Gray
  "main_7_Lin Yühsia": 'char_4080_lin', // Lin profile and act23side, distinct from Lin Gray
  "story_chen2_set_2_Lin Yühsia": 'char_4080_lin', // Lin profile and act23side, distinct from Lin Gray
  "story_chen_set_1_Lin Yühsia": 'char_4080_lin', // Lin profile and act23side, distinct from Lin Gray
  "story_hmau_set_2_Lin Yühsia": 'char_4080_lin', // avg_4080_lin_1
  "story_lin_set_1_Lin Yühsia": 'char_4080_lin', // avg_4080_lin_1
  "story_strong_set_2_Lin Yühsia": 'char_4080_lin', // avg_4080_lin_1
  // Lucilla
  "act34side_Excited Ægir": 'char_4079_haini', // avg_4079_haini_1
  // Lumen
  "act17side_Jordi": 'char_4042_lumen', // avg_4042_lumen_1
  "act34side_Jordi": 'char_4042_lumen', // Lumen archive and act17side
  "story_lumen_set_1_Jordi": 'char_4042_lumen', // avg_4042_lumen_1
  // Luo Xiaohei
  "story_lolxh_set_1_Xiaohei": 'char_4067_lolxh', // avg_lolxh_4067_1
  // Manticore
  "story_mantic_set_1_Panicked Manticore Girl": 'char_215_mantic', // Manticore record, recruitment scene
  // Matsukiri
  "act44side_Moriuchi": 'char_4199_makiri', // avg_4199_makiri_1
  "act44side_Yatai Vendor": 'char_4199_makiri', // avg_4199_makiri_1
  "story_kichi_set_1_Moriuchi": 'char_4199_makiri', // Matsukiri archive and act44side
  "story_makiri_set_1_Moriuchi": 'char_4199_makiri', // Matsukiri archive and act44side
  // May
  "story_mm_set_1_Metis": 'char_133_mm', // avg_133_mm_1
  // Melanite
  "story_melnte_set_1_Breonna": 'char_4006_melnte', // avg_4006_melnte_1
  // Meteorite
  "story_meteo_set_1_Blunt Wedge": 'char_219_meteo', // avg_219_meteo_1
  // Minimalist
  "act20side_A little kid?": 'char_4054_malist', // avg_4054_malist_1
  "act20side_Mature Durin": 'char_4054_malist', // avg_4054_malist_1
  "act20side_Maybe a Metal Crab?": 'char_4054_malist', // avg_4054_malist_1
  "act20side_Not a Metal Crab": 'char_4054_malist', // avg_4054_malist_1
  "act20side_Pint-Sized Durin": 'char_4054_malist', // avg_4054_malist_1
  "act20side_Stitch Canvas": 'char_4054_malist', // avg_4054_malist_1
  // Miss.Christine
  "act43side_Mysterious and Elegant Creature": 'char_4198_christ', // Miss.Christine record and avg_4198_christ_1
  "story_christ_set_1_Mysterious and Elegant Creature": 'char_4198_christ', // Miss.Christine record and avg_4198_christ_1
  // Misumi Uika
  "act45side_Uika Misumi": 'char_4184_dolris', // avg_4184_dolris_1
  // Mitm
  "act17mini_Leisurely Passerby": 'char_4147_mitm', // avg_4147_mitm_1
  "act17mini_Pohl": 'char_4147_mitm', // avg_4147_mitm_1
  "story_mitm_set_1_Pohl": 'char_4147_mitm', // avg_4147_mitm_1
  // Mostima
  "story_angel_set_2_Distant Mostima": 'char_213_mostma', // Exusiai record
  // Mountain
  "act25side_Anthony": 'char_264_f12yin', // 5:167, Rhine Lab and avg_264_f12yin_1
  "act15d0_Anthony": 'char_264_f12yin', // char_264_mountain_1
  "story_f12yin_set_2_Anthony": 'char_264_f12yin', // avg_264_f12yin_1
  // Mr. Nothing
  "story_nothin_set_1_'Mr. Chasteberry'": 'char_455_nothin', // avgnew_455_nothing_1
  // Mulberry
  "story_mberry_set_1_Gu Ning-Ning": 'char_473_mberry', // avg_473_mberry_1
  // Nearl
  "act13d5_Margaret": 'char_148_nearl', // char_148_nearl_1
  "act9mini_Margaret": 'char_148_nearl', // char_148_nearl_ns_1
  "story_blemsh_set_1_Margaret": 'char_148_nearl', // Kazimierz family dialogue and act13side
  // Nearl the Radiant Knight
  "act12mini_Margaret": 'char_1014_nearl2', // avg_1014_nearl2_1
  "act13side_Margaret": 'char_1014_nearl2', // avg_1014_nearl2_1
  "act13side_The Radiant Knight": 'char_1014_nearl2', // avg_1014_nearl2_1
  "act18mini_Margaret": 'char_1014_nearl2', // avg_1014_nearl2_1
  "main_14_Margaret": 'char_1014_nearl2', // avg_1014_nearl2_1
  "story_nearl2_set_1_Margaret": 'char_1014_nearl2', // avg_1014_nearl2_1
  // Necrass
  "act18mini_Eblana": 'char_450_necras', // Necrass profile, avg_npc_722_1
  "act22side_Eblana": 'char_450_necras', // Necrass profile, avg_npc_722_1
  "act41side_Cold Young Dragon": 'char_450_necras', // act41side parts 13 and 18, Eblana identified by The Singer
  "act41side_Eblana": 'char_450_necras', // avg_450_necras_1
  "act41side_Greedy Red Dragon": 'char_450_necras', // avg_450_necras_1
  "act41side_Mysterious Woman": 'char_450_necras', // act41side parts 13 and 18, Eblana identified by The Singer
  "main_12_Eblana": 'char_450_necras', // Necrass profile, avg_npc_722_1
  "main_13_Eblana": 'char_450_necras', // Necrass profile, avg_npc_722_1
  "main_14_Eblana": 'char_450_necras', // Necrass profile, avg_npc_722_1
  // Nymph
  "act17mini_Familiar Voice": 'char_4146_nymph', // avg_4146_nymph_1
  "act17mini_Overwhelmed Girl": 'char_4146_nymph', // avg_4146_nymph_1
  // Orchid
  "act7d5_Orchid.": 'char_278_orchid', // char_278_orchid_1
  // Pallas
  "act48side_'Kereseira'": 'char_485_pallas', // avgnew_482_pallas_1
  // Papyrus
  "act35side_Anat": 'char_4139_papyrs', // avg_4139_papyrs_1
  // Passenger
  "act18d0_'Sand Soldier'": 'char_472_pasngr', // Passenger archive, avg_npc_172_1 in act18d0
  "act18d0_Elliot": 'char_472_pasngr', // Passenger archive, avg_npc_172_1 in act18d0
  // Pedro
  "act21mini_Rookie True Bolívarian Guerrilla": 'char_4234_pedro', // avg_4234_pedro_1
  // Penance
  "act20mini_Lavinia": 'char_4065_judge', // avg_4065_judge_1
  "act21side_Lavinia": 'char_4065_judge', // avg_4065_judge_1
  "act38side_Lavinia": 'char_4065_judge', // avg_4065_judge_1
  "story_judge_set_1_Lavinia": 'char_4065_judge', // avg_4065_judge_1
  "story_vigil_set_1_Lavinia": 'char_4065_judge', // avg_4065_judge_1
  "story_vigil_set_2_Lavinia": 'char_4065_judge', // avg_4065_judge_1
  // Perfumer
  "story_flower_set_2_Lena": 'char_181_flower', // Perfumer record
  // Perfumer the Distilled
  "act48side_Lena": 'char_1022_flwr2', // avg_1022_flwr2_1
  // Phantom
  "act43side_Lucian": 'char_250_phatom', // Tragodia archive and char_250_phantom_1 in act43side
  "act43side_Young Lucian": 'char_250_phatom', // Tragodia archive and char_250_phantom_1 in act43side
  "story_christ_set_1_Lucian": 'char_250_phatom', // Tragodia archive and char_250_phantom_1 in act43side
  // Pinecone
  "act15d0_Mina": 'char_440_pinecn', // char_440_pinecone
  // Platinum
  "act9mini_Centaurea": 'char_204_platnm', // act9mini part 6 explicitly identifies the new Platinum
  // Poncirus
  "act27side_Ann-Maier": 'char_488_buildr', // Poncirus archive and record
  "story_buildr_set_1_Ann-Maier": 'char_488_buildr', // Poncirus archive and record
  // Pozëmka
  "act20side_Avdotya": 'char_4055_bgsnow', // avg_4055_bgsnow_1
  "story_bgsnow_set_1_Avdotya": 'char_4055_bgsnow', // avg_4055_bgsnow_1
  "story_gvial2_set_1_Avdotya": 'char_4055_bgsnow', // avg_4055_bgsnow_1
  // Pramanix
  "act14side_Enya": 'char_174_slbell', // avg_174_slbell_1
  "act14side_Sleepyhead Enya": 'char_174_slbell', // Kjera profile and act14side
  "act46side_Enya": 'char_174_slbell', // Kjera profile and act14side
  "story_kjera_set_1_Enya": 'char_174_slbell', // avg_174_slbell_1
  "story_slbell_set_1_Enya": 'char_174_slbell', // avg_174_slbell_1
  // Proviso
  "act12mini_Deszcz": 'char_4032_provs', // Proviso profile and record
  "story_provs_set_1_Deszcz": 'char_4032_provs', // avg_4032_provs_1
  // Ptilopsis
  "story_plosis_set_1_Joyce": 'char_128_plosis', // Ptilopsis record and story_silent_set_1
  "story_silent_set_1_Joyce": 'char_128_plosis', // avg_128_plosis_1
  "story_silent_set_1_Joyce Moore": 'char_128_plosis', // avg_128_plosis_1
  // Puzzle
  "act22side_Fischer": 'char_4017_puzzle', // avg_4017_puzzle_1
  "story_puzzle_set_1_Fischer": 'char_4017_puzzle', // avgnew_4017_puzzle_1
  "story_puzzle_set_1_Mr. Conrad": 'char_4017_puzzle', // avgnew_4017_puzzle_1
  // Ray
  "act16mini_Reticent Customer": 'char_4117_ray', // avg_4117_ray_1
  "act16mini_Truckjacker": 'char_4117_ray', // avg_4117_ray_1
  // Record Keeper
  "act19mini_Yun Qingping": 'char_4196_reckpr', // avg_4196_reckpr_1
  "act31side_Yun Qingping": 'char_4196_reckpr', // avg_npc_791_1
  "act49side_Yun Qingping": 'char_4196_reckpr', // avg_4196_reckpr_1
  "story_reckpr_set_1_Teenaged Yun Qingping": 'char_4196_reckpr', // avg_npc_791_1
  "story_reckpr_set_1_Yun Qingping": 'char_4196_reckpr', // avg_4196_reckpr_1
  // Reed
  "act22side_Loughshinny": 'char_261_sddrag', // Necrass archive, act41side identifies the sister in Hillock
  "act41side_'The Leader'": 'char_261_sddrag', // Necrass archive, act41side identifies the sister in Hillock
  "act41side_Warm Young Dragon": 'char_261_sddrag', // act41side parts 13–14, childhood and County Hillock
  "main_9_'The Leader'": 'char_261_sddrag', // act41side parts 13–14, childhood and County Hillock
  // Reed the Flame Shadow
  "act41side_Loughshinny": 'char_1020_reed2', // avg_1020_reed2_1
  "act41side_Noble Red Dragon": 'char_1020_reed2', // avg_1020_reed2_1
  // Ripresa
  "act20mini_Liesel": 'char_4031_liesel', // avg_4031_liesel_1
  // Rockrock
  "story_rockr_set_1_Rochelle": 'char_4040_rockr', // avg_4040_rockr_1
  // Rosa
  "act10d5_Natalya": 'char_197_poca', // char_197_poca_1
  "story_sunbr_set_2_Natalya": 'char_197_poca', // Children of Ursus and Gummy record
  // Rose Salt
  "act39side_Conniving Vendor": 'char_4163_rosesa', // avg_4163_rosesa_1
  "act39side_Pascuala": 'char_4163_rosesa', // avg_4163_rosesa_1
  // Saileach
  "main_9_Janie": 'char_479_sleach', // avg_479_sleach_1
  "story_sleach_set_2_Janie": 'char_479_sleach', // avg_479_sleach_1
  // Sand Reckoner
  "act35side_Lazvar": 'char_4140_lasher', // avg_4140_lasher_1
  "act35side_Slumbering Citizen": 'char_4140_lasher', // avg_4140_lasher_1
  "story_lasher_set_1_Lazvar": 'char_4140_lasher', // avg_4140_lasher_1
  // Sankta Miksaparato
  "act42side_Patrizion": 'char_4194_rmixer', // Sankta Miksaparato profile
  "story_phenxi_set_1_Patrizion": 'char_4194_rmixer', // Sankta Miksaparato profile
  // Santalla
  "act4d0_Simone": 'char_341_sntlla', // char_341_amona_2
  // Savage
  "act16mini_No-Nonsense Woman": 'char_230_savage', // avg_230_savage_1
  // Shalem
  "act43side_Abyss": 'char_4025_aprot2', // Crimson Troupe history and Shalem record
  "story_aprot2_set_1_Abyss": 'char_4025_aprot2', // avg_4025_aprot2_1
  // Shu
  "story_grabds_set_1_Passing Xian": 'char_2025_shu', // avg_2025_shu_1
  // Siege
  "main_14_Vina": 'char_112_siege', // avg_npc_407_1
  "main_15_Vina": 'char_112_siege', // Vina Victoria archive and act37side
  // SilverAsh
  "act14side_Boy Enciodes": 'char_172_svrash', // SilverAsh archive, act14side childhood scenes
  "act14side_Enciodes": 'char_172_svrash', // avg_172_svrash_1
  "act14side_Young Enciodes": 'char_172_svrash', // SilverAsh archive, act14side childhood scenes
  "act46side_Enciodes": 'char_172_svrash', // avg_172_svrash_1
  "story_blackd_set_1_Enciodes": 'char_172_svrash', // SilverAsh archive, act14side childhood scenes
  "story_gnosis_set_1_Enciodes": 'char_172_svrash', // SilverAsh archive, act14side childhood scenes
  "story_harold_set_1_Enciodes": 'char_172_svrash', // SilverAsh archive, act14side childhood scenes
  "story_svrash_set_1_Enciodes": 'char_172_svrash', // avg_172_svrash_1
  "story_svrash_set_2_Enciodes": 'char_172_svrash', // avg_172_svrash_1
  // Skybox
  "act47side_Gordon": 'char_4213_skybx', // Skybox archive and avg_4213_skybx_1
  // Snegurochka
  "main_16_Ksenia": 'char_4208_wintim', // avg_4208_wintim_1
  "story_wintim_set_1_Ksenia": 'char_4208_wintim', // avg_4208_wintim_1
  "story_wintim_set_1_Woman": 'char_4208_wintim', // avg_4208_wintim_1
  "story_wintim_set_1_Young Woman": 'char_4208_wintim', // avg_4208_wintim_1
  // Snow Hunter
  "act46side_Joanna": 'char_4211_snhunt', // avg_4211_snhunt_1
  "act46side_Young Huntress": 'char_4211_snhunt', // avg_4211_snhunt_1
  "story_halo2_set_1_Joanna": 'char_4211_snhunt', // avg_4211_snhunt_1
  "story_snhunt_set_1_Joanna": 'char_4211_snhunt', // avg_4211_snhunt_1
  // Snowsant
  "act6d5_Snowsant..": 'char_383_snsant', // char_383_snsant_1
  // Spot
  "story_spot_set_1_Youth": 'char_284_spot', // char_284_spot_1
  // Spuria
  "act26side_Serpilia": 'char_4015_spuria', // avg_4015_spuria_1
  "story_spuria_set_1_Serpilia": 'char_4015_spuria', // avg_4015_spuria_1
  // Stainless
  "act18mini_Feist": 'char_4072_ironmn', // avg_4072_ironmn_1
  "act37side_Feist": 'char_4072_ironmn', // avg_4072_ironmn_1
  "main_10_Feist": 'char_4072_ironmn', // Stainless record, avg_npc_402_1 in main_11
  "main_11_Feist": 'char_4072_ironmn', // avg_4072_ironmn_1
  "main_12_Feist": 'char_4072_ironmn', // avg_4072_ironmn_1
  "main_13_Feist": 'char_4072_ironmn', // avg_4072_ironmn_1
  "main_14_Feist": 'char_4072_ironmn', // avg_4072_ironmn_1
  "story_ironmn_set_1_Feist": 'char_4072_ironmn', // Stainless record, avg_npc_402_1 in main_11
  // Surfer
  "act42side_Tila": 'char_4052_surfer', // Blacksteel, Surfer's EN handbook profile
  // Swire
  "act6d5_Rich Girl": 'char_308_swire', // char_308_swire_1
  "story_swire_set_1_Young Swire": 'char_308_swire', // Swire record
  // Tequila
  "act12side_Ernesto": 'char_486_takila', // avg_486_espumo_1
  "act21mini_Ernesto": 'char_486_takila', // avg_486_espumo_1
  "story_mizuki_set_1_Ernesto": 'char_486_takila', // avg_486_espumo_1
  // Texas
  "story_sora_set_2_Texas (in the car)": 'char_102_texas', // Sora record, Penguin Logistics car scene
  // Thorns
  "act39side_Isidro": 'char_293_thorns', // avg_293_thorns_1
  // Titi
  "act48side_'Outlander'": 'char_4056_titi', // avg_4056_titi_1
  // Togawa Sakiko
  "act45side_Sakiko Togawa": 'char_4182_oblvns', // avg_4182_oblvns_1
  // Ukusik
  "act51side_Aloof Girl": 'char_4224_turdus', // avg_4224_turdus_1
  // Ulpianus
  "act17side_Bizarre Hunter": 'char_4145_ulpia', // avg_npc_445_1
  // Underflow
  "act34side_Astute Officer": 'char_4137_udflow', // avg_4137_udflow_1
  "act34side_Secunda": 'char_4137_udflow', // avg_4137_udflow_1
  "main_15_Secunda": 'char_4137_udflow', // avg_4137_udflow_1
  // Varkáris
  "act48side_Ferryman": 'char_4166_varkis', // avg_4166_varkis_1
  "act48side_Xanthos": 'char_4166_varkis', // avg_4166_varkis_1
  // Vendela
  "main_13_Magdelene": 'char_494_vendla', // avg_494_vendla_1
  "story_vendla_set_1_Magdelene": 'char_494_vendla', // avg_494_vendla_1
  // Vetochki
  "main_16_Young Miner": 'char_4207_branch', // avg_4207_branch_1
  // Vigil
  "act20mini_Leontuzzo": 'char_427_vigil', // Vigil record and avg_npc_1541_1
  "act21side_Leontuzzo": 'char_427_vigil', // avg_427_vigil_1
  "act38side_Leontuzzo": 'char_427_vigil', // Vigil record and avg_npc_1541_1
  "story_judge_set_1_Leontuzzo": 'char_427_vigil', // avg_427_vigil_1
  "story_vigil_set_1_Leontuzzo": 'char_427_vigil', // avg_427_vigil_1
  "story_vigil_set_2_Leontuzzo": 'char_427_vigil', // avg_427_vigil_1
  // Vina Victoria
  "act18mini_Vina": 'char_1019_siege2', // avg_1019_siege2_1
  "act37side_Vina": 'char_1019_siege2', // avg_1019_siege2_1
  "sandbox_2_Vina": 'char_1019_siege2', // avg_1019_siege2_1 with Morgan, Indra and Dagda
  "story_closur_set_1_Vina": 'char_1019_siege2', // avg_1019_siege2_1
  // Violet Mizutsune Orchid
  "act50side_Calm Hunter": 'char_1048_orchd2', // avg_1048_orchd2_1
  // Virtuosa
  "act26side_Arturia": 'char_245_cello', // Virtuosa archive and act29side
  "act29side_Arturia": 'char_245_cello', // avg_245_cello_1
  "act42side_Arturia": 'char_245_cello', // avg_245_cello_1
  "story_cello_set_1_Arturia": 'char_245_cello', // avg_245_cello_1
  "story_excu_set_2_Arturia": 'char_245_cello', // Virtuosa archive and act29side
  // Viviana
  "act13side_Droste": 'char_4098_vvana', // 0:48–51, Viviana Droste and the Candle Knight
  "act13side_Candle Knight": 'char_4098_vvana', // Viviana archive, Kazimierz competition
  "act13side_The Candle Knight": 'char_4098_vvana', // Viviana archive, Kazimierz competition
  // Viy
  "main_17_Scioppa": 'char_4226_veen', // avg_4226_veen_1
  // Vulcan
  "act7d5_Vulcan.": 'char_163_hpsts', // act7d5 punctuation
  // Vulpisfoglia
  "act38side_Ingrid": 'char_4026_vulpis', // avg_4026_vulpis_1
  // Waai Fu
  "act6d5_Ally of Justice #1": 'char_243_waaifu', // char_243_waaifu_1
  // Wakaba Mutsumi
  "act45side_'Mutsumi'": 'char_4183_mortis', // avg_4183_mortis_1
  "act45side_Mutsumi Wakaba": 'char_4183_mortis', // avg_4183_mortis_1
  // Wanqing
  "act31side_He Sheng": 'char_4119_wanqin', // avg_4119_wanqin_1
  "act31side_Rustic Youth": 'char_4119_wanqin', // avg_4119_wanqin_1
  "story_shu_set_1_He Sheng": 'char_4119_wanqin', // avg_4119_wanqin_1
  "story_wanqin_set_1_He Sheng": 'char_4119_wanqin', // avg_4119_wanqin_1
  // Warmy
  "act16mini_Potlid": 'char_4081_warmy', // avg_4081_warmy_1
  // Whislash
  "act13d5_Zofia": 'char_265_sophia', // Whislash archive, Maria addresses Zofia in act30side
  "act13side_Zofia": 'char_265_sophia', // Whislash archive, Maria addresses Zofia in act30side
  "act30side_Foreign Tourist A": 'char_265_sophia', // Whislash archive, Maria addresses Zofia in act30side
  "act9mini_Zofia": 'char_265_sophia', // Whislash archive, Maria addresses Zofia in act30side
  "story_nearl2_set_1_Zofia": 'char_265_sophia', // Whislash archive, Maria addresses Zofia in act30side
  "story_sophia_set_1_Zofia": 'char_265_sophia', // Whislash archive, Maria addresses Zofia in act30side
  // Wild Mane
  "act13side_Iwona": 'char_496_wildmn', // avg_496_wdmane_1
  "act9mini_A Wild Knight": 'char_496_wildmn', // avg_496_wdmane_1
  "act9mini_Iwona": 'char_496_wildmn', // avg_496_wdmane_1
  "story_fartth_set_1_Iwona": 'char_496_wildmn', // Wild Mane archive and record
  "story_flamtl_set_1_Iwona": 'char_496_wildmn', // avg_496_wdmane_1
  "story_jnight_set_1_Iwona": 'char_496_wildmn', // Wild Mane archive and record
  "story_wildmn_set_1_Iwona": 'char_496_wildmn', // avg_496_wdmane_1
  // Wind Chimes
  "act14mini_Messenger": 'char_4083_chimes', // avg_4083_chimes_1
  // Windflit
  "story_windft_set_1_Gantt Jr.": 'char_433_windft', // avg_433_windft_1
  // Wulfenite
  "story_wulfen_set_1_Muriel": 'char_4171_wulfen', // avg_4171_wulfen_1
  // Xingzhu
  "act40side_Anxious Lady": 'char_4172_xingzh', // avg_4172_xingzh_1
  "act40side_Ning Yin": 'char_4172_xingzh', // avg_4172_xingzh_1
  "act49side_Ning Yin": 'char_4172_xingzh', // Yan chapters, avg_4172_xingzh_1 in act40side
  // Yahata Umiri
  "act45side_Umiri Yahata": 'char_4186_tmoris', // avg_4186_tmoris_1
  // Yu
  "act40side_Young Chef": 'char_2026_yu', // avg_2026_yu_1
  // Yūtenji Nyamu
  "act45side_Lost Girl": 'char_4185_amoris', // avg_4185_amoris_1
  "act45side_Nyamu Yūtenji": 'char_4185_amoris', // avg_4185_amoris_1
  // Zima
  "act10d5_Sonya": 'char_115_headbr', // char_115_headbr_9
  "story_headbr_set_2_Sonya": 'char_115_headbr', // Children of Ursus and Gummy record
  "story_sunbr_set_2_Sonya": 'char_115_headbr', // Children of Ursus and Gummy record
  // Zinogre S Catapult
  "act50side_Impatient Hunter": 'char_1049_catap2', // avg_1049_catap2_1
  // Ольга
  "act51side_Olga": 'char_4245_alga', // Full name in act51side hearing and CN profile
  // Тоска
  "act51side_Fyodor": 'char_4244_tocka', // Fyodor Vladimirovich in main_17 and CN profile, Witte addresses the emperor in main_8
  "main_17_Fyodor": 'char_4244_tocka', // Fyodor Vladimirovich in main_17 and CN profile, Witte addresses the emperor in main_8
  "main_8_Fyodor": 'char_4244_tocka', // Fyodor Vladimirovich in main_17 and CN profile, Witte addresses the emperor in main_8
};
