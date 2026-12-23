// Where each material comes from, keyed by material name. Edited by hand, unlike data.js.
// Amounts and prices were checked against https://ffxiv.consolegameswiki.com in December 2026.
//
// The first way listed is the one the page recommends and bases its estimate on.
//   place   where to go
//   gives   how many you get per `per`. Left out when the drop chance is not known
//   approx  `gives` is an average, so the estimate can turn out higher or lower
//   price   what one purchase costs in `currency`; `lot` is how many it gives (1 unless stated)
//   also    other materials the same run gives, so one farm can cover two needs
//   note    anything worth knowing first
(function (root) {
  "use strict";
  const poetics = (price, extra = {}) => ({ place: "Auriana, Mor Dhona (22.7, 6.6) or Hismena, Idyllshire (5.7, 5.2)", price, currency: "Poetics", ...extra });
  const seals = (price) => ({ place: "Your Grand Company quartermaster", price, currency: "Company Seals", note: "Needs the rank of Second Lieutenant." });
  const jubrunnah = [{ place: "Jubrunnah, Radz-at-Han (12.2, 10.9)", price: 500, currency: "Poetics" }];
  const ermina = [{ place: "Ermina, Phantom Village (6.9, 7.3)", price: 500, currency: "Mathematics" }];
  const fates = (zone, gives, note) => ({ place: `FATEs in ${zone}`, gives, per: "FATE", approx: gives < 1, note });
  const atma = (zone) => [fates(zone, 0.2, "About a 20% chance each. Keep a Zenith weapon equipped.")];
  const luminous = (zone) => [fates(zone, 0.33, "About a 33% chance each.")];
  const memory = (zones, bozja) => [fates(zones, 1, "Guaranteed with a gold rating."),
    { place: `Skirmishes and Critical Engagements in ${bozja}, Bozjan Southern Front`, note: "Random drop." }];
  const nm = (zone, average, best) => ({ place: `Notorious Monsters in Eureka ${zone}`, gives: average, per: "monster", approx: true, note: `Stronger monsters give more, from ${best}.` });
  const birdwatcher = (price, currency) => ({ place: "Expedition Birdwatcher, at the Eureka base camps", price, currency });
  const ultimate = (duty) => [{ place: `${duty} (Ultimate)`, gives: 1, per: "clear" }];
  const grip = (place, trader) => [{ place: `${place}, then ${trader}`, gives: 1, per: "grip trade", note: "Each trade uses up 10 aetherpool arm and 10 aetherpool armour levels, which come from silver coffers." }];

  const materials = {
    "Radz-at-Han Quenching Oil": [poetics(15)],
    "Thavnairian Mist": [poetics(20)],
    "Atma of the Maiden": atma("Central Shroud"),
    "Atma of the Scorpion": atma("Southern Thanalan"),
    "Atma of the Water-bearer": atma("Upper La Noscea"),
    "Atma of the Goat": atma("East Shroud"),
    "Atma of the Bull": atma("Eastern Thanalan"),
    "Atma of the Ram": atma("Middle La Noscea"),
    "Atma of the Twins": atma("Western Thanalan"),
    "Atma of the Lion": atma("Outer La Noscea"),
    "Atma of the Fish": atma("Lower La Noscea"),
    "Atma of the Archer": atma("North Shroud"),
    "Atma of the Scales": atma("Central Thanalan"),
    "Atma of the Crab": atma("Western La Noscea"),
    "Alexandrite": [{ place: "Mysterious Maps from Auriana, Mor Dhona (22.7, 6.6)", price: 75, lot: 5, currency: "Poetics", note: "Each map leads to 5 Alexandrite. The daily quest Morbid Motivation gives one map for free." },
      { place: "Hunt Billmaster in the three starting cities", price: 50, currency: "Allied Seals" }],

    "Luminous Ice Crystal": luminous("Coerthas Western Highlands"),
    "Luminous Wind Crystal": luminous("The Sea of Clouds"),
    "Luminous Fire Crystal": luminous("Azys Lla"),
    "Luminous Earth Crystal": luminous("The Dravanian Forelands"),
    "Luminous Lightning Crystal": luminous("The Churning Mists"),
    "Luminous Water Crystal": luminous("The Dravanian Hinterlands"),
    "Unidentifiable Bone": [poetics(150)],
    "Unidentifiable Shell": [poetics(150)],
    "Unidentifiable Ore": [poetics(150)],
    "Unidentifiable Seeds": [poetics(150)],
    "Adamantite Francesca": [seals(5000), { place: "Crafted by a Blacksmith, or the market board" }],
    "Titanium Alloy Mirror": [seals(5000), { place: "Crafted by an Alchemist, or the market board" }],
    "Dispelling Arrow": [seals(5000), { place: "Crafted by a Carpenter, or the market board" }],
    "Kingcake": [seals(5000), { place: "Crafted by a Culinarian, or the market board" }],
    "Aether Oil": [poetics(350)],
    "Umbrite": [poetics(75, { note: "A weapon can take slightly fewer than 60." })],
    "Crystal Sand": [{ place: "Ulan, Idyllshire (6.4, 4.7)", price: 225, lot: 2, currency: "Poetics", note: "Trade 5 Superior Enchanted Ink and 5 Thavnairian Mist, both sold for Poetics, for 2 sand." },
      { place: "Ulan, Idyllshire (6.4, 4.7)", price: 5, lot: 2, currency: "Blue Scrip Tokens", note: "Crafters' or Gatherers'." }],
    "Singing Cluster": [poetics(40), { place: "Weekly quest Seeking Inspiration", gives: 18, per: "week", note: "Three Leveling roulettes." }],
    "Pneumite": [poetics(100, { note: "Only sold once your weapon is on this step." }), seals(4000)],
    "Archaic Enchanted Ink": [poetics(500, { note: "Only sold once your weapon is on this step." })],

    "Protean Crystal": [{ place: "Notorious Monsters in Eureka Anemos", gives: 98, per: "monster", approx: true, note: "They give Anemos Crystals, 28 on average. Gerolt trades each for 2 to 5 Protean Crystals." }],
    "Pazuzu's Feather": [{ place: "Pazuzu, Eureka Anemos (7.3, 21.7)", gives: 3, per: "kill", note: "Needs a gold rating and elemental level 19." }, birdwatcher(300, "Protean Crystals")],
    "Frosted Protean Crystal": [{ place: "Crystal Forge, Eureka Pagos (6.0, 21.5)", gives: 1, per: "kettle charge", note: "Fill the kettle by killing Notorious Monsters and enemies near your level. It holds 9 charges." }],
    "Pagos Crystal": [nm("Pagos", 22.5, "8 up to 40 for Louhi and Copycat Cassie")],
    "Louhi's Ice": [{ place: "Louhi, Eureka Pagos (35.7, 18.7)", gives: 2, per: "kill", also: { "Pagos Crystal": 40 }, note: "Needs a gold rating." }, birdwatcher(50, "Pagos Crystals")],
    "Pyros Crystal": [nm("Pyros", 22.5, "8 up to 40 for Skoll and Penthesilea")],
    "Penthesilea's Flame": [{ place: "Penthesilea, Eureka Pyros (35.5, 6.1)", gives: 3, per: "kill", also: { "Pyros Crystal": 40 }, note: "Needs a gold rating." }, birdwatcher(50, "Pyros Crystals")],
    "Hydatos Crystal": [nm("Hydatos", 7.4, "5 up to 10 for Ovni and Provenance Watcher"),
      { place: "Baldesion Arsenal support FATE (Tristitia), Eureka Hydatos (18.7, 28.4)", gives: 30, per: "FATE", note: "Only appears while a group is inside the Baldesion Arsenal. By far the most crystals at once." }],
    "Crystalline Scale": [{ place: "Provenance Watcher, Eureka Hydatos (32.8, 19.5)", gives: 3, per: "kill", also: { "Hydatos Crystal": 10 }, note: "Needs a gold rating." }],
    "Eureka Fragment": [{ place: "The Baldesion Arsenal, entered from Eureka Hydatos", gives: 28, per: "full clear", note: "Joining later through the support portals gives about 16." }],

    "Thavnairian Scalepowder": [poetics(250, { note: "Your very first Resistance weapon is free." })],
    "Tortured Memory of the Dying": memory("Coerthas Western Highlands or The Sea of Clouds", "the Southern Entrenchment"),
    "Sorrowful Memory of the Dying": memory("The Dravanian Forelands or The Churning Mists", "Old Bozja"),
    "Harrowing Memory of the Dying": memory("The Dravanian Hinterlands or Azys Lla", "the Alermuc Climb"),
    "Bitter Memory of the Dying": [{ place: "Any level 60 dungeon", gives: 1, per: "run", note: "Must be synced with four players. The Antitower is popular." }, { place: "Leveling roulette", gives: 1, per: "day" }],
    "Loathsome Memory of the Dying": [{ place: "Castrum Lacus Litore, Bozjan Southern Front", gives: 5, per: "run" }, { place: "Any Crystal Tower alliance raid", gives: 1, per: "run" }],
    "Timeworn Artifact": [{ place: "Delubrum Reginae", gives: 3, per: "run", also: { "Raw Emotion": 2 }, note: "Party Finder is much faster than queueing alone." },
      { place: "Palace of the Dead", note: "Random drop, more likely on deeper floors." }],
    "Raw Emotion": [{ place: "The Dalriada, Zadnor", gives: 3, per: "run" }, { place: "Delubrum Reginae", gives: 2, per: "run" },
      { place: "Any level 70 dungeon", gives: 1, per: "run", note: "Must be synced with four players. Hell's Lid is popular." },
      { place: "Heaven-on-High", note: "Random drop, more likely on higher floors." }],

    "Manderium Meteorite": jubrunnah, "Complementary Chondrite": jubrunnah, "Amplifying Achondrite": jubrunnah, "Cosmic Crystallite": jubrunnah,
    "Arcanite": ermina, "Waxing Arcanite": ermina, "Waning Arcanite": ermina, "Ecliptic Arcanite": ermina,

    "Aetherpool Grip": grip("Palace of the Dead, floor 50 cleared", "E-Una-Kotor in Quarrymill"),
    "Empyrean Aetherpool Grip": grip("Heaven-on-High, floor 30 cleared", "the Confederate Custodian in the Ruby Sea (21.2, 9.3)"),
    "Orthos Aetherpool Grip": grip("Eureka Orthos, floor 30 cleared", "the Synthesis Node in Mor Dhona (34.9, 19.0)"),
    "Illumed Aetherpool Grip": grip("Pilgrim's Traverse, stone 30 cleared", "Ose Wyd in Il Mheg"),

    "Dreadwyrm Totem": ultimate("The Unending Coil of Bahamut"),
    "Ultima Totem": ultimate("The Weapon's Refrain"),
    "Colossus Totem": ultimate("The Epic of Alexander"),
    "Dragonsong Totem": ultimate("Dragonsong's Reprise"),
    "Omega Totem": ultimate("The Omega Protocol"),
    "Oracle Totem": ultimate("Futures Rewritten"),
    "Mad Harlequin's Totem": ultimate("Dancing Mad"),
    "Figmental Weapon Coffer": [{ place: "Cenote Ja Ja Gural and Vault Oneiron treasure dungeons", note: "Random drop with no known rate, so there is no estimate. Check the market board too." }],
    "Elevated Ester": [{ place: "Another Aloalo Island (Savage)", gives: 1, per: "clear", note: "Trade the manuscript to Trisassant, Old Sharlayan (12, 13.3)." },
      { place: "Trisassant, Old Sharlayan (12, 13.3)", price: 20, currency: "Corvosi Manuscripts" }, { place: "Trisassant, Old Sharlayan (12, 13.3)", price: 40, currency: "Corvosi Brass" }],
  };

  // Work that every weapon needs on a step besides handing in materials, by series and step name.
  // `count` is per weapon, as [fewest, most] when it varies. `costs` are per weapon too.
  // Quests that are done once for all weapons are left out.
  const work = {
    zodiac: {
      "Relic": [{ what: "A Relic Reborn", count: 1, per: "quest", note: "Also needs a crafted weapon with two materia, from the market board or a crafter." }],
      "Animus": [{ what: "Trials of the Braves from G'jusana, Mor Dhona", count: 9, per: "book", costs: { Poetics: 900 }, note: "Keep the Atma weapon equipped." }],
      "Novus": [{ what: "Sphere Scroll from Hubairtin, Central Thanalan", count: 1, per: "scroll", costs: { Poetics: 75 }, note: "Takes 75 materia. Prepare about 20 of each grade from I to IV, as some will fail." }],
      "Nexus": [{ what: "The Bowl of Embers (Extreme), unsynced", count: [42, 63], per: "run", note: "Keep the Novus weapon equipped." }],
      "Zodiac Braves": [{ what: "Zodiac quests in Mor Dhona and Central Thanalan", count: 4, per: "quest", costs: { Poetics: 800, "Company Seals": 80000, Gil: 400000 }, note: "Each also needs dungeon runs and two crafted items." }],
      "Zeta": [{ what: "The Bowl of Embers (Extreme), unsynced", count: [24, 36], per: "run", costs: { Poetics: 600 }, note: "Fills twelve mahatmas from Remon, Western La Noscea. Keep the weapon equipped." }],
    },
    anima: {
      "Awoken": [{ what: "Dungeons in a fixed order, from Snowcloak to The Vault", count: 10, per: "run", note: "Unsynced is fine. Keep the Animated weapon equipped." }],
      "Complete": [{ what: "Three dungeons on the weapon's own job", count: 3, per: "run", note: "The Lost City of Amdapor (Hard), The Great Gubal Library (Hard) and Sohm Al (Hard)." },
        { what: "Alexander - The Eyes of the Creator (Savage), unsynced", count: 21, per: "run", note: "Keep the weapon equipped." }],
      "Lux": [{ what: "Trials, from The Bowl of Embers (Hard) to Containment Bay Z1T9", count: 12, per: "run" }],
    },
  };

  const api = { materials, work };
  if (typeof module !== "undefined") module.exports = api;
  else root.RELIC_SOURCES = api;
})(globalThis);
