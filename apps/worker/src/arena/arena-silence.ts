import type { PrismaClient } from "@hooma/database";
import { endDueArenaChallenges, noResult } from "./arena-due.js";

/** A score nobody confirmed, or a refused one nobody settled live, is no result. */
export const endSilentArenaChallenges = (database: PrismaClient, now = new Date()) =>
  endDueArenaChallenges(
    database,
    now,
    { status: { in: ["RESULT_PENDING", "DISPUTED"] }, resultDueAt: { lte: now } },
    () => ({ ...noResult, data: { ...noResult.data, settleAt: null, settleByUserId: null } }),
  );
