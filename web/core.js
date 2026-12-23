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

  const api = { emptyState, done, toggle, stageCount, seriesProgress, materials, canAfford, wholeNumber, parseBackup, toBackup, applySync, parsePairing, SYNC_FORMAT };
  if (typeof module !== "undefined") module.exports = api;
  else root.RelicCore = api;
})(globalThis);
