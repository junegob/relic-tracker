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
    node.append(...children);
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
  function render() {
    // Re-rendering replaces the nodes, so put keyboard focus and scroll back where they were.
    const focusKey = document.activeElement?.dataset?.key;
    const scroll = document.querySelector(".grid-wrap")?.scrollLeft ?? 0;
    renderTabs();
    const series = DATA.series.find((s) => s.id === tab);
    $("main").replaceChildren(renderGrid(series), renderMaterials(series));
    document.querySelector(".grid-wrap").scrollLeft = scroll;
    if (focusKey) document.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  }

  function renderTabs() {
    $("tabs").replaceChildren(...DATA.series.map((s) => {
      const p = Core.seriesProgress(state, s);
      const b = el("button", { className: "tab" + (p.ratio === 1 ? " complete" : "") },
        el("span", { className: "tab-name" }, s.name),
        el("span", { className: "tab-count" }, p.ratio === 1 ? "Complete" : `${Math.floor(p.ratio * 100)}%`),
        el("progress", { max: p.total, value: p.complete, "aria-label": `${p.complete} of ${p.total} steps` }));
      b.dataset.key = "tab-" + s.id;
      if (s.id === tab) b.setAttribute("aria-current", "page");
      b.onclick = () => { tab = s.id; try { localStorage.setItem(TAB_KEY, tab); } catch { /* optional */ } render(); };
      return b;
    }));
  }

  function renderGrid(series) {
    const head = el("thead");
    if (series.stages.some((s) => s.zone)) {
      const row = el("tr", { className: "zones" }, el("td"));
      series.stages.forEach((s, i) => {
        if (i && series.stages[i - 1].zone === s.zone) row.lastChild.colSpan++;
        else row.append(el("th", { scope: "colgroup", colSpan: 1 }, s.zone));
      });
      head.append(row);
    }
    head.append(el("tr", {}, el("th", { scope: "col", className: "job" }, el("span", { className: "count" }, "Job")), ...series.stages.map((s, i) =>
      el("th", { scope: "col" }, el("span", { className: "stage" }, s.name),
        el("span", { className: "count" }, `${Core.stageCount(state, series, i)}/${series.jobs.length}`)))));
    head.append(el("tr", { className: "costs" }, el("th", { scope: "row", className: "job" }, el("span", { className: "cost" }, "Cost")), ...series.stages.map((s) =>
      el("td", {}, el("div", { className: "cost-list" + (Object.keys(s.cost).length > 2 ? " wide" : "") }, ...Object.entries(s.cost).map(([id, n]) =>
        el("span", { className: "cost", title: `${n} × ${DATA.materials[id]}` }, icon(id, 20, DATA.materials[id]), el("span", {}, String(n)))))))));

    const body = el("tbody", {}, ...series.jobs.map((job) => {
      const n = Core.done(state, series, job);
      return el("tr", { className: n === series.stages.length ? "complete" : "" },
        el("th", { scope: "row", className: "job" }, icon(job, 28), el("span", {}, job)),
        ...series.stages.map((s, i) => {
          const b = el("button", { className: "cell" + (i < n ? " done" : i === n ? " next" : ""), title: s.weapons[job].name });
          b.dataset.key = `${series.id}-${job}-${i}`;
          b.setAttribute("aria-pressed", String(i < n));
          b.setAttribute("aria-label", `${job}: ${s.weapons[job].name}`);
          b.onclick = () => {
            const before = state;
            setState(Core.toggle(state, series, job, i));
            if (Math.abs(Core.done(state, series, job) - n) > 1) toast(`${job}: ${Math.abs(Core.done(state, series, job) - n)} stages changed.`, before);
          };
          return el("td", {}, b);
        }));
    }));
    return el("div", { className: "grid-wrap", tabIndex: 0, role: "region", "aria-label": `${series.name} weapons` }, el("table", { className: "grid", style: `--stages: ${series.stages.length}; --stage-width: ${series.stages.length > 10 ? 74 : 120}px` }, head, body));
  }

  function renderMaterials(series) {
    const rows = Core.materials(state, series);
    return el("section", {}, el("h2", {}, "Materials"), el("table", { className: "materials" },
      el("thead", {}, el("tr", {}, ...["Material", "Required", "Owned", "Still needed"].map((t) => el("th", { scope: "col" }, t)))),
      el("tbody", {}, ...rows.map((r) => {
        const input = el("input", { type: "number", min: 0, max: 999999, value: r.owned, "aria-label": `${DATA.materials[r.id]} owned` });
        input.dataset.key = "mat-" + r.id;
        input.onchange = () => setState({ ...state, owned: { ...state.owned, [r.id]: Core.wholeNumber(input.value) } });
        const open = r.stages.filter((s) => s.required);
        const detail = r.stages.length > 1 && open.length ? open.map((s) => `${s.name} ${number(s.required)}`).join(", ") : "";
        return el("tr", { className: r.missing ? "" : "enough" },
          el("th", { scope: "row" }, el("div", { className: "material" }, icon(r.id, 32), el("div", {}, DATA.materials[r.id], detail && el("small", {}, detail)))),
          el("td", {}, number(r.required)), el("td", {}, input), el("td", { className: "missing" }, r.missing ? number(r.missing) : "None"));
      }))));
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
