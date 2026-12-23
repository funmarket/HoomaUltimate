import assert from "node:assert/strict";
import test from "node:test";
import { createPlayApi } from "../packages/frontend/src/events/play-api.ts";

const refused = (status: number, code: string) =>
  Response.json({ error: { code, message: code } }, { status });

function clientAnswering(member: Response, guest: Response) {
  const paths: string[] = [];
  globalThis.fetch = async (input) => {
    const path = new URL(String(input)).pathname;
    paths.push(path);
    return (path.startsWith("/api/public/") ? guest : member).clone();
  };
  return { api: createPlayApi({ baseUrl: "http://localhost" }), paths };
}

test("a visitor reads the public match; a member never touches the public route", async () => {
  const open = { id: "m1" };
  const visitor = clientAnswering(refused(401, "AUTH_REQUIRED"), Response.json(open));
  assert.deepEqual(await visitor.api.matchDetail("m1"), open);
  const member = clientAnswering(Response.json(open), refused(500, "UNEXPECTED"));
  await member.api.matchDetail("m1");
  assert.deepEqual(member.paths, ["/api/v1/play/matches/m1"]);
});

test("a match that is not open asks an invited visitor to sign in", async () => {
  const { api } = clientAnswering(refused(401, "AUTH_REQUIRED"), refused(404, "EVENT_NOT_FOUND"));
  await assert.rejects(api.matchDetail("m1"), { code: "AUTH_REQUIRED" });
});

test("an invalid or disabled account is not downgraded to a visitor", async () => {
  const { api, paths } = clientAnswering(refused(403, "ACCOUNT_BANNED"), Response.json({}));
  await assert.rejects(api.openMatches(), { code: "ACCOUNT_BANNED" });
  assert.equal(paths.length, 1);
});
