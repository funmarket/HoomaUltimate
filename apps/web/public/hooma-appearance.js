/* The same synchronous controller serves first paint and Settings. */
(() => {
  "use strict";
  const storageKey = "hooma-web-appearance";
  const choices = Object.freeze(
    [
      {
        value: "system",
        label: "System theme",
        description: "Use HOOMA’s default black appearance.",
        scheme: "dark",
        canvas: "#000000",
      },
      {
        value: "light",
        label: "Light",
        description: "Use clean white surfaces and high-contrast text.",
        scheme: "light",
        canvas: "#e9edf2",
      },
      {
        value: "evolve-green",
        label: "EVOLVE Green",
        description: "Use deep forest surfaces with a mint accent.",
        scheme: "dark",
        canvas: "#080f0b",
      },
      {
        value: "pillars-dark",
        label: "Pillars Dark",
        description: "Use cool slate surfaces with a soft blue accent.",
        scheme: "dark",
        canvas: "#0b0f11",
      },
      {
        value: "carbon-dark",
        label: "Carbon Dark",
        description: "Use pitch-black canvas and charcoal surfaces.",
        scheme: "dark",
        canvas: "#000000",
      },
      {
        value: "graphite",
        label: "Graphite",
        description: "Use layered charcoal surfaces with a soft mint accent.",
        scheme: "dark",
        canvas: "#111111",
      },
    ].map(Object.freeze),
  );
  const byId = new Map(choices.map((choice) => [choice.value, choice]));
  let saved;
  try {
    saved = window.localStorage.getItem(storageKey);
  } catch {
    // Storage is optional in embedded browsers.
  }
  let current;
  function apply(choice, persist) {
    current = choice.value;
    const root = document.documentElement;
    root.dataset.appearance = current;
    // Preserve the scheme selector consumed by existing feature styles.
    root.dataset.theme = choice.scheme;
    root.style.colorScheme = choice.scheme;
    root.style.backgroundColor = choice.canvas;
    root.style.setProperty("--hooma-palette-canvas", choice.canvas);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", choice.canvas);
    if (persist) {
      try {
        window.localStorage.setItem(storageKey, current);
      } catch {
        // The current selection still applies to this session.
      }
    }
  }
  apply(byId.get(saved) ?? choices[0], saved === "dark");
  window.hoomaAppearance = Object.freeze({
    choices,
    get current() {
      return current;
    },
    set(value) {
      const choice = byId.get(value);
      if (choice) apply(choice, true);
    },
  });
})();
