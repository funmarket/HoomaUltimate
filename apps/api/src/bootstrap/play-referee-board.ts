import type { PrismaClient } from "@hooma/database";
import type { EventService } from "../modules/events/application/event.service.js";
import { RefereeBoardService } from "../modules/officiating/application/referee-board.service.js";
import { RefereeInviteService } from "../modules/officiating/application/referee-invite.service.js";
import {
  PrismaRefereeBoardStore,
  prismaRefereeInviteReader,
} from "../modules/officiating/infrastructure/prisma-referee-board.store.js";
import { playRefereeFixturePort } from "../modules/officiating/infrastructure/prisma-play-referee-fixture.js";

import { adoptPlayOfficialResult } from "../modules/events/infrastructure/prisma-play-official-result.writer.js";
export function playRefereeBoard(database: PrismaClient, events?: EventService) {
  const store = new PrismaRefereeBoardStore(
    database,
    undefined,
    async (tx, input) => {
      if (input.context.type !== "PLAY" || input.shootout || input.advancement)
        throw new Error("Invalid Play result target");
      await adoptPlayOfficialResult(tx, {
        eventId: input.context.eventId,
        reportId: input.reportRef,
        officialUserId: input.recordedByUserId,
        homeScore: input.homeScore,
        awayScore: input.awayScore,
        facts: input.facts.map((fact) => ({ ...fact })),
      });
    },
    false,
    true,
  );
  return new RefereeBoardService(
    store,
    events ? playRefereeFixturePort(database, events) : { load: async () => null },
  );
}

export function playRefereeInvites(database: PrismaClient) {
  return new RefereeInviteService(
    new PrismaRefereeBoardStore(database, undefined, undefined, false, true),
    prismaRefereeInviteReader(database),
  );
}
