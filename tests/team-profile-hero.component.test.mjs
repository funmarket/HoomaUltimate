import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync("packages/frontend/src/teams/TeamDetailPage.tsx", "utf8");

test("Team profile hero shows place lines only when present and manager action only for managers", () => {
  assert.match(page, /team\.city \|\| team\.houma \?/);
  assert.match(
    page,
    /canManage \? \(\s*<a className="team-profile-action is-primary" href="\/teams\/control"/,
  );
  assert.match(page, /className="team-profile-action" href="\/teams"/);
});
