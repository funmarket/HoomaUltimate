import type { PrismaClient } from "@hooma/database";
import { endDueArenaChallenges } from "./arena-due.js";

/** An invitation nobody answered in time is over. */
export const expireDueArenaChallenges = (database: PrismaClient, now = new Date()) =>
  endDueArenaChallenges(database, now, { status: "PENDING", expiresAt: { lte: now } }, () => ({
    type: "ARENA_CHALLENGE_EXPIRED",
    data: { status: "EXPIRED" },
  }));
