import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import postcss from "postcss";

const declared = async (file, selector) => {
  const root = postcss.parse(
    await readFile(`packages/frontend/src/arena/passport/${file}`, "utf8"),
  );
  const found = new Map();
  root.walkRules((rule) => {
    if (rule.selector === selector) rule.walkDecls((one) => void found.set(one.prop, one.value));
  });
  return found;
};

test("the Passport's switch has a track colour off and on", async () => {
  const rule = await declared("passport-parts.css", ".passport__card .play-switch");
  assert.equal(rule.get("--play-off"), "#3a3b42");
  assert.equal(rule.get("--play-accent"), "var(--passport-red)");
});

test("Whistle is the grey button, the Gladiator card the red one, with equal halves", async () => {
  const both = await declared("passport-foot.css", ".passport-action");
  assert.equal(both.get("flex"), "1 1 0");
  assert.equal(both.get("justify-content"), "center");
  const whistle = await declared("passport-foot.css", ".passport-action--quiet");
  assert.equal(whistle.get("background"), "#3a3b42");
  const card = await declared("passport-foot.css", ".passport-action--lead");
  assert.match(card.get("background"), /linear-gradient/);
});
