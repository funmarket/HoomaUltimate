import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const pages = readFileSync("packages/frontend/src/athletes/AthletesPages.tsx", "utf8");

test("Athletes back navigation uses the shared Back link, not native button chrome", () => {
  assert.match(pages, /<button type="button" className="hooma-back-link"/);
  assert.match(pages, /<HoomaBackIcon \/>/);
});
