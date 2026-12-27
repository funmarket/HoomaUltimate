import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const pages = readFileSync("packages/frontend/src/athletes/AthletesPages.tsx", "utf8");

test("Athletes back navigation uses the shared Back link, not native button chrome", () => {
  assert.match(pages, /<button\s+type="button"\s+className="hooma-back-link"/);
  assert.match(pages, /<HoomaBackIcon \/>/);
});
