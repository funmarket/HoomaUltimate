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
    light: "#ffffff",
    "evolve-green": "#080f0b",
    "pillars-dark": "#0b0f11",
    "carbon-dark": "#000000",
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
