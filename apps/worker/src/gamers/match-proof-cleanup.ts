import {
  GAMER_MATCH_PROOF_CLEANUP_TOPIC,
  gamerMatchProofCleanupPayloadSchema,
} from "@hooma/contracts/gamers";
import type { PrismaClient } from "@hooma/database";
import { isGamerMatchProofObjectKey } from "@hooma/domain/gamers";
import type { ObjectStorage } from "@hooma/storage";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

/**
 * Removes a replaced or rejected match proof, but only while no submission references its key.
 * Keys are unique per attempt, so a referenced key is never one that a rejected attempt wrote.
 */
export function createGamerMatchProofCleanupHandler(
  database: PrismaClient,
  storage: ObjectStorage,
): OutboxHandler {
  return async (event) => {
    if (event.topic !== GAMER_MATCH_PROOF_CLEANUP_TOPIC)
      throw new Error("Unexpected Gamer match proof cleanup topic");
    const payload = gamerMatchProofCleanupPayloadSchema.parse(event.payload);
    if (!isGamerMatchProofObjectKey(payload.matchId, payload.objectKey))
      throw new Error("Gamer proof cleanup key is outside the match proof namespace");
    const referenced = await database.gamerMatchSubmission.findFirst({
      where: { proofObjectKey: payload.objectKey },
      select: { id: true },
    });
    if (!referenced) await storage.remove(payload.objectKey);
  };
}
