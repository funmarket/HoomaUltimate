import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

const card = source("packages/frontend/src/officiating/RefereeBoardCard.tsx");
const panel = source("packages/frontend/src/officiating/RefereeBoardPanel.tsx");
const copy = source("packages/frontend/src/officiating/referee-period-timing.ts");

test("The Board card is presentational: no requests, transport or domain contracts", () => {
  for (const file of [card]) {
    assert.doesNotMatch(file, /fetch\(|useHoomaFrontend|createHoomaApi|transport/);
    assert.doesNotMatch(file, /@hooma\/contracts/);
  }
});

test("Each live control is disabled without its handler, so none is simulated", () => {
  assert.match(card, /disabled=\{pending \|\| !onRecordEvent\}/);
  assert.match(card, /disabled=\{pending\}\s+onClick=\{onEndStoppage\}/);
  assert.match(card, /onClick=\{onStartStoppage\}/);
});

test("The approved live controls are present: four events, stoppage, added time, period controls", () => {
  assert.match(
    card,
    /EVENT_ORDER: ReadonlyArray<RefereeEventKind> = \["GOAL", "FOUL", "CARD", "SUB"\]/,
  );
  assert.match(card, /REFEREE_EVENT_LABEL\[kind\]/);
  for (const [key, label] of Object.entries({
    added: "Added time",
    periods: "Period controls",
    endStop: "End stoppage",
    startStop: "Start stoppage",
    live: "LIVE MATCH",
    events: "Match events",
  })) {
    assert.ok(copy.includes(`${key}: "${label}"`), `${label} has English copy`);
    assert.ok(card.includes(`copy.${key}`), `${label} is rendered by the Board`);
  }
});

test("Pause and Resume sit beside Added time in the live control row", () => {
  const controls = card.slice(card.indexOf('className="referee-board-card__controls"'));
  assert.match(controls, /copy\.added[\s\S]*\{clockControl\}[\s\S]*copy\.periods/);
  assert.ok(
    card.indexOf('className="referee-board-card__timeline"') <
      card.indexOf('className="referee-board-card__controls"'),
  );
  assert.doesNotMatch(
    card.slice(0, card.indexOf('className="referee-board-card__controls"')),
    /\{clockControl\}/,
  );
});

test("TeamGame Board mount is stable across setup revisions and refreshes", () => {
  const page = source("packages/frontend/src/officiating/TeamGameRefereePage.tsx");
  assert.match(page, /<RefereeBoardPanel\s+api=\{boardApi\}/);
  assert.doesNotMatch(page, /<RefereeBoardPanel\s+key=\{/);
  assert.match(panel, /contextKey =/);
});

test("Inline and focused views preserve one account-and-fixture Board subtree", () => {
  assert.match(panel, /import \{ RefereeConsole \} from "\.\/RefereeConsole"/);
  assert.match(panel, /const inConsole = consoleAvailable && consoleContext === contextKey/);
  assert.match(panel, /<RefereeConsole key=\{contextKey\} focused=\{inConsole\}/);
  assert.doesNotMatch(panel, /return inConsole \?/);
  assert.match(card, /data-console-exit/);
});

test("The panel wires the Board card to the server handlers and no superseded card remains", () => {
  assert.match(panel, /<RefereeBoardCard/);
  assert.doesNotMatch(panel, /RefereeRoomCard|RefereeActivationCard/);
  assert.match(panel, /api\.recordEvent\(/);
  assert.match(panel, /command: "KICKOFF"/);
  assert.match(panel, /command: "START_SECOND_HALF"/);
});

test("The whistle and the official report seal use separate controls", () => {
  assert.match(panel, /command: "FULL_TIME"/);
  assert.match(copy, /final: "Final whistle"/);
  assert.match(panel, /\{copy.final\}/);
  assert.match(panel, /command: "SEAL_REPORT"/);
  assert.match(panel, /Seal Official Report/);
  assert.doesNotMatch(panel, /submitReport|confirmReport|returnReport/);
});

test("Resume remains visible while paused and calls the revision-checked RESUME command", () => {
  assert.match(card, /\{\(live \|\| paused\) && \(clockControl \|\|/);
  assert.match(panel, /command: paused \? "RESUME" : "PAUSE",\s*expectedRevision: revision/);
  assert.match(card, /\{clockControl\}/);
});

test("Organizer can appoint another HOOMA official through the canonical revision-checked API", () => {
  assert.match(
    panel,
    /api\.appoint\(tournamentId, matchId, \{\s*mode: username === initialDirectoryUsername \? "DIRECTORY" : "USERNAME",\s*username,\s*expectedRevision: revision,/,
  );
  assert.match(panel, /state\.enabled \?/);
  assert.ok(panel.includes('mode: "SELF"'));
  assert.ok(panel.includes("api.refereeDirectory(cursor, controller.signal)"));
  assert.ok(panel.includes('decision: "DECLINE"'));
  assert.ok(panel.includes("expectedRevision: revision"));
  assert.ok(panel.includes('decision: "ACCEPT"'));
});

test("Tournament fixture uses the Board's single clock and retains completed report access", () => {
  const fixture = source("packages/frontend/src/tournaments/TournamentFixture.tsx");
  assert.match(fixture, /running \|\| tournament.status === "COMPLETED"/);
  assert.match(fixture, /renderFixture=\{renderFixture\}/);
  assert.match(panel, /hideHero=\{Boolean\(renderFixture && !inConsole\)\}/);
  assert.match(panel, /state.viewer.canControl && !state.fixture.completed/);
});

test("Real Tournament team destinations require a resolved Team", () => {
  const fixture = source("packages/frontend/src/tournaments/TournamentFixture.tsx");
  assert.match(fixture, /entries.get\(match.homeEntryId\)\?\.team/);
  assert.match(fixture, /entries.get\(match.awayEntryId\)\?\.team/);
  assert.match(fixture, /onTeamClick=\{openTeam\}/);
});

test("a Discard refused Kick off that discards nothing says so visibly", () => {
  const panel = source("packages/frontend/src/officiating/RefereeBoardPanel.tsx");
  assert.match(panel, /discardRefusedKickoff\(\)\.then\(\(discarded\)/);
  assert.match(panel, /Nothing was discarded\./);
  assert.match(panel, /role="status"[\s\S]{0,80}\{discardNotice\}/);
});

test("TeamGame kickoff uses owner readiness and completed tracked fixtures retain the Board", () => {
  const page = source("packages/frontend/src/officiating/TeamGameRefereePage.tsx");
  assert.match(page, /state.status !== "CLOSED" \|\| \(state.ready.HOME && state.ready.AWAY\)/);
  assert.match(panel, /preparation=\{state.preparation\}/);
  const preparation = source("packages/frontend/src/officiating/RefereePreparation.tsx");
  assert.match(preparation, /disabled=\{busy \|\| !canStart\}/);
  const service = source("apps/api/src/modules/officiating/application/referee-board.service.ts");
  assert.match(service, /preMatchTeamRoster\?\.\(fixture.teamGameId, viewerUserId, now\)/);
});

test("Organizer setup is visible before kickoff and the live hero uses stadium artwork", () => {
  assert.ok(panel.includes('phase === "READY"'));
  assert.ok(panel.includes('"Change referee"'));
  assert.ok(panel.includes('"Assign referee"'));
  assert.match(panel, /state\.viewer\.canManage/);
  assert.match(panel, /phase === "READY" && \(state\.enabled \|\| state\.viewer\.canActivate\)/);
  const css = source("packages/frontend/src/officiating/referee-board-card.css");
  assert.match(css, /url\("\/teams\/lineup-stadium\.webp"\)/);
  assert.match(css, /--rb-accent: var\(--hooma-palette-accent\)/);
  assert.match(css, /--rb-accent: var\(--hooma-accent-on-artwork\)/);
  assert.match(css, /color: var\(--hooma-on-artwork\)/);
  assert.match(css, /font-family: var\(--hooma-sport-title-font/);
});

test("Tournament uses one broadcast projection for inline and focused scoreboards", () => {
  const fixture = source("packages/frontend/src/tournaments/TournamentFixture.tsx");
  const totals = source("packages/frontend/src/tournaments/TournamentTeamTotals.tsx");
  assert.match(fixture, /scoreboardSupplement=\{<TournamentBroadcastStats/);
  assert.match(fixture, /consoleScoreboardSupplement=\{<TournamentBroadcastStats/);
  assert.equal(fixture.match(/<TournamentTeamTotals\s/g)?.length, 1);
  assert.equal(totals.match(/useVisibleSportingRead\(load,/g)?.length, 1);
  assert.match(totals, /useVisibleSportingRead\(load, oncePerRevision, refreshKey\)/);
});

test("An authorized standalone spectator gets only the hero, not referee actions", () => {
  const viewerBranch = panel.slice(
    panel.indexOf("// Ordinary viewers"),
    panel.indexOf("const boardContent"),
  );
  assert.match(viewerBranch, /<RefereeBoardScoreboard/);
  assert.doesNotMatch(viewerBranch, /<RefereeBoardCard|onRecordEvent=|onStartStoppage=/);
});
