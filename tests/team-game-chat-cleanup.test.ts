import assert from "node:assert/strict";
import test from "node:test";
import { cleanupExpiredTeamGameChat } from "../apps/worker/src/teams/team-game-chat-cleanup.js";

test("Match Whistle cleanup deletes only expired messages and closed rooms", async () => {
  const calls: Array<{ model: string; where: unknown }> = [];
  const database = {
    teamGameChatMessage: {
      deleteMany: async (args: { where: unknown }) => {
        calls.push({ model: "message", where: args.where });
        return { count: 3 };
      },
    },
    teamGameChatRoom: {
      deleteMany: async (args: { where: unknown }) => {
        calls.push({ model: "room", where: args.where });
        return { count: 1 };
      },
    },
  } as unknown as Parameters<typeof cleanupExpiredTeamGameChat>[0];
  const now = new Date("2026-12-10T12:00:00Z");
  assert.deepEqual(await cleanupExpiredTeamGameChat(database, now), {
    deletedMessages: 3,
    deletedRooms: 1,
  });
  assert.deepEqual(calls, [
    { model: "message", where: { expiresAt: { lte: now } } },
    { model: "room", where: { closesAt: { lte: now } } },
  ]);
});
