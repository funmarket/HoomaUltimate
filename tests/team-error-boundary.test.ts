import assert from "node:assert/strict";
import test from "node:test";
import type { ErrorRequestHandler } from "express";
import { errorHandler } from "../apps/api/src/http/errors/error-handler.js";
import { TeamError } from "../apps/api/src/modules/teams/domain/team-error.js";

function createJsonResponse() {
  return {
    statusCode: 200,
    body: null as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
  } as Parameters<ErrorRequestHandler>[2] & { statusCode: number; body: unknown };
}

test("HTTP error handler maps TeamError to its status, code and message", () => {
  for (const [status, code, message] of [
    [404, "TEAM_GAME_NOT_FOUND", "Game not found"],
    [403, "TEAM_CAPABILITY_REQUIRED", "Team capability EDIT_TEAM required"],
    [
      409,
      "TEAM_CHALLENGE_COORDINATION_NOT_OPEN",
      "Challenge coordination opens only after acceptance",
    ],
  ] as const) {
    const response = createJsonResponse();
    errorHandler(new TeamError(status, code, message), {}, response, () => undefined);
    assert.equal(response.statusCode, status);
    assert.deepEqual(response.body, { error: { code, message } });
  }
});
