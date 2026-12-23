// Pure tracker logic: no DOM and no storage, so tests can run it in Node.
(function (root) {
  "use strict";
  const FORMAT = "relic-tracker";
  const SYNC_FORMAT = "relic-tracker-sync";

  // progress[series][job] is how many stages are done. Stages are always done in order.
  const emptyState = () => ({ version: 1, progress: {}, owned: {}, character: null });
  const clone = (s) => JSON.parse(JSON.stringify(s));
  const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  const done = (state, series, job) => state.progress[series.id]?.[job] ?? 0;

  function withDone(state, series, job, count) {
    const next = clone(state);
    (next.progress[series.id] ??= {})[job] = count;
    return next;
  }

  // Clicking an open stage completes everything up to it; clicking a done one reopens it and all later ones.
  function toggle(state, series, job, stage) {
    return withDone(state, series, job, done(state, series, job) > stage ? stage : stage + 1);
  }

  const stageCount = (state, series, stage) => series.jobs.filter((j) => done(state, series, j) > stage).length;

  function seriesProgress(state, series) {
    const total = series.jobs.length * series.stages.length;
    const complete = series.jobs.reduce((n, j) => n + done(state, series, j), 0);
    return { complete, total, ratio: complete / total };
  }

  // One row per material. `required` covers unfinished stages; `missing` is that minus what is owned.
  function materials(state, series) {
    const rows = new Map();
    series.stages.forEach((stage, i) => {
      const open = series.jobs.length - stageCount(state, series, i);
      for (const [id, cost] of Object.entries(stage.cost)) {
        if (!rows.has(id)) rows.set(id, { id, required: 0, stages: [] });
        const row = rows.get(id);
        row.required += open * cost;
        row.stages.push({ name: stage.name, cost, required: open * cost });
      }
    });
    return [...rows.values()].map((r) => {
      const owned = state.owned[r.id] ?? 0;
      return { ...r, owned, missing: Math.max(0, r.required - owned) };
    });
  }

  // Whether the owned materials cover one weapon's next stage. Free stages do not count.
  function canAfford(state, stage) {
    const cost = Object.entries(stage.cost);
    return cost.length > 0 && cost.every(([id, n]) => (state.owned[id] ?? 0) >= n);
  }

  // The step the whole series is on: the first one that some weapon still lacks. -1 when all are done.
  const currentStep = (state, series) => series.stages.findIndex((_, i) => stageCount(state, series, i) < series.jobs.length);

  // Completes one step for several jobs at once, including any earlier steps they lack.
  function completeStep(state, series, stage, jobs) {
    return jobs.reduce((s, j) => (done(s, series, j) > stage ? s : withDone(s, series, j, stage + 1)), state);
  }

  // Materials for every weapon that still lacks one step.
  function stepMaterials(state, series, stage) {
    const open = series.jobs.length - stageCount(state, series, stage);
    return Object.entries(series.stages[stage].cost).map(([id, cost]) => {
      const required = open * cost, owned = state.owned[id] ?? 0;
      return { id, required, owned, missing: Math.max(0, required - owned) };
    });
  }

  // How many weapons have each step as their own next one.
  const nextCounts = (state, series) => series.stages.map((_, i) => series.jobs.filter((j) => done(state, series, j) === i).length);

  // Materials for one more step on every unfinished weapon, wherever each of them is.
  function nextMaterials(state, series) {
    const required = {};
    nextCounts(state, series).forEach((weapons, i) => {
      if (weapons) for (const [id, cost] of Object.entries(series.stages[i].cost)) required[id] = (required[id] ?? 0) + weapons * cost;
    });
    return Object.entries(required).map(([id, n]) => {
      const owned = state.owned[id] ?? 0;
      return { id, required: n, owned, missing: Math.max(0, n - owned) };
    });
  }

  // What it takes to get `missing` of a material one way: a price, a number of runs, or null when the odds are unknown.
  function estimate(way, missing) {
    if (way.price) return { kind: "price", amount: Math.ceil(missing / (way.lot ?? 1)) * way.price, unit: way.currency };
    if (way.gives) return { kind: "runs", amount: Math.ceil(missing / way.gives), unit: way.per, approx: !!way.approx };
    return null;
  }

  // Materials you get on the side while farming the other rows the recommended way, by material name.
  function sideDrops(rows, names, sources) {
    const extra = {};
    for (const r of rows.filter((x) => x.missing)) {
      const way = sources.materials[names[r.id]]?.[0];
      if (!way?.also) continue;
      const runs = estimate(way, r.missing).amount;
      for (const [name, each] of Object.entries(way.also)) (extra[name] ??= []).push({ from: names[r.id], place: way.place, amount: runs * each });
    }
    return extra;
  }

  // Work besides materials for the weapons that still lack each given step, or for the given number of weapons per step.
  function stepWork(state, series, stages, sources, weapons) {
    return stages.flatMap((i) => {
      const open = weapons ? weapons[i] : series.jobs.length - stageCount(state, series, i), name = series.stages[i].name;
      if (!open) return [];
      return (sources.work[series.id]?.[name] ?? []).map((w) => {
        const [min, max] = [w.count].flat();
        return { ...w, step: name, weapons: open, min: min * open, max: (max ?? min) * open,
          costs: Object.fromEntries(Object.entries(w.costs ?? {}).map(([k, n]) => [k, n * open])) };
      });
    });
  }

  // Everything that has to be bought, per currency, following the recommended ways.
  function totalCosts(rows, work, names, sources) {
    const total = {};
    const add = (unit, amount) => { total[unit] = (total[unit] ?? 0) + amount; };
    for (const r of rows.filter((x) => x.missing)) {
      const e = estimate(sources.materials[names[r.id]]?.[0] ?? {}, r.missing);
      if (e?.kind === "price") add(e.unit, e.amount);
    }
    for (const w of work) for (const [unit, amount] of Object.entries(w.costs)) add(unit, amount);
    return total;
  }

  // Achievements of one step: per weapon, for the first weapon, and for a full set.
  function stepAchievements(state, series, stage) {
    const s = series.stages[stage], has = (j) => done(state, series, j) > stage;
    const list = Object.entries(s.achievements).map(([job, id]) => ({ id, kind: "weapon", job, earned: has(job) && !s.needsArmour }));
    if (s.first) list.push({ id: s.first, kind: "first", earned: series.jobs.some(has) });
    if (s.fullSet) list.push({ id: s.fullSet.id, kind: "fullSet", earned: s.fullSet.jobs.every(has) });
    return list;
  }

  const wholeNumber = (x) => (Number.isFinite(Number(x)) ? Math.min(999999, Math.max(0, Math.floor(Number(x)))) : 0);

  // Turns untrusted JSON into a valid state, dropping anything unknown.
  function parseBackup(raw, data) {
    if (!isObject(raw) || raw.format !== FORMAT || !isObject(raw.progress)) throw new Error("This is not a Relic Tracker backup.");
    if (raw.version !== 1) throw new Error("This backup was made by a newer version of the tracker.");
    const state = emptyState();
    for (const s of data.series) {
      const from = isObject(raw.progress[s.id]) ? raw.progress[s.id] : {};
      state.progress[s.id] = {};
      for (const j of s.jobs) state.progress[s.id][j] = Math.min(s.stages.length, wholeNumber(from[j]));
    }
    for (const id of Object.keys(data.materials)) {
      const n = wholeNumber(isObject(raw.owned) ? raw.owned[id] : 0);
      if (n) state.owned[id] = n;
    }
    if (typeof raw.character === "string") state.character = raw.character.slice(0, 100);
    return state;
  }

  const toBackup = (state) => ({ format: FORMAT, exportedAt: new Date().toISOString(), ...state });

  // A share link carries the progress itself, so it needs no server: "1.anima-88804.m-abc-5.end".
  // Each series has one base 36 digit per job in the order below. Old links depend on this order,
  // so only ever add new jobs at the end.
  const SHARE_JOBS = "PLD WAR NIN SMN DRG WHM SCH MNK BRD BLM MCH DRK AST RDM SAM GNB DNC SGE RPR PCT VPR BLU".split(" ");

  function toShare(state, data) {
    const parts = ["1"];
    for (const s of data.series) {
      const digits = SHARE_JOBS.map((j) => (s.jobs.includes(j) ? done(state, s, j) : 0).toString(36)).join("").replace(/0+$/, "");
      if (digits) parts.push(`${s.id}-${digits}`);
    }
    const owned = Object.keys(data.materials).filter((id) => state.owned[id]);
    if (owned.length) parts.push(["m", ...owned.flatMap((id) => [Number(id).toString(36), state.owned[id].toString(36)])].join("-"));
    // The end marker shows that a chat program did not cut the link short.
    return [...parts, "end"].join(".");
  }

  function parseShare(text, data) {
    const parts = text.split(".");
    if (parts[0] !== "1" || parts.length < 2 || parts.at(-1) !== "end") throw new Error("This share link is incomplete or damaged.");
    const raw = { format: FORMAT, version: 1, progress: {}, owned: {} };
    for (const part of parts.slice(1, -1)) {
      const [key, ...values] = part.split("-");
      if (key === "m") for (let i = 0; i + 1 < values.length; i += 2) raw.owned[parseInt(values[i], 36)] = parseInt(values[i + 1], 36);
      else raw.progress[key] = Object.fromEntries([...(values[0] ?? "")].map((digit, i) => [SHARE_JOBS[i], parseInt(digit, 36)]));
    }
    return parseBackup(raw, data);
  }

  // Merges a snapshot from the plugin. Weapon progress only ever goes up, because a relic that is
  // missing now may have been discarded. Material counts are replaced with the in-game numbers.
  function applySync(state, sync, data) {
    if (!isObject(sync) || sync.format !== SYNC_FORMAT || !Array.isArray(sync.weapons) || !Array.isArray(sync.achievements) || !isObject(sync.materials))
      throw new Error("This is not data from the Relic Tracker plugin.");
    if (sync.version !== 1) throw new Error("The plugin and this page are different versions.");
    if (typeof sync.character !== "string" || !sync.character) throw new Error("No character is logged in.");
    if (state.character && state.character !== sync.character) return { state, gained: 0, otherCharacter: sync.character };

    const weapons = new Set(sync.weapons), achievements = new Set(sync.achievements);
    const next = clone(state);
    next.character = sync.character;
    let gained = 0;
    for (const s of data.series) {
      for (const j of s.jobs) {
        const before = done(state, s, j);
        let best = before;
        s.stages.forEach((stage, i) => {
          if (weapons.has(stage.weapons[j].id) || achievements.has(stage.achievements[j])) best = Math.max(best, i + 1);
        });
        if (best > before) {
          (next.progress[s.id] ??= {})[j] = best;
          gained += best - before;
        }
      }
    }
    for (const id of Object.keys(data.materials)) next.owned[id] = wholeNumber(sync.materials[id]);
    return { state: next, gained, otherCharacter: null };
  }

  function parsePairing(text) {
    const m = /^\s*(\d{4,5}):([0-9a-f]{32})\s*$/i.exec(text);
    if (!m || Number(m[1]) < 1024 || Number(m[1]) > 65535) return null;
    return { port: Number(m[1]), token: m[2].toLowerCase() };
  }

  const api = { emptyState, done, toggle, stageCount, seriesProgress, materials, currentStep, completeStep, stepMaterials, nextCounts, nextMaterials, stepAchievements, canAfford, estimate, sideDrops, stepWork, totalCosts, wholeNumber, parseBackup, toBackup, toShare, parseShare, SHARE_JOBS, applySync, parsePairing, SYNC_FORMAT };
  if (typeof module !== "undefined") module.exports = api;
  else root.RelicCore = api;
})(globalThis);
