import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Tournament times follow each viewer's device zone. The same stored UTC instant must read differently per device,
// while the instant itself is never rewritten.
test("the same kick-off instant shows each viewer's own local clock", async () => {
  const { formatKickoff } =
    await import("../packages/frontend/src/tournaments/tournament-format.ts");
  const instant = "2030-06-01T12:00:00.000Z";
  const original = process.env.TZ;
  try {
    process.env.TZ = "Africa/Tunis";
    const tunis = formatKickoff(instant);
    process.env.TZ = "America/New_York";
    const newYork = formatKickoff(instant);
    assert.match(tunis, /1:00\s?PM/);
    assert.match(newYork, /8:00\s?AM/);
    assert.doesNotMatch(tunis, /Africa|America/, "no zone name is shown to the viewer");
    assert.doesNotMatch(newYork, /Africa|America/, "no zone name is shown to the viewer");
    assert.equal(new Date(instant).toISOString(), instant, "the stored instant is unchanged");
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test("Tournament screens never ask for or display a configured time zone", () => {
  const files = [
    "packages/frontend/src/tournaments/TournamentsPage.tsx",
    "packages/frontend/src/tournaments/TournamentDetailPage.tsx",
    "packages/frontend/src/tournaments/TournamentFixture.tsx",
    "packages/frontend/src/tournaments/TournamentBracket.tsx",
    "packages/frontend/src/tournaments/tournament-format.ts",
  ];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /TimeZoneField|tournament\.timezone|detail\.timezone/, file);
  }
});
