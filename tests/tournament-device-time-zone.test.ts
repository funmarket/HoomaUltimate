import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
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
    const tunis = formatKickoff(instant, "en");
    process.env.TZ = "America/New_York";
    const newYork = formatKickoff(instant, "en");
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

test("no app form asks a user for a time zone: the chooser is removed and nothing imports it", () => {
  const chooser = "packages/frontend/src/time/TimeZoneField.tsx";
  assert.equal(existsSync(chooser), false, "the shared zone chooser is retired");
  const sources = execFileSync("git", ["ls-files", "packages/frontend/src", "apps/web/src"], {
    encoding: "utf8",
  })
    .split("\n")
    .filter((file) => /\.(ts|tsx)$/.test(file));
  for (const file of sources) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /TimeZoneField|supportedValuesOf\("timeZone"\)/, file);
  }
});

test("Tournament screens never ask for or display a configured time zone", () => {
  const files = [
    "packages/frontend/src/tournaments/TournamentsPage.tsx",
    "packages/frontend/src/tournaments/CreateTournamentFlow.tsx",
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
