import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

function boot(initial, blocked = false) {
  const meta = {};
  const root = {
    dataset: {},
    style: {
      setProperty(key, value) {
        this[key] = value;
      },
    },
  };
  let saved = initial;
  const window = {
    get localStorage() {
      if (blocked) throw Error("Storage unavailable");
      return {
        getItem: () => saved,
        setItem: (_key, value) => {
          saved = value;
        },
      };
    },
  };
  const document = {
    documentElement: root,
    querySelector: () => ({
      setAttribute: (k, v) => {
        meta[k] = v;
      },
    }),
  };
  runInNewContext(
    readFileSync(new URL("../apps/web/public/hooma-appearance.js", import.meta.url), "utf8"),
    { window, document },
  );
  return { controller: window.hoomaAppearance, root, meta, stored: () => saved };
}

test("the synchronous appearance owner restores every palette and migrates the retired dark choice", () => {
  const choices = {
    system: "#000000",
    light: "#f0f4f9",
    "evolve-green": "#080f0b",
    "pillars-dark": "#0b0f11",
    "carbon-dark": "#000000",
    graphite: "#111111",
  };
  assert.deepEqual(
    Array.from(boot().controller.choices, ({ value }) => value),
    Object.keys(choices),
  );
  for (const [mode, canvas] of Object.entries(choices)) {
    const { root, meta, controller } = boot(mode);
    assert.equal(controller.current, mode);
    assert.equal(root.dataset.appearance, mode);
    assert.equal(root.dataset.theme, mode === "light" ? "light" : "dark");
    assert.equal(root.style.colorScheme, root.dataset.theme);
    assert.equal(root.style.backgroundColor, canvas);
    assert.equal(meta.content, canvas);
  }
  for (const old of ["dark", undefined, "unknown", "__proto__"])
    assert.equal(boot(old).controller.current, "system");
  assert.equal(boot("dark").stored(), "system");
});

test("Settings can select Graphite, persist it, and switch back to an existing palette", () => {
  const { controller, root, stored, meta } = boot("carbon-dark");
  assert.equal(controller.choices.find(({ value }) => value === "graphite")?.label, "Graphite");
  controller.set("graphite");
  assert.equal(root.dataset.appearance, "graphite");
  assert.equal(root.dataset.theme, "dark");
  assert.equal(stored(), "graphite");
  assert.equal(meta.content, "#111111");
  assert.equal(boot(stored()).controller.current, "graphite");
  controller.set("light");
  assert.equal(stored(), "light");
  assert.equal(root.dataset.theme, "light");
  assert.equal(meta.content, "#f0f4f9");
});

test("a denied storage operation never blocks the default or an in-session theme switch", () => {
  const { root, controller } = boot("light", true);
  assert.equal(controller.current, "system");
  controller.set("carbon-dark");
  assert.equal(root.dataset.appearance, "carbon-dark");
  controller.set("not-a-choice");
  assert.equal(controller.current, "carbon-dark");
});

test("Settings and first paint share one resolver", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const html = read("../apps/web/index.html");
  const startup = html.indexOf('<script src="/hooma-appearance.js"></script>');
  assert.ok(startup > 0 && startup < html.indexOf('src="/src/main.tsx"'));
  assert.doesNotMatch(html, /localStorage/);
  assert.match(
    read("../apps/web/src/settings/SettingsPage.tsx"),
    /choices=\{webAppearanceChoices\(\)\}/,
  );
  assert.match(read("../apps/web/src/settings/theme.ts"), /window\.hoomaAppearance\?\.set\(mode\)/);
});

test("shared palette text and outlines contrast against the canvas, card and football panel", () => {
  const css = readFileSync(
    new URL("../packages/ui/src/appearance/palettes.css", import.meta.url),
    "utf8",
  );
  const roles = (block) =>
    Object.fromEntries(
      [...block.matchAll(/--hooma-palette-([a-z]+):\s*(#[a-f\d]{6})/g)].map(([, key, hex]) => [
        key,
        hex,
      ]),
    );
  const neutral = roles(css.match(/:root\s*\{([^}]+)\}/)[1]);
  const luminance = (hex) =>
    hex
      .slice(1)
      .match(/../g)
      .reduce((sum, channel, i) => {
        const value = Number.parseInt(channel, 16) / 255;
        const srgb = value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        return sum + srgb * [0.2126, 0.7152, 0.0722][i];
      }, 0);
  const contrast = (a, b) => {
    const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
  };

  for (const { value, canvas } of boot().controller.choices) {
    const selector = value === "light" ? 'data-theme="light"' : `data-appearance="${value}"`;
    const block = css.split(`[${selector}] {`)[1]?.split("}")[0] ?? "";
    const palette = { ...neutral, ...roles(block) };
    const sport = value === "light" ? palette.raised : palette.sport;
    assert.notEqual(sport, canvas, `${value}: fields must differ from the football panel`);
    for (const background of [canvas, palette.surface, palette.raised, sport]) {
      for (const [role, minimum] of [
        ["text", 4.5],
        ["muted", 4.5],
        ["outline", 3],
        ["accent", 3],
        ["danger", 4.5],
        ["focus", 3],
      ]) {
        assert.ok(
          contrast(palette[role], background) >= minimum,
          `${value}: ${role} on ${background}`,
        );
      }
    }
  }
});

test("Graphite's decorative dividers stay distinct from accessible control outlines", () => {
  const css = readFileSync(
    new URL("../packages/ui/src/appearance/palettes.css", import.meta.url),
    "utf8",
  );
  const graphite = css.match(
    /:root\[data-theme="dark"\]\[data-appearance="graphite"\] \{([^}]+)\}/,
  );
  assert.ok(graphite);
  assert.ok(
    graphite.index > css.indexOf(':root[data-theme="dark"]:not([data-appearance="system"])'),
  );
  assert.match(graphite[1], /--app-line: #484848;/);
  assert.match(graphite[1], /--hooma-palette-outline: #7d7d7d;/);
});

test("Teams menu uses its responsive approved artwork while filter fields keep their palette", () => {
  const css = readFileSync(
    new URL("../packages/frontend/src/teams/teams.css", import.meta.url),
    "utf8",
  );
  assert.match(css, /\.teams-menu \{[^}]*aspect-ratio: 1970 \/ 376;/);
  assert.doesNotMatch(css, /\.teams-menu__hit\[aria-pressed="true"\]/);
  assert.match(css, /\.teams-menu__hit:focus-visible/);
  assert.match(css, /\.teams-page \.teams-search input \{[^}]*var\(--hooma-palette-canvas\)/);
  assert.match(css, /\.teams-filter-toggle[^}]*color: var\(--teams-text\)/);
  assert.doesNotMatch(css, /\.teams-filter-bar/);
});

test("Teams removes the superseded markup and preserves the shared Tournament styles", () => {
  const css = readFileSync(
    new URL("../packages/frontend/src/teams/team-tabs.css", import.meta.url),
    "utf8",
  );
  const page = readFileSync(
    new URL("../packages/frontend/src/teams/TeamsPage.tsx", import.meta.url),
    "utf8",
  );
  assert.match(css, /\.teams-tabs \{[^}]*padding: 7px;[^}]*border-radius: 16px;/);
  assert.match(css, /\.teams-tab \{[^}]*border: 0;[^}]*border-radius: 11px;/);
  assert.doesNotMatch(page, /teams-tabs|teams-tab\b/);
});

test("Gear Up selection roles match their surfaces", () => {
  const palette = readFileSync(
    new URL("../packages/ui/src/appearance/palettes.css", import.meta.url),
    "utf8",
  );
  const gear = readFileSync(
    new URL("../packages/frontend/src/gear-up/gear-up.css", import.meta.url),
    "utf8",
  );
  assert.match(
    palette,
    /data-appearance="evolve-green"\] \{[^}]*--hooma-ui-text-on-accent-surface: #ffffff;/,
  );
  const mode = gear.split(".gear-up-discovery-mode__option.is-active {")[1].split("}")[0];
  assert.match(mode, /color: var\(--hooma-ui-accent\);/);
  assert.match(mode, /background: transparent;/);
  const chip = gear.split(".gear-up-chip.is-active {")[1].split("}")[0];
  assert.match(chip, /color: var\(--hooma-ui-text-on-accent-surface\);/);
});

test("Ride form actions and selectors pair foregrounds and surfaces from the same appearance", () => {
  const css = readFileSync(
    new URL("../packages/frontend/src/rides/rides.css", import.meta.url),
    "utf8",
  );
  const action = css
    .split(".ride-form-page .ride-button:not(.ride-button--primary) {")[1]
    ?.split("}")[0];
  assert.match(action, /background: transparent;/);
  assert.match(action, /color: var\(--hooma-palette-text\);/);

  const option = css.split(".ride-segmented__option {")[1]?.split("}")[0];
  assert.match(option, /background: var\(--hooma-palette-canvas\);/);
  assert.match(option, /color: var\(--hooma-palette-text\);/);
  assert.match(
    css,
    /\.ride-segmented__option\[aria-checked="true"\] \{[^}]*background: var\(--hooma-palette-raised\);/,
  );
  assert.match(css, /\.ride-segmented__option span \{[^}]*color: var\(--hooma-palette-muted\);/);
  assert.match(
    css,
    /\.ride-segmented__option:focus-visible \{[^}]*outline: 2px solid var\(--hooma-palette-focus\);/,
  );
});

test("verified search and form owners use the same canvas rather than their enclosing panel", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const palette = read("packages/ui/src/appearance/palettes.css");
  for (const [role, source] of [
    ["fill", "canvas"],
    ["ink", "text"],
    ["hint", "muted"],
    ["outline", "outline"],
  ]) {
    assert.ok(palette.includes(`--hooma-field-${role}: var(--hooma-palette-${source});`));
  }
  for (const [owner, selector] of [
    ["watch/watch.css", ".watch-search"],
    ["gear-up/gear-up.css", ".gear-up-search"],
    ["forms/hooma-form.css", ".place-menu-editor input"],
    ["requests/requests.css", ".request-response-panel textarea"],
    ["donations/donations.css", ".donations-filters select"],
    ["rides/rides.css", ".ride-field textarea"],
    ["maps/osm-raster-map.css", ".osm-location-picker__field input"],
    ["communities/communities.css", ".hooma-create-form :is(input, select, textarea)"],
  ]) {
    const rule = read(`packages/frontend/src/${owner}`).split(`${selector} {`)[1]?.split("}")[0];
    assert.ok(rule?.includes("background: var(--hooma-field-fill);"), owner);
    assert.ok(rule?.includes("solid var(--hooma-field-outline);"), owner);
  }
  const shared = read("packages/ui/src/appearance/controls.css");
  assert.match(shared, /\.hooma-canvas-fields[^{]+\{[^}]*background: var\(--hooma-field-fill\);/);
  for (const file of ["PitchSearchBar.tsx", "PitchAddPage.tsx"]) {
    assert.match(
      read(`packages/frontend/src/pitch/${file}`),
      /className="[^"]* hooma-canvas-fields"/,
    );
  }
  const light = read("packages/frontend/src/requests/requests.css");
  assert.match(
    light,
    /\.requests-page :is\(input, select, textarea\) \{[^}]*background: var\(--hooma-field-fill\);/,
  );
});

test("shared outline actions cover resting, selected, hovered, disabled and focus states", () => {
  const controls = readFileSync(
    new URL("../packages/ui/src/appearance/controls.css", import.meta.url),
    "utf8",
  );
  assert.match(controls, /min-block-size: var\(--hooma-ui-touch-target\)/);
  assert.match(
    controls,
    /\.hooma-outline-control--primary \{[^}]*--hooma-action-border: var\(--hooma-palette-accent\)/,
  );
  assert.match(
    controls,
    /\.hooma-outline-control--danger \{[^}]*--hooma-action-ink: var\(--hooma-palette-danger\)/,
  );
  assert.match(controls, /\[aria-pressed="true"\] \{[^}]*text-decoration: underline/);
  assert.match(controls, /\.hooma-outline-control:focus-visible \{[^}]*outline: 2px solid/);
  assert.match(controls, /not\(\[aria-disabled="true"\]\):hover/);
  const disabled = controls
    .split('.hooma-outline-control:is(:disabled, [aria-disabled="true"]) {')[1]
    .split("}")[0];
  assert.match(disabled, /color: var\(--hooma-palette-muted\)/);
  assert.match(disabled, /background: var\(--hooma-palette-raised\)/);
  assert.doesNotMatch(disabled, /opacity/);
});

test("legacy panel rules do not repaint opted-in shared actions", () => {
  const css = readFileSync(new URL("../apps/web/src/styles.css", import.meta.url), "utf8");
  for (const state of ["", ":hover", ":disabled"]) {
    assert.ok(
      css.includes(
        `.panel > button:where(:not(.hooma-outline-control, .hooma-solid-action))${state} {`,
      ),
    );
  }
});

test("Teams member surfaces use the selected palette without changing the grouped tabs", () => {
  const page = readFileSync(
    new URL("../packages/frontend/src/teams/TeamsPage.tsx", import.meta.url),
    "utf8",
  );
  const css = readFileSync(
    new URL("../packages/frontend/src/teams/teams.css", import.meta.url),
    "utf8",
  );
  // Member tabs are flat lists on the page (no bordered panel around the cards).
  assert.equal((page.match(/className="teams-flat(?: teams-games)?"/g) ?? []).length, 3);
  assert.match(page, /className="teams-flat teams-games" aria-label="Team games"/);
  assert.doesNotMatch(page, /className="panel teams-member-surface"/);
  assert.match(page, /className="member-gate teams-member-surface"/);
  assert.match(
    css,
    /\.teams-page,\s*\.team-profile-page\s*\{[^}]*--teams-panel: var\(--hooma-palette-surface\)/,
  );
  const card = readFileSync(
    new URL("../packages/frontend/src/teams/team-match-card.css", import.meta.url),
    "utf8",
  );
  assert.match(card, /\.team-match-card\s*\{[^}]*color: var\(--hooma-on-artwork\)/);
  assert.doesNotMatch(css, /\.challenge-card|\.team-fixture|\.team-game-card/);
});

test("the step flows take their backgrounds from the active theme, never from colors of their own", () => {
  const css = readFileSync("packages/frontend/src/events/play-theme.css", "utf8");
  const declared = (token) =>
    [...css.matchAll(new RegExp(`${token}: ([^;]+);`, "g"))].map((m) => m[1]);
  assert.deepEqual(declared("--play-canvas"), ["var(--hooma-palette-canvas)"]);
  assert.deepEqual(declared("--play-card"), ["var(--hooma-palette-surface)"]);
  const steps = readFileSync("packages/frontend/src/events/play-steps.css", "utf8");
  for (const block of [".play-steps {", ".play-steps__foot {"]) {
    const rule = steps.slice(steps.indexOf(`\n${block}`)).split("}")[0];
    assert.match(rule, /background: var\(--play-canvas\);/, block);
  }
});
