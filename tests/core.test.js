// Run with: node --test tests/*.test.js
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
globalThis.window = {};
require("../web/data.js");
const DATA = window.RELIC_DATA, Core = require("../web/core.js");
const S = Object.fromEntries(DATA.series.map((s) => [s.id, s]));
const id = (name) => Object.keys(DATA.materials).find((k) => DATA.materials[k] === name);
const sync = (x) => ({ format: Core.SYNC_FORMAT, version: 1, character: "A B@Moogle", weapons: [], achievements: [], materials: {}, ...x });

// Same unfinished jobs and stock as the original spreadsheet had in December 2026.
function sheet() {
  const s = Core.emptyState();
  for (const x of DATA.series) s.progress[x.id] = Object.fromEntries(x.jobs.map((j) => [j, x.stages.length]));
  for (const j of ["PLD", "MCH", "DRK", "DRG", "MNK", "BLM"]) s.progress.eureka[j] = 10;
  for (const j of ["AST", "BRD", "SAM"]) s.progress.eureka[j] = 9;
  Object.assign(s.progress.resistance, { SCH: 5, AST: 4, RDM: 4 });
  s.owned = { [id("Pyros Crystal")]: 125, [id("Penthesilea's Flame")]: 36, [id("Hydatos Crystal")]: 122, [id("Crystalline Scale")]: 48, [id("Eureka Fragment")]: 360, [id("Timeworn Artifact")]: 4, [id("Raw Emotion")]: 38 };
  return s;
}

test("needed materials match the spreadsheet", () => {
  const s = sheet();
  const need = (series) => Object.fromEntries(Core.materials(s, S[series]).filter((r) => r.missing).map((r) => [DATA.materials[r.id], r.missing]));
  assert.deepEqual(need("eureka"), { "Pyros Crystal": 775, "Hydatos Crystal": 328 + 900 + 900 + 900, "Eureka Fragment": 540 });
  assert.deepEqual(need("resistance"), { "Timeworn Artifact": 26, "Raw Emotion": 7 });
  for (const x of ["potd", "anima", "manderville", "phantom"]) assert.deepEqual(need(x), {});
});

test("toggling fills earlier stages and clears later ones", () => {
  let s = Core.toggle(Core.emptyState(), S.anima, "PLD", 4);
  assert.equal(Core.done(s, S.anima, "PLD"), 5);
  s = Core.toggle(s, S.anima, "PLD", 1);
  assert.equal(Core.done(s, S.anima, "PLD"), 1);
});

test("a stage is affordable only when every material is covered", () => {
  const s = sheet(), pyros = S.eureka.stages[9];
  assert.equal(Core.canAfford(s, S.eureka.stages[10]), true); // 122 of 50 Hydatos Crystals
  assert.equal(Core.canAfford(s, pyros), false); // enough flames, not enough crystals
  assert.equal(Core.canAfford(s, S.phantom.stages[4]), false); // costs nothing
});

test("a backup survives a round trip, bad input is rejected or clamped", () => {
  const s = sheet();
  assert.deepEqual(Core.parseBackup(JSON.parse(JSON.stringify(Core.toBackup(s))), DATA), s);
  for (const bad of [null, [], {}, { format: "x" }, { format: "relic-tracker", version: 2, progress: {} }]) assert.throws(() => Core.parseBackup(bad, DATA));
  const odd = Core.parseBackup({ format: "relic-tracker", version: 1, progress: { anima: { PLD: 99, WAR: "x", NIN: -3, FOO: 1 }, foo: {} }, owned: { 1: 5, [id("Raw Emotion")]: -1 } }, DATA);
  assert.deepEqual([odd.progress.anima.PLD, odd.progress.anima.WAR, odd.progress.anima.NIN, odd.progress.anima.FOO, odd.owned], [8, 0, 0, undefined, {}]);
});

test("sync marks earlier stages, never lowers progress, replaces material counts", () => {
  const s = sheet();
  const r = Core.applySync(s, sync({ weapons: [S.eureka.stages[12].weapons.PLD.id, S.eureka.stages[0].weapons.WAR.id], materials: { [id("Raw Emotion")]: 7 } }), DATA);
  assert.equal(r.gained, 3);
  assert.equal(r.state.progress.eureka.PLD, 13);
  assert.equal(r.state.progress.eureka.WAR, 15);
  assert.equal(r.state.owned[id("Raw Emotion")], 7);
  assert.equal(r.state.owned[id("Pyros Crystal")], 0);
  assert.equal(s.character, null, "input state is untouched");
});

test("achievements count for the last stage they cover", () => {
  const at = (series, a, job) => Core.done(Core.applySync(Core.emptyState(), sync({ achievements: [a] }), DATA).state, S[series], job);
  assert.equal(at("anima", 1406, "PLD"), 3); // Almace
  assert.equal(at("eureka", 2030, "PLD"), 4); // Galatyn Anemos
  assert.equal(at("resistance", 2768, "PLD"), 5); // Augmented Law's Order
  assert.equal(at("phantom", 3949, "PLD"), 5); // Occultum
  assert.equal(at("potd", 1581, "PLD"), 1);
});

test("another character's data is not merged", () => {
  const s = { ...sheet(), character: "Main@Moogle" };
  const r = Core.applySync(s, sync({ weapons: [S.eureka.stages[12].weapons.PLD.id] }), DATA);
  assert.equal(r.otherCharacter, "A B@Moogle");
  assert.equal(r.state, s);
});

test("weapon ids are unique and every icon exists", () => {
  const ids = DATA.series.flatMap((s) => s.stages.flatMap((x) => s.jobs.map((j) => x.weapons[j].id)));
  assert.equal(new Set(ids).size, ids.length);
  const art = DATA.series.flatMap((s) => s.stages.flatMap((x) => s.jobs.map((j) => `weapons/${x.weapons[j].icon}`)));
  for (const n of [...Object.keys(DATA.materials), ...S.potd.jobs, ...art]) assert.ok(fs.statSync(path.join(__dirname, "../web/icons", n + ".webp")).size > 100, n);
});

test("pairing codes", () => {
  const t = "0123456789abcdef".repeat(2);
  assert.deepEqual(Core.parsePairing(` 37984:${t.toUpperCase()}\n`), { port: 37984, token: t });
  for (const bad of ["", "37984", `80:${t}`, `99999:${t}`, `37984:${t}0`]) assert.equal(Core.parsePairing(bad), null);
});
