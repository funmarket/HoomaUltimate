import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const controlRoomPath = "packages/frontend/src/teams/CoachControlRoomPage.tsx";
const lineupPagePath = "packages/frontend/src/teams/TeamLineupPage.tsx";
const lineupManagerPath = "packages/frontend/src/teams/TeamLineupManager.tsx";
const frontendApiPath = "packages/frontend/src/teams/api.ts";
const routerPath = "apps/web/src/app/router/HoomaRouter.tsx";

test("Coach Control Room is Team management, not global Admin", async () => {
  const page = await readFile(controlRoomPath, "utf8");
  assert.match(page, /Coach Control Room/);
  assert.doesNotMatch(page, /Admin Dashboard|Platform Admin/);
  for (const capability of [
    "EDIT_TEAM",
    "MANAGE_ROSTER",
    "MANAGE_LINEUP",
    "CREATE_CHALLENGE",
    "RESPOND_TO_CHALLENGE",
    "MANAGE_TEAM_EVENTS",
  ])
    assert.match(page, new RegExp(capability));
});

test("Team lineup builder is a dedicated Team-scoped page, not embedded in Coach Control Room", async () => {
  const controlRoom = await readFile(controlRoomPath, "utf8");
  const lineupPage = await readFile(lineupPagePath, "utf8");
  const router = await readFile(routerPath, "utf8");

  assert.doesNotMatch(controlRoom, /import \{ TeamLineupManager \}/);
  assert.doesNotMatch(controlRoom, /<TeamLineupManager/);
  assert.match(controlRoom, /href=\{`\/teams\/\$\{team\.id\}\/lineup`\}/);
  assert.match(controlRoom, /Open builder/);
  assert.match(lineupPage, /<TeamLineupManager key=\{team\.id\}/);
  assert.match(lineupPage, /TEAM HQ · LINEUP CONTROL/);
  assert.match(router, /path="\/teams\/:teamId\/lineup"/);
  assert.match(router, /<TeamLineupPage teamId=\{requiredParam\("teamId", teamId\)\}/);
});

test("Coach Control Room and lineup page consume protected shared Team APIs rather than duplicating state", async () => {
  const client = await readFile(frontendApiPath, "utf8");
  for (const path of [
    "/api/v1/teams/managed",
    "/api/v1/teams/challenges/incoming",
    "/api/v1/teams/challenges/outgoing",
    "/assistants",
    "/lineups/current",
  ])
    assert.match(client, new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(client, /@hooma\/database|@prisma\/client/);
});

test("Team lineup separates Formation from match format and offers standard plus custom Formation", async () => {
  const manager = await readFile(lineupManagerPath, "utf8");
  const contracts = await readFile("packages/contracts/src/index.ts", "utf8");
  const schema = await readFile("packages/database/prisma/schema.prisma", "utf8");
  const repository = await readFile(
    "apps/api/src/modules/teams/infrastructure/prisma-team.repository.ts",
    "utf8",
  );

  for (const formation of ["4-3-3", "4-4-2", "4-2-3-1", "3-5-2", "3-4-3"]) {
    assert.match(contracts, new RegExp(formation.replaceAll("-", "\\-")));
  }
  assert.match(manager, /Custom formation/);
  assert.match(manager, /Match size/);
  assert.match(contracts, /formation: teamFormationSchema/);
  assert.match(contracts, /matchFormat: footballFormatSchema/);
  assert.match(contracts, /FOOTBALL_FORMAT_PLAYER_COUNTS/);
  const teamLineupModel = schema.match(/model TeamLineup \{[\s\S]*?\n\}/)?.[0] ?? "";
  assert.match(teamLineupModel, /formation\s+String/);
  assert.match(teamLineupModel, /matchFormat\s+FootballFormat/);
  assert.doesNotMatch(teamLineupModel, /\n\s+format\s+FootballFormat/);
  assert.match(repository, /formation: input\.formation/);
  assert.match(repository, /matchFormat: input\.matchFormat/);
});

test("Team lineup management uses TeamPlayer identity and resumable current state", async () => {
  const manager = await readFile(lineupManagerPath, "utf8");
  const lineupPage = await readFile(lineupPagePath, "utf8");
  const schema = await readFile("packages/database/prisma/schema.prisma", "utf8");

  assert.match(manager, /api\s*\.\s*currentLineup\(team\.id\)/);
  assert.match(manager, /api\s*\.\s*saveCurrentLineup\(team\.id, input\)/);
  assert.match(manager, /\[api, team\.id, team\.name, loadAttempt\]/);
  assert.match(manager, /let active = true/);
  assert.match(manager, /if \(!active\) return/);
  assert.match(manager, /teamPlayerId/);
  assert.match(lineupPage, /teamId/);
  assert.match(lineupPage, /key=\{team\.id\}/);
  assert.match(schema, /model TeamLineup[\s\S]*isCurrent\s+Boolean/);
  assert.match(schema, /model TeamLineupSlot[\s\S]*teamPlayerId\s+String\?/);
});

test("every Team player is backed by a HOOMA User without global user uniqueness", async () => {
  const contracts = await readFile("packages/contracts/src/index.ts", "utf8");
  const schema = await readFile("packages/database/prisma/schema.prisma", "utf8");
  assert.match(contracts, /teamPlayerSchema = z\.object\(\{ userId: z\.string\(\)\.min\(1\) \}\)/);
  const teamPlayer = schema.match(/model TeamPlayer \{[\s\S]*?\n\}/)?.[0] ?? "";
  assert.match(teamPlayer, /userId\s+String/);
  assert.doesNotMatch(teamPlayer, /userId\s+String\s+@unique/);
  assert.match(teamPlayer, /@@unique\(\[teamId, userId\]\)/);
});
