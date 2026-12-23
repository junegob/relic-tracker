(function () {
  "use strict";
  const DATA = window.RELIC_DATA, Core = window.RelicCore;
  const STATE_KEY = "relic-tracker.state", PLUGIN_KEY = "relic-tracker.plugin", TAB_KEY = "relic-tracker.tab";
  const POLL_MS = 5000;
  const $ = (id) => document.getElementById(id);

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k in node) node[k] = v;
      else node.setAttribute(k, v);
    }
    node.append(...children.filter((c) => c !== false && c !== null && c !== undefined));
    return node;
  }
  const icon = (name, size, alt = "") => el("img", { src: `icons/${name}.webp`, width: size, height: size, alt });
  const number = (n) => n.toLocaleString("en-US");

  // ---- storage ----
  let storageProblem = null;
  function loadState() {
    let text = null;
    try { text = localStorage.getItem(STATE_KEY); } catch { storageProblem = "This browser is blocking local storage, so changes will be lost when you close the page."; }
    if (!text) return Core.emptyState();
    try { return Core.parseBackup(JSON.parse(text), DATA); } catch {
      // Keep the unreadable copy instead of silently overwriting it.
      try { localStorage.setItem(STATE_KEY + ".damaged", text); } catch { /* nothing more to try */ }
      storageProblem = "Your saved progress could not be read. A copy was kept in this browser; import a backup to carry on.";
      return Core.emptyState();
    }
  }
  let state = loadState();
  let tab = null;
  try { tab = localStorage.getItem(TAB_KEY); } catch { /* storage is optional here */ }
  if (!DATA.series.some((s) => s.id === tab)) tab = (DATA.series.find((s) => Core.seriesProgress(state, s).ratio < 1) ?? DATA.series[0]).id;

  function setState(next) {
    state = next;
    try { localStorage.setItem(STATE_KEY, JSON.stringify(Core.toBackup(state))); } catch { showNotice("Could not save to this browser. Export a backup before closing the page."); }
    render();
  }
  // Another tab changed the data.
  addEventListener("storage", (e) => { if (e.key === STATE_KEY) { state = loadState(); render(); } });

  // ---- messages ----
  function showNotice(text, actionLabel, action) {
    $("notice").hidden = !text;
    $("notice-text").textContent = text ?? "";
    $("notice-action").hidden = !action;
    $("notice-action").textContent = actionLabel ?? "";
    $("notice-action").onclick = action ?? null;
  }
  let toastTimer;
  function toast(text, undoState) {
    $("toast-text").textContent = text;
    $("toast-undo").hidden = !undoState;
    $("toast-undo").onclick = () => { $("toast").hidden = true; setState(undoState); };
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $("toast").hidden = true; }, 8000);
  }

  // ---- rendering ----
  const EXPANSION = { potd: "Heavensward", anima: "Heavensward", eureka: "Stormblood", resistance: "Shadowbringers", manderville: "Endwalker", phantom: "Dawntrail" };
  // Tanks, healers, melee, ranged, casters, as in the game's own job list.
  const JOB_ORDER = ["PLD", "WAR", "DRK", "GNB", "WHM", "SCH", "AST", "SGE", "MNK", "DRG", "NIN", "SAM", "RPR", "VPR", "BRD", "MCH", "DNC", "BLM", "SMN", "RDM", "PCT"];
  let openJob = null, showCovered = false;

  const plural = (n, word) => `${number(n)} ${word}${n === 1 ? "" : "s"}`;
  const keyed = (node, key) => { node.dataset.key = key; return node; };
  const art = (weapon, size) => icon(`weapons/${weapon.icon}`, size);
  const currentSeries = () => DATA.series.find((s) => s.id === tab);

  function render() {
    // Rendering replaces the nodes, so put keyboard focus and scroll back where they were.
    const focusKey = document.activeElement?.dataset?.key;
    const tabScroll = $("tabs").scrollLeft;
    const drawerScroll = $("drawer").querySelector(".stages")?.scrollTop ?? 0;
    const series = currentSeries();
    renderTabs();
    $("tabs").scrollLeft = tabScroll;
    $("main").replaceChildren(renderHeading(series), el("div", { className: "columns" }, renderJobs(series), renderMaterials(series)));
    renderDrawer(series);
    const stages = $("drawer").querySelector(".stages");
    if (stages) stages.scrollTop = drawerScroll;
    if (focusKey) document.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  }

  function setStage(series, job, stage) {
    const before = state, from = Core.done(state, series, job);
    setState(Core.toggle(state, series, job, stage));
    const to = Core.done(state, series, job);
    toast(to > from ? `${job}: ${series.stages[to - 1].weapons[job].name} done.` : `${job}: ${plural(from - to, "stage")} reopened.`, before);
  }

  function renderTabs() {
    $("tabs").replaceChildren(...DATA.series.map((s) => {
      const p = Core.seriesProgress(state, s);
      const b = keyed(el("button", { className: "tab" + (p.ratio === 1 ? " complete" : "") },
        art(s.stages.at(-1).weapons.PLD, 36),
        el("span", { className: "tab-name" }, s.name),
        el("span", { className: "tab-count" }, p.ratio === 1 ? "Complete" : `${Math.floor(p.ratio * 100)}%`),
        el("progress", { max: p.total, value: p.complete, "aria-label": `${p.complete} of ${p.total} stages` })), "tab-" + s.id);
      if (s.id === tab) b.setAttribute("aria-current", "page");
      b.onclick = () => {
        tab = s.id; openJob = null;
        try { localStorage.setItem(TAB_KEY, tab); } catch { /* optional */ }
        render();
        scrollTo(0, 0);
        document.querySelector(".tab[aria-current]").scrollIntoView({ block: "nearest", inline: "center" });
      };
      return b;
    }));
  }

  function renderHeading(series) {
    const p = Core.seriesProgress(state, series);
    const complete = Core.stageCount(state, series, series.stages.length - 1);
    return el("div", { className: "heading" },
      el("h2", {}, series.name),
      el("p", {}, `${EXPANSION[series.id]}. ${complete} of ${plural(series.jobs.length, "weapon")} complete` + (p.ratio < 1 ? `, ${plural(p.total - p.complete, "stage")} to go.` : ".")));
  }

  const costs = (stage) => Object.entries(stage.cost).map(([id, n]) =>
    el("span", { className: "cost" + ((state.owned[id] ?? 0) >= n ? " have" : ""), title: `${n} ${DATA.materials[id]}, you own ${number(state.owned[id] ?? 0)}` }, icon(id, 20, DATA.materials[id]), number(n)));

  // One segment per stage, with a wider gap where the zone changes.
  const track = (series, n) => el("div", { className: "track", "aria-hidden": "true" }, ...series.stages.map((s, i) =>
    el("i", { className: (i < n ? "on" : "") + (i && series.stages[i - 1].zone !== s.zone ? " zone" : "") })));

  // Unfinished weapons come first as full cards; finished ones follow as small tiles.
  function renderJobs(series) {
    const jobs = JOB_ORDER.filter((j) => series.jobs.includes(j));
    const isDone = (j) => Core.done(state, series, j) === series.stages.length;
    const group = (title, list, className) => list.length > 0 && el("section", {},
      el("h3", {}, title, el("span", {}, String(list.length))), el("ul", { className }, ...list.map((j) => renderCard(series, j))));
    return el("div", { className: "weapons" }, group("To do", jobs.filter((j) => !isDone(j)), "cards"), group("Complete", jobs.filter(isDone), "cards small"));
  }

  function renderCard(series, job) {
    const total = series.stages.length, n = Core.done(state, series, job), next = series.stages[n];
    const weapon = series.stages[Math.max(0, n - 1)].weapons[job];
    const open = keyed(el("button", { className: "card-open", "aria-label": `${job}, ${n} of ${total} stages. Show all stages` },
      el("span", { className: "art" + (n ? "" : " locked") }, art(weapon, next ? 56 : 44)),
      el("span", { className: "card-text" },
        el("span", { className: "card-job" }, icon(job, 22), job, next && el("span", { className: "card-count" }, `${n}/${total}`)),
        el("span", { className: "card-weapon" }, n ? weapon.name : "Not started"))), `card-${job}`);
    open.onclick = () => {
      if (openJob === job) return closeDrawer();
      openJob = job;
      render();
      $("drawer").querySelector(".close").focus({ preventScroll: true });
      $("drawer").querySelector(".current")?.scrollIntoView({ block: "center" });
    };
    const card = el("li", { className: "card" + (openJob === job ? " selected" : "") }, open);
    if (next) {
      const mark = keyed(el("button", { className: Core.canAfford(state, next) ? "primary" : "", "aria-label": `Mark ${next.weapons[job].name} done` }, "Mark done"), `mark-${job}`);
      mark.onclick = () => setStage(series, job, n);
      card.append(track(series, n), el("div", { className: "next" },
        el("div", {}, el("span", { className: "next-name" }, "Next: ", el("b", {}, next.name)), el("div", { className: "cost-list" }, ...(Object.keys(next.cost).length ? costs(next) : ["No materials"]))), mark));
    }
    return card;
  }

  function renderDrawer(series) {
    const drawer = $("drawer");
    drawer.hidden = !openJob;
    if (!openJob) return drawer.replaceChildren();
    const job = openJob, n = Core.done(state, series, job), total = series.stages.length;
    const close = keyed(el("button", { className: "close" }, "Close"), "drawer-close");
    close.onclick = closeDrawer;
    drawer.replaceChildren(
      el("div", { className: "drawer-head" },
        icon(job, 36),
        el("div", {}, el("h2", { id: "drawer-title" }, `${job} ${series.name}`), el("p", {}, `${n} of ${plural(total, "stage")} done`)), close),
      el("ol", { className: "stages" }, ...series.stages.map((s, i) => {
        const b = keyed(el("button", { className: "stage" + (i < n ? " done" : i === n ? " current" : "") },
          art(s.weapons[job], 40),
          el("span", { className: "stage-text" }, el("span", { className: "stage-name" }, s.weapons[job].name),
            el("small", {}, s.name),
            i >= n && el("span", { className: "cost-list" }, ...costs(s))),
          el("span", { className: "tick" })), `${series.id}-${job}-${i}`);
        b.setAttribute("aria-pressed", String(i < n));
        b.onclick = () => setStage(series, job, i);
        return el("li", {}, b);
      })),
      el("p", { className: "hint" }, "Selecting a stage also completes the ones before it. Selecting a done stage reopens it and the ones after it."));
  }
  function closeDrawer() {
    const job = openJob;
    openJob = null;
    render();
    document.querySelector(`[data-key="card-${job}"]`)?.focus({ preventScroll: true });
  }
  addEventListener("keydown", (e) => { if (e.key === "Escape" && openJob && !$("plugin-dialog").open) closeDrawer(); });

  function renderMaterials(series) {
    const rows = Core.materials(state, series), missing = rows.filter((r) => r.missing), covered = rows.filter((r) => !r.missing);
    const row = (r) => {
      const name = DATA.materials[r.id];
      const input = keyed(el("input", { type: "number", min: 0, max: 999999, value: r.owned, "aria-label": `${name} owned` }), "mat-" + r.id);
      input.onchange = () => setState({ ...state, owned: { ...state.owned, [r.id]: Core.wholeNumber(input.value) } });
      return el("li", { className: "material" }, icon(r.id, 36),
        el("div", { className: "material-name" }, name),
        el("div", { className: "material-need" }, r.missing ? number(r.missing) : ""),
        el("label", { className: "material-owned" }, "Own", input, r.required ? `of ${number(r.required)}` : ""),
        r.missing ? el("progress", { max: r.required, value: Math.min(r.owned, r.required), "aria-label": `${name}: ${r.owned} of ${r.required}` }) : "");
    };
    const panel = el("section", { className: "materials" }, el("h3", {}, "Still needed"),
      missing.length ? el("ul", {}, ...missing.map(row)) : el("p", { className: "hint" }, "You have every material for this series."));
    if (covered.length) {
      const details = el("details", { open: showCovered }, keyed(el("summary", {}, `${plural(covered.length, "material")} covered`), "covered"), el("ul", {}, ...covered.map(row)));
      details.ontoggle = () => { showCovered = details.open; };
      panel.append(details);
    }
    return panel;
  }

  // ---- import and export ----
  $("export-button").onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(Core.toBackup(state), null, 2)], { type: "application/json" }));
    const now = new Date(), pad = (n) => String(n).padStart(2, "0");
    el("a", { href: url, download: `relic-tracker-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  $("import-button").onclick = () => $("import-file").click();
  $("import-file").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const before = state;
    try {
      let raw;
      try { raw = JSON.parse(await file.text()); } catch { throw new Error("This file is not valid JSON."); }
      setState(Core.parseBackup(raw, DATA));
      lastRevision = null;
      showNotice(null);
      toast("Backup imported. It replaced your previous progress.", before);
    } catch (err) { showNotice(`Import failed. ${err.message}`); }
  };

  // ---- plugin ----
  let pairing = null, lastRevision = null, timer = null, connected = false;
  try { pairing = Core.parsePairing(localStorage.getItem(PLUGIN_KEY) ?? ""); } catch { /* optional */ }

  function pluginStatus(kind, text) {
    connected = kind === "on";
    $("plugin-dot").className = "dot " + kind;
    $("plugin-label").textContent = kind === "on" ? "Plugin connected" : pairing ? "Plugin offline" : "Connect plugin";
    $("plugin-status").textContent = text;
    $("disconnect").hidden = !pairing;
  }

  function receive(sync) {
    const before = state;
    const result = Core.applySync(state, sync, DATA);
    if (result.otherCharacter) {
      showNotice(`The game is logged in as ${result.otherCharacter}, but this tracker belongs to ${state.character}. Nothing was synced.`,
        `Use ${result.otherCharacter} from now on`, () => { showNotice(null); setState({ ...state, character: null }); receive(sync); });
      return false;
    }
    showNotice(storageProblem);
    if (JSON.stringify(result.state) !== JSON.stringify(state)) setState(result.state);
    if (result.gained) toast(`Synced ${result.gained} new ${result.gained === 1 ? "stage" : "stages"} from the game.`, before);
    return true;
  }

  function describe(sync) {
    const s = sync.sources ?? {}, missing = [];
    if (!s.achievements) missing.push("open the Achievements window");
    if (!s.saddlebag) missing.push("open your chocobo saddlebag");
    if (!s.dresser) missing.push("open your glamour dresser");
    if (!s.retainers) missing.push("summon your retainers");
    return `Synced with ${sync.character}.` + (missing.length ? ` To find everything you own, ${missing.join(", ")} once in game.` : "");
  }

  async function poll() {
    clearTimeout(timer);
    if (!pairing) return pluginStatus("", "Not connected.");
    const current = pairing;
    // An input being edited would be replaced under the cursor, so wait until it is done.
    if (!document.hidden && document.activeElement?.type !== "number") {
      try {
        const res = await fetch(`http://127.0.0.1:${current.port}/v1/state`, { headers: { Authorization: `Bearer ${current.token}` }, cache: "no-store", signal: AbortSignal.timeout(4000) });
        if (current !== pairing) return;
        if (res.status === 401) pluginStatus("bad", "The plugin rejected this pairing code. Copy a new one from the game.");
        else if (res.status === 503) pluginStatus("bad", "The plugin is running. Log in to a character to sync.");
        else if (!res.ok) pluginStatus("bad", `The plugin answered with an error (${res.status}).`);
        else {
          const text = await res.text();
          if (current !== pairing) return;
          const sync = JSON.parse(text);
          if (text !== lastRevision) { receive(sync); lastRevision = text; }
          pluginStatus("on", describe(sync));
        }
      } catch (err) {
        if (current !== pairing) return;
        lastRevision = null;
        pluginStatus("bad", err instanceof TypeError || err.name === "TimeoutError"
          ? "Could not reach the plugin. Check that the game is running on this computer, and allow local network access if your browser asks." : err.message);
      }
    }
    clearTimeout(timer);
    timer = setTimeout(poll, POLL_MS);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });

  $("plugin-button").onclick = () => { $("dialog-error").textContent = ""; $("plugin-dialog").showModal(); };
  $("close-dialog").onclick = () => $("plugin-dialog").close();
  $("disconnect").onclick = () => {
    pairing = null; lastRevision = null;
    try { localStorage.removeItem(PLUGIN_KEY); } catch { /* optional */ }
    poll();
  };
  $("pair-form").onsubmit = async (e) => {
    e.preventDefault();
    const p = Core.parsePairing($("pair-code").value);
    if (!p) { $("dialog-error").textContent = "That is not a pairing code. It looks like 37984: followed by 32 letters and digits."; return; }
    $("dialog-error").textContent = "";
    pairing = p; lastRevision = null;
    try { localStorage.setItem(PLUGIN_KEY, `${p.port}:${p.token}`); } catch { /* works until the page closes */ }
    await poll();
    if (connected) { $("pair-code").value = ""; $("plugin-dialog").close(); }
  };
  $("paste-form").onsubmit = (e) => {
    e.preventDefault();
    try {
      let sync;
      try { sync = JSON.parse($("paste-data").value); } catch { throw new Error("That is not sync data from the plugin."); }
      if (receive(sync)) $("dialog-error").textContent = "";
      $("paste-data").value = "";
      $("plugin-dialog").close();
    } catch (err) { $("dialog-error").textContent = err.message; }
  };

  render();
  showNotice(storageProblem);
  poll();
})();
