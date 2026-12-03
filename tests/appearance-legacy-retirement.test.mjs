import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const source = (name) => new URL(`../${name}`, import.meta.url);

test("HOOMA has no legacy Light stylesheet or standalone Light import", () => {
  assert.equal(existsSync(source("apps/web/src/light-mode.css")), false);
  assert.doesNotMatch(readFileSync(source("apps/web/src/main.tsx"), "utf8"), /light-mode\.css/);
  assert.match(readFileSync(source("apps/web/src/main.tsx"), "utf8"), /@hooma\/ui\/palettes\.css/);
});
