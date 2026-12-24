import type { PrismaClient } from "@hooma/database";
import { PrismaRefereeHire } from "../modules/officiating/infrastructure/prisma-referee-hire.js";
import { RefereeBoardService } from "../modules/officiating/application/referee-board.service.js";
import { PrismaRefereeBoardStore } from "../modules/officiating/infrastructure/prisma-referee-board.store.js";
import { PrismaPrivateRefereeFixture } from "../modules/officiating/infrastructure/prisma-private-referee-fixture.js";
import { readPublicTeamIdentities } from "../modules/teams/infrastructure/prisma-team.repository.js";

/** Officiating is the private fixture owner, and its report is the sole score/result record. */
export function privateRefereeBoard(database: PrismaClient, now = () => new Date()) {
  const fixtures = new PrismaPrivateRefereeFixture(database, now, (tx, ids) =>
    readPublicTeamIdentities(tx, ids, { pinBadgeVersion: true }),
  );
  const store = new PrismaRefereeBoardStore(
    database,
    undefined,
    async (tx, input) => {
      if (
        input.context.type !== "PRIVATE" ||
        input.facts.length ||
        input.shootout ||
        input.advancement
      )
        throw new Error("Invalid private result target");
      // Owner lock and Board/report writes are in the same transaction. No registered-career or competition projection.
      const result = await tx.officiatingPrivateFixture.updateMany({
        where: {
          id: input.context.fixtureId,
          ownerUserId: input.recordedByUserId,
          completedAt: null,
        },
        data: { completedAt: now() },
      });
      if (result.count !== 1) throw new Error("Private fixture cannot be finalized");
    },
    true,
  );
  // This private owner has no external competition result writer or separate organizer confirmation.
  const service = new RefereeBoardService(store, fixtures, now, {
    enabled: true,
    results: null,
  });
  return { fixtures, service, store, hire: new PrismaRefereeHire(database) };
}
