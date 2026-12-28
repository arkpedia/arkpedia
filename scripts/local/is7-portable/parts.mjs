// EN rogue_6 SCRAP names from the project's ArknightsAssets/ArknightsGamedata
// en/gamedata/excel/roguelike_topic_table.json. Movement entries use guide-7.
export const parts = [
  ["rogue_6_scrap_G_01", "Seed", "Can grow in Obscure Trader node for reward"],
  ["rogue_6_scrap_G_02", "Bloodcap", "After every battle, +2 Value"],
  ["rogue_6_scrap_G_03", "Foggy Tumbleweed", "On every node reveal, +1 Value"],
  ["rogue_6_scrap_G_04", "Reverberating Corn", "After every Operator recruitment, +3 Value"],
  ["rogue_6_scrap_G_05", "Waveflower", "Value randomly changes each time you move"],
  ["rogue_6_scrap_G_06", "Crystalfrost Tree", "+4 Value after every Perfect battle, but will shatter if battle was flawed"],
  ["rogue_6_scrap_G_07", "Multiplying Moss", "When obtained, immediately obtain 3 'Withered Mossballs', +1 Value whenever you gain a Part"],
  ["rogue_6_scrap_G_08", "Withered Mossball", "A Native item with low value"],
  ["rogue_6_scrap_G_09", "Entangled Wood", "+4 Value whenever you gain a Part"],
  ["rogue_6_scrap_G_10", "Homesick Fruit", "-2 Value each time you move"],
  ["rogue_6_scrap_G_11", "Radiant Truffle", "A Native item with high value"],
  ["rogue_6_scrap_G_12", "Cage Control Device", "Has a special use in Encounter"],
  ["rogue_6_scrap_P_01", "Clear Model Bird", "When you move to a combat node with an Artifact, your units gain +50 ASPD for the battle, and gain 1 random Collectible after the battle (1x use)"],
  ["rogue_6_scrap_P_02", "Clear Model Dog", "When you move to a non-combat node with an Artifact, gain 1 random Collectible after (1x use)"],
  ["rogue_6_scrap_P_03", "Clear Model Fish", "When you move to any node with an Artifact, gain 3 Shield (1x use)"],
  ["rogue_6_scrap_P_04", "Painted Liberi", "When you move to a combat node with an Artifact, your units gain +35 ASPD for the battle"],
  ["rogue_6_scrap_P_05", "Painted Perro", "When you move to a Wish Fulfilled node with an Artifact, gain 1 random Collectible"],
  ["rogue_6_scrap_P_06", "Painted Ægir", "When you move to a Lost and Found node with an Artifact, gain 2 random Collectibles"],
].map(([id, name, description]) => ({
  id, name, description, icon: '/content-art/integrated-strategies/itempic/' + id.toLowerCase() + '.webp',
}));
