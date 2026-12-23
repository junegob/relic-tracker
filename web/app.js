(function () {
  "use strict";
  const DATA = window.RELIC_DATA, SOURCES = window.RELIC_SOURCES, Core = window.RelicCore;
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
  // A share link shows someone else's progress. It is read only and never touches what is saved here.
  const SHARE_PREFIX = "#share=";
  let shared = null;
  if (location.hash.startsWith(SHARE_PREFIX)) {
    try { shared = Core.parseShare(location.hash.slice(SHARE_PREFIX.length), DATA); } catch (err) { storageProblem = `${err.message} This is your own tracker.`; }
  }
  addEventListener("hashchange", () => location.reload());
  let state = shared ?? loadState();
  let tab = null;
  try { if (!shared) tab = localStorage.getItem(TAB_KEY); } catch { /* storage is optional here */ }
  // A page is one relic series, or several small collections shown together.
  const PAGES = DATA.pages.map((p) => ({ ...p, series: p.series.map((id) => DATA.series.find((s) => s.id === id)) }));
  function pageProgress(page) {
    const parts = page.series.map((s) => Core.seriesProgress(state, s));
    const total = parts.reduce((n, p) => n + p.total, 0), complete = parts.reduce((n, p) => n + p.complete, 0);
    return { total, complete, ratio: complete / total };
  }
  if (!PAGES.some((p) => p.id === tab)) {
    const ratio = (p) => pageProgress(p).ratio;
    tab = (PAGES.find((p) => ratio(p) > 0 && ratio(p) < 1) ?? PAGES.find((p) => ratio(p) < 1) ?? PAGES[0]).id;
  }

  function setState(next) {
    if (shared) return;
    state = next;
    try { localStorage.setItem(STATE_KEY, JSON.stringify(Core.toBackup(state))); } catch { showNotice("Could not save to this browser. Export a backup before closing the page."); }
    render();
  }
  // Another tab changed the data.
  addEventListener("storage", (e) => { if (e.key === STATE_KEY && !shared) { state = loadState(); render(); } });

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
  // Roles and jobs, named and ordered as in the game's own job list.
  const ROLES = {
    Tank: { PLD: "Paladin", WAR: "Warrior", DRK: "Dark Knight", GNB: "Gunbreaker" },
    Healer: { WHM: "White Mage", SCH: "Scholar", AST: "Astrologian", SGE: "Sage" },
    "Melee DPS": { MNK: "Monk", DRG: "Dragoon", NIN: "Ninja", SAM: "Samurai", RPR: "Reaper", VPR: "Viper" },
    "Physical Ranged DPS": { BRD: "Bard", MCH: "Machinist", DNC: "Dancer" },
    "Magical Ranged DPS": { BLM: "Black Mage", SMN: "Summoner", RDM: "Red Mage", PCT: "Pictomancer", BLU: "Blue Mage" },
  };
  const JOBS = Object.entries(ROLES).flatMap(([role, jobs]) => Object.entries(jobs).map(([id, name]) => ({ id, name, role })));
  const STATUSES = [["all", "All"], ["todo", "To do"], ["ready", "Ready"], ["done", "Complete"]];
  // Filters stay on when switching pages.
  const filter = { status: "all", role: null, text: "" };
  let openJob = null, showCovered = false;
  const setsToggled = new Map();
  // Relic pages can be read job by job, or step by step for all jobs at once.
  const VIEW_KEY = "relic-tracker-view";
  let view = "jobs", allMaterials = false;
  try { if (localStorage.getItem(VIEW_KEY) === "steps") view = "steps"; } catch { /* optional */ }
  const byStep = (page) => page.collection || view === "steps";

  const plural = (n, word) => `${number(n)} ${word}${n === 1 ? "" : "s"}`;
  const keyed = (node, key) => { node.dataset.key = key; return node; };
  const art = (weapon, size) => icon(`weapons/${weapon.icon}`, size);
  const currentPage = () => PAGES.find((p) => p.id === tab);
  const isFiltering = () => filter.status !== "all" || !!filter.role || !!filter.text;

  // Jobs of a series that pass the role and text filters. Text matches the job or one of the given stages.
  function matchingJobs(series, stages) {
    const text = filter.text.toLowerCase();
    return JOBS.filter((j) => series.jobs.includes(j.id) && (!filter.role || filter.role === j.role)
      && (!text || j.id.toLowerCase().includes(text) || j.name.toLowerCase().includes(text) || stages.some((s) => s.weapons[j.id].name.toLowerCase().includes(text)))).map((j) => j.id);
  }
  const passes = (status) => filter.status === "all" || filter.status === status || (filter.status === "todo" && status === "ready");
  // A weapon counts as ready when its next stage is affordable.
  function cardStatus(series, job) {
    const next = series.stages[Core.done(state, series, job)];
    return !next ? "done" : Core.canAfford(state, next) ? "ready" : "todo";
  }
  function tileStatus(series, job, i) {
    const n = Core.done(state, series, job);
    return n > i ? "done" : n === i && Core.canAfford(state, series.stages[i]) ? "ready" : "todo";
  }
  // Everything the current page shows, before the status filter.
  function entries(page) {
    if (!byStep(page)) return matchingJobs(page.series[0], page.series[0].stages).map((job) => cardStatus(page.series[0], job));
    return page.series.flatMap((s) => s.stages.flatMap((stage, i) => matchingJobs(s, [stage]).map((job) => tileStatus(s, job, i))));
  }

  function render() {
    // Rendering replaces the nodes, so put keyboard focus and scroll back where they were.
    const focusKey = document.activeElement?.dataset?.key;
    const tabScroll = $("tabs").scrollLeft;
    const drawerScroll = $("drawer").querySelector(".stages")?.scrollTop ?? 0;
    const page = currentPage();
    document.documentElement.dataset.page = page.id;
    renderTabs();
    $("tabs").scrollLeft = tabScroll;
    renderHeading(page);
    renderFilters(page);
    const weapons = byStep(page) ? renderSteps(page) : renderJobs(page.series[0]);
    $("content").replaceChildren(weapons ?? renderNoMatches(), renderMaterials(page));
    renderDrawer(page.series[0]);
    const stages = $("drawer").querySelector(".stages");
    if (stages) stages.scrollTop = drawerScroll;
    if (focusKey) {
      const find = (key) => document.querySelector(`[data-key="${CSS.escape(key)}"]`);
      const node = find(focusKey) ?? (focusKey.startsWith("bulk-") ? document.querySelector(".here-now > summary") ?? find(focusKey.replace("bulk-", "set-")) : null);
      // A finished step folds up, so move focus from its content to its title.
      const folded = node?.closest("details:not([open])");
      (folded ? folded.querySelector("summary") : node)?.focus({ preventScroll: true });
    }
  }

  function setStage(series, job, stage) {
    const before = state, from = Core.done(state, series, job);
    setState(Core.toggle(state, series, job, stage));
    const to = Core.done(state, series, job);
    toast(to > from ? `${job}: ${series.stages[to - 1].weapons[job].name} done.` : `${job}: ${plural(from - to, "step")} reopened.`, before);
  }

  function renderTabs() {
    const groups = [...new Set(PAGES.map((p) => p.group))];
    $("tabs").replaceChildren(...groups.flatMap((g) => [el("h2", {}, g), ...PAGES.filter((p) => p.group === g).map(renderTab)]));
  }

  function renderTab(page) {
    const p = pageProgress(page);
    const b = keyed(el("button", { className: "tab" + (p.ratio === 1 ? " complete" : "") },
      art(page.series.at(-1).stages.at(-1).weapons.PLD, 30),
      el("span", { className: "tab-name" }, page.name),
      p.ratio === 1 ? el("span", { className: "tab-done", role: "img", "aria-label": "Complete" })
        : el("span", { className: "tab-count" }, `${Math.floor(p.ratio * 100)}%`)), "tab-" + page.id);
    b.title = `${page.name}, ${p.ratio === 1 ? "complete" : `${Math.floor(p.ratio * 100)}%`}`;
    if (page.id === tab) b.setAttribute("aria-current", "page");
    b.onclick = () => {
      tab = page.id; openJob = null;
      try { if (!shared) localStorage.setItem(TAB_KEY, tab); } catch { /* optional */ }
      render();
      scrollTo(0, 0);
      document.querySelector(".tab[aria-current]").scrollIntoView({ block: "nearest", inline: "center" });
    };
    return b;
  }

  // ---- achievements ----
  const trophy = (earned) => el("span", { className: "trophy" + (earned ? " earned" : ""), "aria-hidden": "true" });
  const achievementText = (id) => `${DATA.achievements[id].name} (${DATA.achievements[id].points} points). ${DATA.achievements[id].text}`;
  const weaponAchievement = (stage, job) => stage.achievements[job];
  function trophyFor(series, i, job) {
    const id = weaponAchievement(series.stages[i], job);
    if (!id) return null;
    const earned = Core.done(state, series, job) > i && !series.stages[i].needsArmour, node = trophy(earned);
    node.title = achievementText(id);
    return node;
  }
  function achievementCount(list, needsArmour) {
    const earned = list.filter((a) => a.earned).length;
    return el("span", { className: "trophies" + (earned === list.length ? " earned" : "") }, trophy(earned === list.length),
      needsArmour ? plural(list.length, "achievement") : `${earned}/${plural(list.length, "achievement")}`);
  }

  // Only the trophy, for places where the achievements are spelled out further down.
  function achievementMark(list, needsArmour) {
    const earned = list.filter((a) => a.earned).length;
    const label = needsArmour ? plural(list.length, "achievement") : `${earned} of ${plural(list.length, "achievement")} earned`;
    return el("span", { className: "trophies", role: "img", title: label, "aria-label": label }, trophy(earned === list.length));
  }

  function renderHeading(page) {
    const p = pageProgress(page), complete = p.ratio === 1;
    const list = page.series.flatMap((s) => s.stages.flatMap((stage, i) => stage.needsArmour ? [] : Core.stepAchievements(state, s, i)));
    let text = `${number(p.complete)} of ${plural(p.total, "weapon")} collected`;
    if (!page.collection) {
      const series = page.series[0], current = Core.currentStep(state, series);
      text = !byStep(page) ? `${Core.stageCount(state, series, series.stages.length - 1)} of ${plural(series.jobs.length, "weapon")} complete`
        : current < 0 ? `All ${series.jobs.length} weapons complete` : `Step ${current + 1} of ${series.stages.length}: ${series.stages[current].name}`;
    }
    $("heading").replaceChildren(
      el("h2", {}, page.name),
      el("p", { className: "quip" }, complete ? "Every last one. Go on, show them off in Limsa." : page.quip),
      el("p", { className: "facts" }, el("span", {}, text), list.length > 0 && achievementCount(list)),
      ...(page.collection || !byStep(page) ? [] : [renderRail(page.series[0])]));
  }

  // The whole questline at a glance. Choosing a step opens it.
  function renderRail(series) {
    const current = Core.currentStep(state, series);
    return el("ol", { className: "rail" }, ...series.stages.map((stage, i) => {
      const owned = Core.stageCount(state, series, i), full = owned === series.jobs.length, list = Core.stepAchievements(state, series, i);
      const label = [`Step ${i + 1}: ${stage.name}`, `${owned} of ${series.jobs.length} weapons`, list.length && plural(list.length, "achievement")].filter(Boolean).join(", ");
      const b = keyed(el("button", { className: full ? "full" : "", title: label, "aria-label": label },
        el("span", { className: "rail-trophy" }, list.length > 0 && trophy(list.every((a) => a.earned))),
        el("progress", { max: series.jobs.length, value: owned, "aria-hidden": "true" }),
        el("span", { className: "rail-number" }, String(i + 1))), `rail-${series.id}-${i}`);
      if (i === current) b.setAttribute("aria-current", "step");
      b.onclick = () => {
        const key = `${series.id}-${i}`;
        setsToggled.set(key, true);
        clearFilters();
        render();
        document.querySelector(`[data-key="set-${key}"]`).scrollIntoView({ block: "start" });
      };
      return el("li", {}, b);
    }));
  }

  function setView(next) {
    view = next;
    try { localStorage.setItem(VIEW_KEY, view); } catch { /* optional */ }
  }
  function clearFilters() { filter.status = "all"; filter.role = null; filter.text = ""; $("search").value = ""; }

  function renderFilters(page) {
    const found = entries(page);
    const count = { all: found.length, ready: 0, todo: 0, done: 0 };
    for (const s of found) count[s]++;
    count.todo += count.ready;
    const button = (key, on, act, ...label) => {
      const b = keyed(el("button", {}, ...label), key);
      b.setAttribute("aria-pressed", String(on));
      b.onclick = () => { act(); render(); };
      return b;
    };
    $("view-filter").hidden = !!page.collection;
    $("view-filter").replaceChildren(...[["jobs", "By job"], ["steps", "By step"]].map(([id, label]) =>
      button("view-" + id, view === id, () => setView(id), label)));
    const fill = (select, options, value) => {
      select.replaceChildren(...options.map(([id, label]) => el("option", { value: id }, label)));
      select.value = value;
      select.classList.toggle("active", select.selectedIndex > 0);
    };
    fill($("status"), STATUSES.map(([id, label]) => [id, `${label} (${number(count[id])})`]), filter.status);
    fill($("role"), [["", "All roles"], ...Object.keys(ROLES).map((r) => [r, r])], filter.role ?? "");
  }
  $("status").onchange = () => { filter.status = $("status").value; render(); };
  $("role").onchange = () => { filter.role = $("role").value || null; render(); };
  $("search").oninput = () => { filter.text = $("search").value.trim(); render(); };

  function renderNoMatches() {
    const clear = keyed(el("button", {}, "Clear filters"), "clear");
    clear.onclick = () => { clearFilters(); render(); $("search").focus(); };
    return el("div", { className: "empty" }, el("p", {}, "No weapon here matches your filters."), clear);
  }

  const costs = (stage, compare = true) => Object.entries(stage.cost).map(([id, n]) =>
    el("span", { className: "cost" + (compare && (state.owned[id] ?? 0) >= n ? " have" : ""), title: `${n} ${DATA.materials[id]}, you own ${number(state.owned[id] ?? 0)}` }, icon(id, 20, DATA.materials[id]), number(n)));

  // One segment per stage, with a wider gap where the zone changes.
  const track = (series, n) => el("div", { className: "track", "aria-hidden": "true" }, ...series.stages.map((s, i) =>
    el("i", { className: (i < n ? "on" : "") + (i && series.stages[i - 1].zone !== s.zone ? " zone" : "") })));

  // Splits a list of jobs under the game's role names and leaves out empty roles.
  const byRole = (jobs, className, draw) => el("div", { className: "roles" }, ...Object.entries(ROLES).map(([role, members]) => {
    const inRole = jobs.filter((job) => job in members);
    return inRole.length > 0 && el("section", {}, el("h4", {}, role), el("ul", { className }, ...inRole.map(draw)));
  }));

  // Unfinished weapons come first as full cards; finished ones follow as small tiles.
  function renderJobs(series) {
    const jobs = matchingJobs(series, series.stages).filter((j) => passes(cardStatus(series, j)));
    if (!jobs.length) return null;
    const isDone = (j) => Core.done(state, series, j) === series.stages.length;
    const group = (title, list, className) => list.length > 0 && el("section", { className: "set" },
      el("h3", {}, title, el("span", {}, String(list.length))), byRole(list, className, (j) => renderCard(series, j)));
    return el("div", { className: "weapons" }, group("To do", jobs.filter((j) => !isDone(j)), "cards"), group("Complete", jobs.filter(isDone), "cards small"));
  }

  // One section per step or set, with every job in it as a tile that is owned or not.
  function renderSteps(page) {
    const open = [], finished = [];
    // Only one section starts open: the step being worked on, or the first unfinished set of a collection.
    const first = page.series.find((s) => Core.currentStep(state, s) >= 0);
    for (const s of page.series) {
      const current = s === first ? Core.currentStep(state, s) : -1;
      s.stages.forEach((stage, i) => {
        const section = renderStep(page, s, stage, i, i === current);
        if (section) (Core.stageCount(state, s, i) === s.jobs.length ? finished : open).push(section);
      });
    }
    if (!open.length && !finished.length) return null;
    return el("div", { className: "weapons steps" }, ...open,
      finished.length > 0 && el("h3", {}, page.collection ? "Finished sets" : "Finished steps", el("span", {}, String(finished.length))), ...finished);
  }

  function renderStep(page, s, stage, i, isCurrent) {
    const matching = matchingJobs(s, [stage]), jobs = matching.filter((j) => passes(tileStatus(s, j, i)));
    if (!jobs.length) return null;
    const key = `${s.id}-${i}`, owned = Core.stageCount(state, s, i), complete = owned === s.jobs.length;
    const list = Core.stepAchievements(state, s, i);
    const summary = keyed(el("summary", {},
      !page.collection && el("span", { className: "step-number" + (complete ? " full" : "") }, complete ? "" : String(i + 1)),
      el("h3", {}, stage.name),
      el("span", { className: "step-where" }, [page.collection && s.name !== stage.name && s.name, stage.zone !== stage.name && stage.zone, stage.note].filter(Boolean).join(". ")),
      // When every weapon has its own achievement, the weapon count already says how many are earned.
      list.length > 0 && (list.length === s.jobs.length && !stage.needsArmour
        ? el("span", { className: "trophies", title: "Every weapon gives an achievement" }, trophy(complete)) : achievementMark(list, stage.needsArmour)),
      el("span", { className: "step-count" }, `${owned}/${s.jobs.length}`)), "set-" + key);
    const searching = page.collection ? isFiltering() : !!filter.text || filter.status === "ready";
    const details = el("details", { className: "set" + (isCurrent && !page.collection ? " here-now" : ""), open: searching || (setsToggled.get(key) ?? isCurrent) }, summary);
    summary.onclick = () => { if (!searching) setsToggled.set(key, !details.open); };

    const price = costs(stage, false);
    if (page.collection && i > 0) price.push(`and the ${s.stages[i - 1].name} weapon`);
    const open = matching.filter((j) => Core.done(state, s, j) <= i);
    const bulk = !shared && open.length > 0 && keyed(el("button", { className: "bulk" },
      matching.length < s.jobs.length ? `Complete ${plural(open.length, "matching weapon")}` : open.length === s.jobs.length ? "Complete for all jobs" : `Complete the remaining ${open.length}`), "bulk-" + key);
    if (bulk) bulk.onclick = () => {
      const before = state;
      setsToggled.delete(key);
      setState(Core.completeStep(state, s, i, open));
      toast(`${stage.name} done for ${plural(open.length, "weapon")}.`, before);
    };
    const special = list.filter((a) => a.kind !== "weapon").map((a) => el("li", { className: a.earned ? "earned" : "", title: achievementText(a.id) }, trophy(a.earned),
      el("span", {}, el("b", {}, DATA.achievements[a.id].name), a.kind === "first" ? " for your first one" : ` for all of ${s.stages[i].fullSet.jobs.join(", ")}`)));
    details.append(
      el("div", { className: "step-bar" }, el("div", { className: "cost-list" }, ...(price.length ? ["Each costs", ...price] : ["No materials to hand in"])), bulk),
      ...(special.length ? [el("ul", { className: "special" }, ...special)] : []),
      ...(stage.needsArmour ? [el("p", { className: "hint" }, "These achievements also need the matching five-piece armour set.")] : []),
      byRole(jobs, "cards small", (job) => renderTile(s, stage, i, job)));
    return details;
  }

  function renderTile(s, stage, i, job) {
    const n = Core.done(state, s, job), weapon = stage.weapons[job], id = weaponAchievement(stage, job);
    const behind = i - n;
    const b = keyed(el("button", { className: "card-open", "aria-label": `${job}, ${weapon.name}${id ? ", gives an achievement" : ""}` },
      el("span", { className: "art" + (n > i ? "" : " locked") }, art(weapon, 44)),
      el("span", { className: "card-text" }, el("span", { className: "card-job" }, job, trophyFor(s, i, job)), el("span", { className: "card-weapon" }, weapon.name),
        behind > 0 && el("span", { className: "behind" }, `${plural(behind, "step")} behind`)),
      el("span", { className: "tick" })), `${s.id}-${job}-${i}`);
    b.setAttribute("aria-pressed", String(n > i));
    b.disabled = !!shared;
    b.onclick = () => setStage(s, job, i);
    return el("li", { className: "card" + (n > i ? " done" : tileStatus(s, job, i) === "ready" ? " ready" : "") }, b);
  }

  function renderCard(series, job) {
    const total = series.stages.length, n = Core.done(state, series, job), next = series.stages[n];
    const weapon = series.stages[Math.max(0, n - 1)].weapons[job];
    const open = keyed(el("button", { className: "card-open", "aria-label": `${job}, ${n} of ${total} steps. Show all steps` },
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
      const mark = !shared && keyed(el("button", { className: Core.canAfford(state, next) ? "primary" : "", "aria-label": `Mark ${next.weapons[job].name} done` }, "Mark done"), `mark-${job}`);
      if (mark) mark.onclick = () => setStage(series, job, n);
      card.append(track(series, n), el("div", { className: "next" },
        el("div", {}, el("span", { className: "next-name" }, "Next: ", el("b", {}, next.name), trophyFor(series, n, job)), el("div", { className: "cost-list" }, ...(Object.keys(next.cost).length ? costs(next) : ["No materials"]))), ...(mark ? [mark] : [])));
    }
    return card;
  }

  function renderDrawer(series) {
    const drawer = $("drawer");
    drawer.hidden = !openJob;
    if (!openJob) return drawer.replaceChildren();
    const job = openJob, n = Core.done(state, series, job), total = series.stages.length;
    const close = keyed(el("button", { className: "icon quiet close", title: "Close", "aria-label": "Close" }), "drawer-close");
    close.onclick = closeDrawer;
    drawer.replaceChildren(
      el("div", { className: "drawer-head" },
        icon(job, 36),
        el("div", {}, el("h2", { id: "drawer-title" }, `${job} ${series.name}`), el("p", {}, `${n} of ${plural(total, "step")} done`)), close),
      el("ol", { className: "stages" }, ...series.stages.map((s, i) => {
        const b = keyed(el("button", { className: "stage" + (i < n ? " done" : i === n ? " current" : "") },
          art(s.weapons[job], 40),
          el("span", { className: "stage-text" }, el("span", { className: "stage-name" }, s.weapons[job].name),
            el("small", {}, s.name),
            s.achievements[job] && el("small", { className: "stage-achievement", title: achievementText(s.achievements[job]) }, trophyFor(series, i, job), DATA.achievements[s.achievements[job]].name),
            i >= n && el("span", { className: "cost-list" }, ...costs(s))),
          el("span", { className: "tick" })), `${series.id}-${job}-${i}`);
        b.setAttribute("aria-pressed", String(i < n));
        b.disabled = !!shared;
        b.onclick = () => setStage(series, job, i);
        return el("li", {}, b);
      })),
      ...(shared ? [] : [el("p", { className: "hint" }, "Selecting a step also completes the ones before it. Selecting a done step reopens it and the ones after it.")]));
  }
  function closeDrawer() {
    const job = openJob;
    openJob = null;
    render();
    document.querySelector(`[data-key="card-${job}"]`)?.focus({ preventScroll: true });
  }
  addEventListener("keydown", (e) => { if (e.key === "Escape" && openJob && !$("plugin-dialog").open) closeDrawer(); });

  const amountText = (e) => (e.kind === "price" ? `${number(e.amount)} ${e.unit}` : `${e.approx ? "About " : ""}${plural(e.amount, e.unit)}`);
  function renderWay(way, missing) {
    const e = Core.estimate(way, missing);
    const rate = way.price ? `${number(way.price)} ${way.currency} ${way.lot ? `for ${way.lot}` : "each"}.` : way.gives >= 1 ? `${way.approx ? "About " : ""}${way.gives} per ${way.per}.` : "";
    return el("div", { className: "way" }, e && el("b", {}, amountText(e)), el("span", {}, way.place),
      (rate || way.note) && el("small", {}, [rate, way.note].filter(Boolean).join(" ")));
  }
  const waysOpen = new Set(), materialsOpen = new Set();
  function renderSources(r, name, side) {
    const [best, ...others] = SOURCES.materials[name];
    const box = el("div", { className: "sources" }, renderWay(best, r.missing),
      ...(side ?? []).map((s) => el("p", { className: "side-drop" }, `Farming ${s.from} also gives you about ${number(s.amount)}${s.amount >= r.missing ? ", which is enough" : ""}.`)));
    if (others.length) {
      const more = el("details", { open: waysOpen.has(r.id) }, keyed(el("summary", {}, plural(others.length, "other way")), "ways-" + r.id), ...others.map((w) => renderWay(w, r.missing)));
      more.ontoggle = () => { if (more.open) waysOpen.add(r.id); else waysOpen.delete(r.id); };
      box.append(more);
    }
    return box;
  }
  const renderWork = (w) => el("li", { className: "way" }, el("b", {}, w.min === w.max ? plural(w.min, w.per) : `${number(w.min)} to ${plural(w.max, w.per)}`), el("span", {}, w.what),
    el("small", {}, [`${w.step}, for ${plural(w.weapons, "weapon")}.`, w.note].filter(Boolean).join(" ")));

  function renderMaterials(page) {
    // By step the short list covers the current step for all jobs. By job it covers each job's own next step.
    const current = page.collection ? -1 : Core.currentStep(state, page.series[0]), short = current >= 0 && !allMaterials, perJob = !byStep(page);
    const rows = short ? (perJob ? Core.nextMaterials(state, page.series[0]) : Core.stepMaterials(state, page.series[0], current)) : page.series.flatMap((s) => Core.materials(state, s)), missing = rows.filter((r) => r.missing), covered = rows.filter((r) => !r.missing);
    const work = page.collection ? [] : Core.stepWork(state, page.series[0], short && !perJob ? [current] : page.series[0].stages.map((_, i) => i), SOURCES, short && perJob ? Core.nextCounts(state, page.series[0]) : undefined);
    const side = Core.sideDrops(rows, DATA.materials, SOURCES), total = Core.totalCosts(rows, work, DATA.materials, SOURCES);
    const row = (r) => {
      const name = DATA.materials[r.id];
      const input = keyed(el("input", { type: "number", min: 0, max: 999999, value: r.owned, readOnly: !!shared, "aria-label": `${name} owned` }), "mat-" + r.id);
      input.onchange = () => setState({ ...state, owned: { ...state.owned, [r.id]: Core.wholeNumber(input.value) } });
      // The amount is always visible. How to get it opens on request.
      const details = el("details", { open: materialsOpen.has(r.id) },
        keyed(el("summary", {}, icon(r.id, 32), el("span", { className: "material-name" }, name),
          el("span", { className: "material-need" }, r.missing ? number(r.missing) : "")), "need-" + r.id),
        el("div", { className: "material-body" },
          el("label", { className: "material-owned" }, "Own", input, r.required ? `of ${number(r.required)}` : ""),
          r.missing ? renderSources(r, name, side[name]) : ""));
      details.ontoggle = () => { if (details.open) materialsOpen.add(r.id); else materialsOpen.delete(r.id); };
      return el("li", { className: "material" }, details,
        r.missing && r.owned ? el("progress", { max: r.required, value: Math.min(r.owned, r.required), "aria-label": `${name}: ${r.owned} of ${r.required}` }) : "");
    };
    const scope = () => el("div", { className: "segments" }, ...[[false, perJob ? "Next for each job" : "This step"], [true, "Whole series"]].map(([all, label]) => {
      const b = keyed(el("button", {}, label), "scope-" + all);
      b.setAttribute("aria-pressed", String(allMaterials === all));
      b.onclick = () => { allMaterials = all; render(); };
      return b;
    }));
    const panel = el("section", { className: "materials" }, el("h3", {}, "Still needed"),
      current >= 0 && scope(), missing.length ? el("ul", {}, ...missing.map(row)) : el("p", { className: "hint" }, rows.length ? "You have everything. What are you waiting for?" : "Nothing to hand in here."));
    if (work.length) panel.append(el("h4", {}, "Also to do"), el("ul", {}, ...work.map(renderWork)));
    if (Object.keys(total).length) panel.append(el("h4", {}, "To buy in total"), el("ul", { className: "totals" }, ...Object.entries(total).map(([unit, n]) => el("li", {}, el("span", {}, unit), el("b", {}, number(n))))));
    if (missing.length || work.length) panel.append(el("p", { className: "hint estimates" }, "Estimates use the first way listed for each material. “About” means drops vary, so it can take more or fewer."));
    if (covered.length) {
      const details = el("details", { open: showCovered }, keyed(el("summary", {}, `${plural(covered.length, "material")} covered`), "covered"), el("ul", {}, ...covered.map(row)));
      details.ontoggle = () => { showCovered = details.open; };
      panel.append(details);
    }
    return panel;
  }

  // ---- import and export ----
  function download(blob, extension) {
    const url = URL.createObjectURL(blob);
    const now = new Date(), pad = (n) => String(n).padStart(2, "0");
    el("a", { href: url, download: `relic-tracker-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.${extension}` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  $("export-button").onclick = () => download(new Blob([JSON.stringify(Core.toBackup(state), null, 2)], { type: "application/json" }), "json");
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

  // ---- image ----
  // One row per series and one column per job. Each cell is the job's current weapon over its progress.
  async function drawImage() {
    const PAD = 32, LABEL = 240, CELL = 48, ROW = 56, ART = 40, HEAD = 128, GROUP = 34, FOOT = 48, SCALE = 2;
    const groups = [...new Set(PAGES.map((p) => p.group))].map((name) => ({ name, rows: PAGES.filter((p) => p.group === name).flatMap((p) => p.series.map((series) => ({ series, page: p.id }))) }));
    const rows = groups.flatMap((g) => g.rows);
    const width = PAD * 2 + LABEL + JOBS.length * CELL, height = HEAD + groups.length * GROUP + rows.length * ROW + FOOT;

    // The style sheet owns the colours, so let the browser work them out for the current theme.
    const probe = el("span", { hidden: true });
    document.body.append(probe);
    const colour = (name, page = "") => { probe.dataset.page = page; probe.style.color = `var(--${name})`; return getComputedStyle(probe).color; };
    const [bg, text, muted, line, gold] = ["bg", "text", "muted", "line", "gold"].map((name) => colour(name));
    const accents = Object.fromEntries(PAGES.map((p) => [p.id, colour("accent", p.id)]));
    probe.remove();

    const weaponIcon = (s, job) => `weapons/${s.stages[Math.max(0, Core.done(state, s, job) - 1)].weapons[job].icon}`;
    const names = new Set([...JOBS.map((j) => j.id), ...rows.flatMap(({ series }) => series.jobs.map((j) => weaponIcon(series, j)))]);
    const images = new Map(await Promise.all([...names].map(async (name) => {
      const image = icon(name, ART);
      await image.decode();
      return [name, image];
    })));
    const sans = getComputedStyle(document.body).fontFamily;
    await Promise.all([400, 500, 600, 650].map((weight) => document.fonts.load(`${weight} 16px ${sans}`)));

    const canvas = el("canvas", { width: width * SCALE, height: height * SCALE }), ctx = canvas.getContext("2d");
    ctx.scale(SCALE, SCALE);
    const write = (string, x, y, font, fill, align = "left", maxWidth = undefined) => { ctx.font = font; ctx.fillStyle = fill; ctx.textAlign = align; ctx.fillText(string, x, y, maxWidth); };
    const box = (x, y, w, h, r, fill) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); if (fill) { ctx.fillStyle = fill; ctx.fill(); } };
    const column = (i) => PAD + LABEL + i * CELL + (CELL - ART) / 2;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    write("Relic Tracker", PAD, 58, `650 30px ${sans}`, text);
    const achievements = rows.flatMap(({ series }) => series.stages.flatMap((stage, i) => stage.needsArmour ? [] : Core.stepAchievements(state, series, i)));
    write(`${number(achievements.filter((a) => a.earned).length)}/${plural(achievements.length, "achievement")}`, width - PAD, 46, `600 16px ${sans}`, gold, "right");
    write(new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }), width - PAD, 68, `14px ${sans}`, muted, "right");
    JOBS.forEach((job, i) => {
      ctx.drawImage(images.get(job.id), column(i) + 8, 86, 24, 24);
      write(job.id, column(i) + ART / 2, 125, `600 11px ${sans}`, muted, "center");
    });

    let y = HEAD;
    for (const group of groups) {
      write(group.name, PAD, y + 23, `500 13px ${sans}`, muted);
      y += GROUP;
      for (const { series, page } of group.rows) {
        const p = Core.seriesProgress(state, series);
        write(series.name, PAD, y + 20, `600 15px ${sans}`, text, "left", LABEL - 8);
        write(p.ratio === 1 ? "Complete" : `${Math.floor(p.ratio * 100)}%`, PAD, y + 38, `13px ${sans}`, p.ratio === 1 ? accents[page] : muted);
        JOBS.forEach((job, i) => {
          if (!series.jobs.includes(job.id)) return;
          const x = column(i), n = Core.done(state, series, job.id);
          ctx.save();
          box(x, y, ART, ART, 7);
          ctx.clip();
          ctx.globalAlpha = n ? 1 : 0.15;
          ctx.drawImage(images.get(weaponIcon(series, job.id)), x, y, ART, ART);
          ctx.restore();
          box(x, y + ART + 4, ART, 4, 2, line);
          if (n) box(x, y + ART + 4, ART * n / series.stages.length, 4, 2, accents[page]);
        });
        y += ROW;
      }
    }
    write("junegob.eu/relic-tracker", PAD, height - 20, `12px ${sans}`, muted);
    write("FINAL FANTASY XIV © SQUARE ENIX", width - PAD, height - 20, `12px ${sans}`, muted, "right");
    return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("The browser returned no image.")), "image/png"));
  }
  $("image-button").onclick = async () => {
    $("image-button").disabled = true;
    try {
      download(await drawImage(), "png");
      toast("Image saved to your downloads.");
    } catch (err) {
      // Browsers do not let a page opened from disk read its own pictures back.
      toast(location.protocol === "file:" ? "Saving an image does not work when the page is opened from disk. Use the website instead." : `Could not make the image. ${err.message}`);
    }
    $("image-button").disabled = false;
  };

  // ---- sharing ----
  $("share-button").onclick = () => {
    // A copy opened from disk has no address that others can reach.
    const base = location.protocol === "file:" ? "https://junegob.eu/relic-tracker/" : location.origin + location.pathname;
    $("share-link").value = base + SHARE_PREFIX + Core.toShare(state, DATA);
    $("share-status").textContent = "";
    $("share-dialog").showModal();
    $("share-link").select();
  };
  $("copy-link").onclick = async () => {
    try {
      await navigator.clipboard.writeText($("share-link").value);
      $("share-status").textContent = "Copied.";
    } catch {
      $("share-link").select();
      $("share-status").textContent = "Your browser blocked copying. The link is selected, so copy it with the keyboard.";
    }
  };
  $("close-share").onclick = () => $("share-dialog").close();

  // ---- plugin ----
  let pairing = null, lastRevision = null, timer = null, connected = false;
  try { pairing = Core.parsePairing(localStorage.getItem(PLUGIN_KEY) ?? ""); } catch { /* optional */ }

  function pluginStatus(kind, text) {
    connected = kind === "on";
    $("plugin-dot").className = "dot " + kind;
    $("plugin-label").textContent = kind === "on" ? "Plugin connected" : pairing ? "Plugin offline" : "Connect plugin";
    $("plugin-button").title = $("plugin-label").textContent;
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
    if (result.gained) toast(`Synced ${result.gained} new ${result.gained === 1 ? "step" : "steps"} from the game.`, before);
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
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !shared) poll(); });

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
  if (shared) {
    for (const id of ["plugin-button", "share-button", "import-button", "export-button"]) $(id).hidden = true;
    showNotice("You are viewing progress that someone shared with you. Your own tracker is not affected.", "Open my tracker", () => location.assign(location.href.split("#")[0]));
  } else {
    showNotice(storageProblem);
    poll();
  }
})();
