import assert from "node:assert/strict";
import test from "node:test";
import { FOOTBALL_FORMAT_PLAYER_COUNTS, type FootballFormatInput } from "@hooma/contracts";
import { evaluateTeamReadiness } from "../apps/api/src/modules/teams/domain/team-challenge-readiness.js";

const ids = (count: number) => Array.from({ length: count }, (_, index) => `p${index}`);
const formats = Object.keys(FOOTBALL_FORMAT_PLAYER_COUNTS) as FootballFormatInput[];

test("a Team is ready when the published lineup exactly fills the format with active players", () => {
  for (const format of formats) {
    const size = FOOTBALL_FORMAT_PLAYER_COUNTS[format];
    const active = ids(Math.max(size, 5));
    assert.deepEqual(
      evaluateTeamReadiness(format, {
        activePlayerIds: active,
        publishedStarters: active.slice(0, size),
      }),
      { ready: true, reasons: [] },
      format,
    );
  }
});

test("fewer than five active players is not ready", () => {
  const result = evaluateTeamReadiness("FIVE_V_FIVE", {
    activePlayerIds: ids(4),
    publishedStarters: ids(5),
  });
  assert.equal(result.ready, false);
  assert.ok(result.reasons.includes("ROSTER_BELOW_MINIMUM"));
});

test("no published lineup for the format is not ready", () => {
  const result = evaluateTeamReadiness("SEVEN_V_SEVEN", {
    activePlayerIds: ids(10),
    publishedStarters: null,
  });
  assert.deepEqual(result.reasons, ["NO_PUBLISHED_LINEUP"]);
});

test("empty slots, wrong starter count and duplicate starters are incomplete", () => {
  const active = ids(8);
  for (const starters of [[...ids(4), null], ids(4), ["p0", "p0", "p1", "p2", "p3"]]) {
    assert.deepEqual(
      evaluateTeamReadiness("FIVE_V_FIVE", { activePlayerIds: active, publishedStarters: starters })
        .reasons,
      ["LINEUP_INCOMPLETE"],
    );
  }
});

test("a starter who left the Team after publication makes the Team not ready", () => {
  const result = evaluateTeamReadiness("FIVE_V_FIVE", {
    activePlayerIds: ["p1", "p2", "p3", "p4", "p5"],
    publishedStarters: ids(5),
  });
  assert.deepEqual(result.reasons, ["LINEUP_PLAYER_INACTIVE"]);
});

test("guest and fixture-local identities cannot fill registered TeamPlayer readiness slots", () => {
  for (const nonMember of ["registered-guest-user", "fixture-local-player"]) {
    const result = evaluateTeamReadiness("FIVE_V_FIVE", {
      activePlayerIds: ids(4),
      publishedStarters: [...ids(4), nonMember],
    });
    assert.equal(result.ready, false);
    assert.ok(result.reasons.includes("ROSTER_BELOW_MINIMUM"));
    assert.ok(result.reasons.includes("LINEUP_PLAYER_INACTIVE"));
  }
});
