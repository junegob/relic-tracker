// Loaded in the head, so the page never flashes in the wrong colours. Without a saved choice it follows the system.
(function () {
  "use strict";
  const KEY = "relic-tracker-theme", root = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  const valid = (x) => (x === "dark" || x === "light" ? x : null);
  let choice = null;
  try { choice = valid(localStorage.getItem(KEY)); } catch { /* optional */ }
  const current = () => choice ?? (system.matches ? "dark" : "light");
  function apply() {
    root.style.colorScheme = choice ?? "";
    const button = document.getElementById("theme-button");
    if (!button) return;
    // The button shows what it switches to.
    button.title = current() === "dark" ? "Light mode" : "Dark mode";
    button.setAttribute("aria-label", button.title);
    button.classList.toggle("to-light", current() === "dark");
  }
  apply();
  system.addEventListener("change", apply);
  addEventListener("storage", (e) => { if (e.key === KEY) { choice = valid(e.newValue); apply(); } });
  addEventListener("DOMContentLoaded", () => {
    apply();
    document.getElementById("theme-button").onclick = () => {
      const next = current() === "dark" ? "light" : "dark";
      // Switching back to the system's colours also goes back to following the system.
      choice = next === (system.matches ? "dark" : "light") ? null : next;
      try { if (choice) localStorage.setItem(KEY, choice); else localStorage.removeItem(KEY); } catch { /* lasts until the page closes */ }
      apply();
    };
  });
})();
