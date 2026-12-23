import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { FOOTBALL_FORMATS, footballFormatLabel } from "@hooma/contracts";

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the canonical contract offers all seven formats, matching the database enum", () => {
  assert.deepEqual(FOOTBALL_FORMATS.map(footballFormatLabel), [
    "5 v 5",
    "6 v 6",
    "7 v 7",
    "8 v 8",
    "9 v 9",
    "10 v 10",
    "11 v 11",
  ]);
  const enumBody = /enum FootballFormat \{([^}]*)\}/.exec(
    source("packages/database/prisma/schema.prisma"),
  )?.[1];
  assert.deepEqual(enumBody?.trim().split(/\s+/), [...FOOTBALL_FORMATS]);
});

test("format pickers render the canonical list instead of a private copy", () => {
  for (const path of [
    "packages/frontend/src/events/CreatePlayGame.tsx",
    "packages/frontend/src/events/PlayFormatChoices.tsx",
    "packages/frontend/src/events/PlayMatchFields.tsx",
    "packages/frontend/src/events/play-create-request.ts",
    "packages/frontend/src/events/FormationBuilderPage.tsx",
    "packages/frontend/src/teams/TeamChallengeComposer.tsx",
  ]) {
    assert.doesNotMatch(source(path), /value="[A-Z]+_V_[A-Z]+"|value: "[A-Z]+_V_[A-Z]+"/, path);
  }
});
