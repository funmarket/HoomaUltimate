import { t } from "./helpers/english-teams.js";
import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import type { TournamentDetail, TournamentMatch } from "@hooma/contracts/tournaments";
import {
  drawnLayout,
  matchTitle,
  shootoutOf,
  type Entries,
} from "../packages/frontend/src/tournaments/tournament-bracket.ts";
import { registerHooks } from "node:module";

// The built components import their stylesheet; a stylesheet has no behaviour under test.
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
const { RoundCard } = await import("../packages/frontend/dist/tournaments/TournamentBracket.js");
const { BracketNode } =
  await import("../packages/frontend/dist/tournaments/TournamentFullBracket.js");

type Entry = TournamentDetail["entries"][number];

const entry = (id: string, name: string): Entry => ({
  id,
  team: { id: `team-${id}`, name, badgeUrl: null },
  status: "ACCEPTED",
  seed: null,
  createdAt: "2026-12-01T10:00:00.000Z",
  canWithdraw: false,
  canCoach: false,
});
const entries: Entries = new Map([
  ["a", entry("a", "Hammam Sousse")],
  ["b", entry("b", "Monastir Falcons")],
]);

// Semifinal 1 ended 1-1; Monastir Falcons (away) won the shootout 4-3.
const shootoutMatch: TournamentMatch = {
  id: "m-1-1",
  round: 1,
  position: 1,
  homeEntryId: "a",
  awayEntryId: "b",
  scheduledAt: null,
  venueLabel: null,
  homeScore: 1,
  awayScore: 1,
  homePenalties: 3,
  awayPenalties: 4,
  winnerEntryId: "b",
  completedAt: "2026-12-10T10:00:00.000Z",
  resultRevisions: 0,
};

test("an empty draw has no diagram, so the page can show the registration status", () => {
  assert.equal(drawnLayout([]), null);
  assert.ok(drawnLayout([shootoutMatch]));
});

test("fixtures are titled by round and position", () => {
  assert.equal(matchTitle(t, shootoutMatch, 2), "Semifinal 1");
  assert.equal(matchTitle(t, { ...shootoutMatch, round: 2 }, 2), "Final");
  assert.equal(matchTitle(t, shootoutMatch, 3), "Quarterfinal 1");
});

test("the shootout is home-away and names the official winner", () => {
  const result = shootoutOf(t, shootoutMatch, entries);
  assert.equal(result?.score, "Pens 3–4");
  assert.equal(result?.statement, "Monastir Falcons won 4-3 on penalties");
  assert.equal(shootoutOf(t, { ...shootoutMatch, homePenalties: null }, entries), null);
});

test("the full-bracket node states the shootout and marks the winner without colour", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(BracketNode, {
        match: shootoutMatch,
        tournamentId: "t1",
        entries,
        totalRounds: 2,
        round: 1,
        style: { left: 0, top: 0 },
        onOpen: () => undefined,
      }),
    ),
  );
  assert.match(html, /Semifinal 1/);
  assert.match(html, /Pens 3–4/);
  assert.match(html, /Monastir Falcons won 4-3 on penalties/);
  assert.match(html, /role="img" aria-label="Winner"/);
  assert.equal((html.match(/aria-label="Winner"/g) ?? []).length, 1);
  assert.doesNotMatch(html, /\(3\)|\(4\)/);
});

test("the round card states the same shootout and winner", () => {
  const detail = { entries: [...entries.values()], matches: [shootoutMatch], timezone: "UTC" };
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(RoundCard, {
        match: shootoutMatch,
        detail: detail as unknown as TournamentDetail,
        entries,
        totalRounds: 2,
        href: "/tournaments/t1/matches/m-1-1",
      }),
    ),
  );
  assert.match(html, /Monastir Falcons won 4-3 on penalties/);
});
