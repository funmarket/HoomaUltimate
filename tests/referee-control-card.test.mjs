import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

const room = source("packages/frontend/src/referee/RefereeRoomCard.tsx");
const activation = source("packages/frontend/src/referee/RefereeActivationCard.tsx");
const icons = source("packages/frontend/src/referee/RefereeEventIcons.tsx");
const css = source("packages/frontend/src/referee/referee.css");

test("Both referee surfaces are presentational: no data, requests or domain contracts", () => {
  for (const file of [room, activation, icons]) {
    assert.doesNotMatch(file, /fetch\(|useHoomaFrontend|createHoomaApi|transport/);
    assert.doesNotMatch(file, /@hooma\/contracts/);
  }
});

test("Activation and assignment live on the organizer card, never in the live room", () => {
  assert.match(activation, /role="switch"/);
  assert.match(activation, /aria-checked=\{enabled\}/);
  assert.match(activation, /disabled=\{!canManage \|\| !onToggle/);
  assert.match(activation, /\{canManage \? \(/);
  assert.doesNotMatch(room, /role="switch"|onToggle|onChangeReferee|Change referee|Assign referee/);
});

test("Every live command stays inert until the owning domain supplies it", () => {
  for (const command of [
    "onKickoff",
    "onStartSecondHalf",
    "onRecordEvent",
    "onEndStoppage",
    "onOpenAddedTime",
    "onOpenPeriodControls",
  ]) {
    assert.match(room, new RegExp(`disabled=\\{!${command}`));
  }
  assert.match(room, /matchState === "LIVE"/);
});

test("The room reproduces the approved hierarchy with the shared crest and one icon set", () => {
  assert.match(room, /Stoppage stopwatch/);
  assert.match(room, /Match clock keeps running\./);
  assert.match(room, /End stoppage ›/);
  assert.match(room, /TeamBadge/);
  assert.match(room, /Added time/);
  assert.match(room, /Period controls/);
  for (const kind of ["GOAL", "FOUL", "CARD", "SUB"]) assert.match(icons, new RegExp(kind));
  assert.match(icons, /YellowCardIcon/);
  assert.match(room, /hooma-outline-control hooma-action hooma-outline-control--primary/);
});

test("Styling uses only shared tokens, the 12px floor and the 48px control size", () => {
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/);
  assert.doesNotMatch(css, /rgba?\(/);
  assert.doesNotMatch(css, /font-size:\s*(?:[0-9]|1[01])(?:\.\d+)?px/);
  assert.match(css, /--hooma-ui-control-min-height/);
  assert.match(css, /--hooma-ui-readable-min/);
  assert.match(css, /var\(--hooma-font-sporting, inherit\)/);
  assert.doesNotMatch(css, /font-family:\s*["']?(Saira|Source)/i);
});
