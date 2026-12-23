import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const teamsPagePath = "packages/frontend/src/teams/TeamsPage.tsx";
const controlRoomPath = "packages/frontend/src/teams/CoachControlRoomPage.tsx";
const composerPath = "packages/frontend/src/teams/TeamChallengeComposer.tsx";

test("Team discovery Challenge carries the selected opponent into Coach Control Room", async () => {
  const [teamsPage, controlRoom] = await Promise.all([
    readFile(teamsPagePath, "utf8"),
    readFile(controlRoomPath, "utf8"),
  ]);

  assert.match(
    teamsPage,
    /\/teams\/control\?challengedTeamId=\$\{encodeURIComponent\(team\.id\)\}/,
  );
  assert.match(controlRoom, /useSearchParams/);
  assert.match(controlRoom, /get\("challengedTeamId"\)/);
  assert.match(controlRoom, /rows\.find\(\(candidate\) => candidate\.id !== challengedTeamId\)/);
});

test("Coach Control Room chooses opponents by Team identity, never by a typed database id", async () => {
  const [controlRoom, composer] = await Promise.all([
    readFile(controlRoomPath, "utf8"),
    readFile(composerPath, "utf8"),
  ]);

  assert.match(composer, /\{t\("opponentTeam"\)\}/);
  assert.match(composer, /<select[\s\S]*name="challengedTeamId"/);
  assert.match(controlRoom, /api\.teams\.publicList\(\{ limit: 100 \}\)/);
  assert.match(composer, /<option[\s\S]*value=\{candidate\.id\}[\s\S]*candidate\.name/);
  assert.doesNotMatch(composer, /Opponent Team ID/);
  assert.doesNotMatch(composer, /<input name="challengedTeamId"/);
});

test("An opponent handoff opens the challenge composer before the Team overview", async () => {
  const [controlRoom, detail] = await Promise.all([
    readFile(controlRoomPath, "utf8"),
    readFile("packages/frontend/src/teams/TeamDetailPage.tsx", "utf8"),
  ]);
  const handoff = controlRoom.slice(controlRoom.indexOf("if (challengedTeamId) {\n    return"));
  assert.ok(handoff.indexOf("{challengeFlow}") < handoff.indexOf("<TeamManagementHeader"));
  assert.match(controlRoom, /challengedTeamId \? "open" : "none"/);
  assert.match(controlRoom, /initialOpponentTeamId=\{challengedTeamId\}/);
  assert.match(controlRoom, /candidate\.id !== challengedTeamId/);
  assert.match(detail, /\/teams\/control\?challengedTeamId=\$\{encodeURIComponent\(team\.id\)\}/);
});
