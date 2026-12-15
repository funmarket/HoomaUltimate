import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { TournamentDetail, TournamentMatch } from "@hooma/contracts/tournaments";
import { registerHooks } from "node:module";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
const { TournamentMatchday } =
  await import("../packages/frontend/dist/tournaments/TournamentMatchday.js");

const entry = (id: string, name: string) =>
  ({
    id,
    team: { id: `team-${id}`, name, badgeUrl: null },
    status: "ACCEPTED",
    seed: null,
    createdAt: "2030-01-01T00:00:00.000Z",
    canWithdraw: false,
    canCoach: false,
  }) as TournamentDetail["entries"][number];

const match = (patch: Partial<TournamentMatch>): TournamentMatch =>
  ({
    id: "m",
    round: 1,
    position: 1,
    homeEntryId: "a",
    awayEntryId: "b",
    scheduledAt: null,
    venueLabel: null,
    homeScore: null,
    awayScore: null,
    homePenalties: null,
    awayPenalties: null,
    winnerEntryId: null,
    completedAt: null,
    resultRevisions: 0,
    ...patch,
  }) as TournamentMatch;

const detail = {
  entries: [entry("a", "Atlas"), entry("b", "Harbour")],
  matches: [
    // 2030-06-01 22:30 UTC: 10:30 on 2 June in Auckland, 18:30 on 1 June in New York.
    match({ id: "evening", scheduledAt: "2030-06-01T22:30:00.000Z", venueLabel: "Pitch 3" }),
    match({
      id: "played",
      round: 2,
      position: 1,
      scheduledAt: "2030-06-02T10:00:00.000Z",
      homeScore: 2,
      awayScore: 1,
      winnerEntryId: "a",
    }),
    // A bye advances without a score: it is not a fixture and must not be listed.
    match({
      id: "bye",
      round: 1,
      position: 2,
      homeEntryId: "a",
      awayEntryId: null,
      winnerEntryId: "a",
    }),
  ],
} as unknown as TournamentDetail;

function render(zone: string): string {
  process.env.TZ = zone;
  return renderToStaticMarkup(
    React.createElement(TournamentMatchday, { detail, onOpen: () => {} }),
  );
}

test("the same fixture reads at each viewer's own local clock and day", () => {
  const auckland = render("Pacific/Auckland");
  const newYork = render("America/New_York");
  assert.match(auckland, /10:30\s?AM/, "Auckland reads its own clock");
  assert.match(newYork, /6:30\s?PM/, "New York reads its own clock");
  assert.doesNotMatch(auckland, /Pacific\/Auckland|America\/New_York/, "no zone name is shown");
  assert.doesNotMatch(newYork, /Pacific\/Auckland|America\/New_York/, "no zone name is shown");
  delete process.env.TZ;
});

test("only official facts are listed: played scores appear, byes do not", () => {
  const markup = render("UTC");
  assert.match(markup, />Final</, "a played fixture is marked Final");
  assert.match(markup, />2-1</, "a played fixture shows its recorded score");
  assert.match(markup, /Pitch 3/, "the venue is shown when one is set");
  assert.equal(
    (markup.match(/class="team-match-card"/g) ?? []).length,
    2,
    "exactly the two real fixtures are listed as match cards",
  );
  assert.equal((markup.match(/Open fixture/g) ?? []).length, 2, "each card opens its fixture");
  delete process.env.TZ;
});

test("an undated fixture is listed as a card, not only counted", () => {
  const withUndated = {
    ...detail,
    matches: [
      ...detail.matches,
      match({ id: "later", round: 2, position: 2, homeEntryId: "a", awayEntryId: "b" }),
    ],
  } as unknown as TournamentDetail;
  const markup = renderToStaticMarkup(
    React.createElement(TournamentMatchday, { detail: withUndated, onOpen: () => {} }),
  );
  assert.match(markup, /aria-label="Kick-off not set"/, "the undated section is present");
  assert.equal(
    (markup.match(/class="team-match-card"/g) ?? []).length,
    3,
    "the undated fixture is rendered as its own card with both teams",
  );
  assert.match(markup, /Atlas/);
  assert.match(markup, /Harbour/);
});
