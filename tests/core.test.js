// Run with: node --test tests/*.test.js
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
globalThis.window = {};
require("../web/data.js");
const DATA = window.RELIC_DATA, Core = require("../web/core.js"), SOURCES = require("../web/sources.js");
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

test("every material has a source, and sources name real materials and steps", () => {
  const names = Object.values(DATA.materials);
  assert.deepEqual(Object.keys(SOURCES.materials).sort(), [...names].sort());
  for (const [name, ways] of Object.entries(SOURCES.materials)) for (const w of ways) {
    assert.ok(w.place, name);
    assert.equal(!!w.price, !!w.currency, name);
    assert.equal(!!w.gives, !!w.per, name);
    for (const other of Object.keys(w.also ?? {})) assert.ok(names.includes(other), other);
  }
  for (const [series, steps] of Object.entries(SOURCES.work)) for (const step of Object.keys(steps)) assert.ok(S[series].stages.some((x) => x.name === step), step);
});

test("estimates for the spreadsheet's missing materials", () => {
  const s = sheet(), rows = (series) => Core.materials(s, S[series]);
  const best = (series) => Object.fromEntries(rows(series).filter((r) => r.missing).map((r) => [DATA.materials[r.id], Core.estimate(SOURCES.materials[DATA.materials[r.id]][0], r.missing).amount]));
  assert.deepEqual(best("eureka"), { "Pyros Crystal": 35, "Hydatos Crystal": 410, "Eureka Fragment": 20 });
  assert.deepEqual(best("resistance"), { "Timeworn Artifact": 9, "Raw Emotion": 3 });
  assert.equal(Core.sideDrops(rows("resistance"), DATA.materials, SOURCES)["Raw Emotion"][0].amount, 18);
  assert.equal(Core.estimate({ price: 225, lot: 2, currency: "Poetics" }, 3).amount, 450);
  assert.equal(Core.estimate({ place: "Unknown odds" }, 3), null);
});

test("totals add up prices and step work for the open weapons only", () => {
  const s = Core.emptyState();
  const total = (series) => { const w = Core.stepWork(s, S[series], S[series].stages.map((_, i) => i), SOURCES); return Core.totalCosts(Core.materials(s, S[series]), w, DATA.materials, SOURCES); };
  assert.deepEqual(total("manderville"), { Poetics: 19 * 4 * 1500 });
  assert.deepEqual(total("phantom"), { Mathematics: 21 * 4 * 1500 });
  assert.deepEqual(total("zodiac"), { Poetics: 10 * (15 + 60 + 900 + 75 + 1125 + 800 + 600), "Company Seals": 800000, Gil: 4000000 });
  assert.deepEqual(Core.stepWork(sheet(), S.zodiac, [3], SOURCES), []);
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

test("completing a step in bulk never lowers a weapon", () => {
  const s = sheet();
  assert.equal(Core.currentStep(s, S.eureka), 9);
  assert.deepEqual(Core.stepMaterials(s, S.eureka, 9).map((r) => r.missing).sort(), [0, 775]);
  const t = Core.completeStep(s, S.eureka, 9, S.eureka.jobs);
  assert.equal(Core.currentStep(t, S.eureka), 10);
  assert.equal(t.progress.eureka.AST, 10);
  assert.equal(t.progress.eureka.WAR, 15);
  assert.equal(Core.currentStep(s, S.phantom), -1);
});

test("step achievements cover single, first and full set", () => {
  const earned = (s, series, i) => Core.stepAchievements(s, S[series], i).filter((a) => a.earned).length;
  assert.equal(earned(sheet(), "eureka", 9), 12);
  assert.equal(Core.stepAchievements(sheet(), S.eureka, 8).length, 0);
  let s = Core.completeStep(Core.emptyState(), S.zodiac, 0, S.zodiac.jobs.filter((j) => j !== "PLD"));
  assert.equal(earned(s, "zodiac", 0), 9);
  s = Core.completeStep(s, S.zodiac, 0, ["PLD"]);
  assert.equal(earned(s, "zodiac", 0), 11);
  s = Core.completeStep(s, S.zodiac, 3, ["PLD"]);
  assert.equal(earned(s, "zodiac", 3), 1);
});

test("a GARO weapon alone never counts as an earned achievement", () => {
  const s = Core.completeStep(Core.emptyState(), S.garo, 0, S.garo.jobs);
  assert.equal(Core.stepAchievements(s, S.garo, 0).length, 13);
  assert.equal(Core.stepAchievements(s, S.garo, 0).filter((a) => a.earned).length, 0);
});

test("progress saved before Kinna weapons existed still means Padjali", () => {
  const s = Core.parseBackup({ format: "relic-tracker", version: 1, progress: { potd: { PLD: 1 } } }, DATA);
  assert.equal(Core.done(s, S.potd, "PLD"), 1);
  assert.equal(S.potd.stages[0].weapons.PLD.name, "Padjali Blade");
});

test("every page shows known series, and every series is shown once", () => {
  assert.deepEqual(DATA.pages.flatMap((p) => p.series).sort(), DATA.series.map((s) => s.id).sort());
});

test("a backup survives a round trip, bad input is rejected or clamped", () => {
  const s = sheet();
  assert.deepEqual(Core.parseBackup(JSON.parse(JSON.stringify(Core.toBackup(s))), DATA), s);
  for (const bad of [null, [], {}, { format: "x" }, { format: "relic-tracker", version: 2, progress: {} }]) assert.throws(() => Core.parseBackup(bad, DATA));
  const odd = Core.parseBackup({ format: "relic-tracker", version: 1, progress: { anima: { PLD: 99, WAR: "x", NIN: -3, FOO: 1 }, foo: {} }, owned: { 1: 5, [id("Raw Emotion")]: -1 } }, DATA);
  assert.deepEqual([odd.progress.anima.PLD, odd.progress.anima.WAR, odd.progress.anima.NIN, odd.progress.anima.FOO, odd.owned], [8, 0, 0, undefined, {}]);
});

test("a share link survives a round trip without the character name", () => {
  const s = { ...sheet(), character: "A B@Moogle" }, link = Core.toShare(s, DATA);
  assert.match(link, /^[0-9a-z.-]+$/);
  assert.ok(link.length < 1000, `${link.length} characters`);
  assert.deepEqual(Core.parseShare(link, DATA), { ...s, character: null });
  assert.equal(Core.done(Core.parseShare(Core.toShare(Core.emptyState(), DATA), DATA), S.anima, "PLD"), 0);
  for (let n = 0; n < link.length; n++) assert.throws(() => Core.parseShare(link.slice(0, n), DATA));
  const odd = Core.parseShare("1.anima-z!.foo-1.m-1-5-zz.end", DATA);
  assert.deepEqual([odd.progress.anima.PLD, odd.progress.anima.WAR, odd.owned], [8, 0, {}]);
});

test("share links have room for every job and stage", () => {
  // Changing the order of existing jobs would break links people already shared.
  assert.equal(Core.SHARE_JOBS.slice(0, 22).join(" "), "PLD WAR NIN SMN DRG WHM SCH MNK BRD BLM MCH DRK AST RDM SAM GNB DNC SGE RPR PCT VPR BLU");
  for (const s of DATA.series) {
    assert.ok(s.stages.length < 36 && s.id !== "m" && /^[a-z]+$/.test(s.id), s.id);
    for (const j of s.jobs) assert.ok(Core.SHARE_JOBS.includes(j), j);
  }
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
  for (const n of [...Object.keys(DATA.materials), ...S.exquisite.jobs, ...S.potd.jobs, ...art]) assert.ok(fs.statSync(path.join(__dirname, "../web/icons", n + ".webp")).size > 100, n);
});

test("pairing codes", () => {
  const t = "0123456789abcdef".repeat(2);
  assert.deepEqual(Core.parsePairing(` 37984:${t.toUpperCase()}\n`), { port: 37984, token: t });
  for (const bad of ["", "37984", `80:${t}`, `99999:${t}`, `37984:${t}0`]) assert.equal(Core.parsePairing(bad), null);
});

test("the next step of each job adds up, wherever the jobs are", () => {
  const e = S.eureka, s = Core.emptyState(), at = { PLD: 9, WAR: 9, DRK: 10 };
  s.progress.eureka = Object.fromEntries(e.jobs.map((j) => [j, at[j] ?? e.stages.length]));
  const expected = {};
  for (const i of Object.values(at)) for (const [id, n] of Object.entries(e.stages[i].cost)) expected[id] = (expected[id] ?? 0) + n;
  assert.deepEqual(Object.fromEntries(Core.nextMaterials(s, e).map((r) => [r.id, r.required])), expected);
  s.progress.eureka = Object.fromEntries(e.jobs.map((j) => [j, e.stages.length]));
  assert.deepEqual(Core.nextMaterials(s, e), []);
  // Work is counted once per weapon, only for the step it is on.
  s.progress.zodiac = Object.fromEntries(S.zodiac.jobs.map((j, i) => [j, i ? S.zodiac.stages.length : 0]));
  const work = Core.stepWork(s, S.zodiac, S.zodiac.stages.map((_, i) => i), SOURCES, Core.nextCounts(s, S.zodiac));
  assert.deepEqual(work.map((w) => [w.step, w.weapons]), [["Relic", 1]]);
});
