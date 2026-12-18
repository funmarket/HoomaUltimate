import type { PrismaClient } from "@hooma/database";
import type { EventService } from "../modules/events/application/event.service.js";
import { RefereeBoardService } from "../modules/officiating/application/referee-board.service.js";
import { PrismaRefereeBoardStore } from "../modules/officiating/infrastructure/prisma-referee-board.store.js";
import { playRefereeFixturePort } from "../modules/officiating/infrastructure/prisma-play-referee-fixture.js";

/** No Play result writer exists: the Board records only canonical Officiating facts. */
export function playRefereeBoard(database: PrismaClient, events?: EventService) {
  const store = new PrismaRefereeBoardStore(database, undefined, undefined, false, true);
  return new RefereeBoardService(
    store,
    events ? playRefereeFixturePort(database, events) : { load: async () => null },
  );
}
