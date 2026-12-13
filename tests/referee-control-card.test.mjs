import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

const card = source("packages/frontend/src/referee/RefereeControlCard.tsx");
const css = source("packages/frontend/src/referee/referee.css");

test("The referee card is presentational: it owns no data, requests or domain contracts", () => {
  assert.doesNotMatch(card, /fetch\(|useHoomaFrontend|createHoomaApi|transport/);
  assert.doesNotMatch(card, /@hooma\/contracts/);
});

test("Referee activation is optional and every control is inert until its command is supplied", () => {
  assert.match(card, /role="switch"/);
  assert.match(card, /aria-checked=\{refereeEnabled\}/);
  assert.match(card, /Optional\. Off means the result is recorded without live tools\./);
  for (const command of ["onToggleReferee", "onKickoff", "onRecordEvent", "onStartSecondHalf"]) {
    assert.match(card, new RegExp(`disabled=\\{!${command}`));
  }
  // Live tools appear only when the referee is on and the match is in the matching state.
  assert.match(card, /refereeEnabled && matchState === "LIVE"/);
  assert.match(card, /refereeEnabled && matchState === "READY"/);
});

test("The card uses Global Theme tokens and phone-sized touch targets", () => {
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/);
  assert.doesNotMatch(css, /rgba?\(/);
  assert.match(css, /min-height: 48px/);
  assert.match(css, /min-width: 0/);
  assert.match(css, /overflow-wrap: anywhere/);
});

test("Card events reuse the shared yellow card icon and a warning is not a card", () => {
  assert.match(card, /YellowCardIcon/);
  assert.doesNotMatch(card, /WARNING/);
});
