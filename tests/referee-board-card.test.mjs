import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

const card = source("packages/frontend/src/officiating/RefereeBoardCard.tsx");
const panel = source("packages/frontend/src/officiating/RefereeBoardPanel.tsx");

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
  for (const label of ["Added time", "Period controls", "End stoppage", "Start stoppage"]) {
    assert.ok(card.includes(label), `${label} is rendered`);
  }
  assert.match(card, /LIVE MATCH/);
  assert.match(card, /Match events/);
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
  assert.match(panel, /Final whistle/);
  assert.match(panel, /command: "SEAL_REPORT"/);
  assert.match(panel, /Seal Official Report/);
  assert.doesNotMatch(panel, /submitReport|confirmReport|returnReport/);
});
