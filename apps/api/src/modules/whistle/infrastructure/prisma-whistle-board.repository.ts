import { Prisma, type PrismaClient } from "@hooma/database";
import type { PrismaCommunityRepository } from "../../communities/infrastructure/prisma-community.repository.js";
import type { PrismaAthletesRepository } from "../../athletes/infrastructure/prisma-athletes.repository.js";
import type { PrismaEventRepository } from "../../events/infrastructure/prisma-event.repository.js";
import type { PrismaCanonicalUserReader } from "../../identity/infrastructure/prisma-canonical-user.reader.js";
import type { PrismaUserNotificationRepository } from "../../notifications/infrastructure/prisma-user-notification.repository.js";
import type { PrismaGamerWhistleBoardReader } from "../../gamers/infrastructure/prisma-gamer-whistle-board.reader.js";
import type { PrismaRideWhistleBoardReader } from "../../rides/infrastructure/prisma-ride-whistle-board.reader.js";
import {
  boardContextKey,
  type BoardContext,
  type WhistleBoardReadRepository,
} from "../application/whistle-board.service.js";
import type {
  WhistleContextType,
  WhistleListCursor,
  WhistleMetadataRecord,
} from "../application/whistle.repository.js";

export class PrismaWhistleBoardRepository implements WhistleBoardReadRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly owners: {
      readonly communities: Pick<PrismaCommunityRepository, "whistleContexts">;
      readonly athletes: Pick<PrismaAthletesRepository, "whistleContexts">;
      readonly events: Pick<PrismaEventRepository, "whistleContexts">;
      readonly users: Pick<PrismaCanonicalUserReader, "whistlePeers">;
      readonly notifications: Pick<PrismaUserNotificationRepository, "countUnreadWhistleNotices">;
      readonly gamers: PrismaGamerWhistleBoardReader;
      readonly rides: PrismaRideWhistleBoardReader;
    },
  ) {}

  listActivity(
    userId: string,
    now: Date,
    limit: number,
    types: WhistleContextType[],
    before?: WhistleListCursor,
  ) {
    const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    return this.db.$queryRaw<WhistleMetadataRecord[]>(Prisma.sql`
      SELECT * FROM (
        SELECT DISTINCT ON ("contextType", "contextId")
          "id", "contextType", "contextId", "authorUserId", "createdAt", "expiresAt"
        FROM "WhistleMetadata"
        WHERE "expiresAt" > ${now} AND "createdAt" >= ${since}
          AND "contextType"::text IN (${Prisma.join(types)})
          AND ("contextType" <> 'USER_DIRECT' OR split_part("contextId", ':', 1) = ${userId}
            OR split_part("contextId", ':', 2) = ${userId})
        ORDER BY "contextType", "contextId", "createdAt" DESC, "id" DESC
      ) activity
      ${before ? Prisma.sql`WHERE ("createdAt", "id") < (${before.createdAt}, ${before.id})` : Prisma.empty}
      ORDER BY "createdAt" DESC, "id" DESC LIMIT ${limit}
    `);
  }

  async contexts(userId: string, rows: readonly WhistleMetadataRecord[]) {
    const ids = (type: WhistleContextType) =>
      rows.filter((row) => row.contextType === type).map((row) => row.contextId);
    const pairs = ids("USER_DIRECT").flatMap((pair) => {
      const [left = "", right = "", extra] = pair.split(":");
      if (!left || !right || left >= right || extra !== undefined) return [];
      const peer = left === userId ? right : right === userId ? left : null;
      return peer ? [{ pair, peer }] : [];
    });
    const [communities, athletes, events, users, gamers, legacy, seats, responses] =
      await Promise.all([
        this.owners.communities.whistleContexts(userId, ids("COMMUNITY")),
        this.owners.athletes.whistleContexts(userId, ids("ATHLETES")),
        this.owners.events.whistleContexts(userId, ids("EVENT")),
        this.owners.users.whistlePeers(pairs.map(({ peer }) => peer)),
        this.owners.gamers.eligiblePairs(userId, ids("GAMER_DIRECT")),
        this.owners.rides.legacy(userId, ids("RIDE")),
        this.owners.rides.participation(userId, ids("RIDE_PARTICIPATION")),
        this.owners.rides.response(userId, ids("RIDE_REQUEST_RESPONSE")),
      ]);
    const result = new Map<string, BoardContext>();
    const put = (contextType: WhistleContextType, contextId: string, context: BoardContext) =>
      result.set(boardContextKey({ contextType, contextId }), context);
    for (const { community } of communities)
      put("COMMUNITY", community.id, {
        category: "community",
        label: community.name,
        canReply: true,
      });
    for (const { athletesCommunity } of athletes)
      put("ATHLETES", athletesCommunity.id, {
        category: "athletes",
        label: athletesCommunity.name,
        canReply: true,
      });
    for (const event of events.filter((event) => event.status === "PUBLISHED"))
      put("EVENT", event.id, {
        category: event.type === "PLAY" ? "play" : "watch",
        label: event.title,
        canReply: true,
      });
    const userById = new Map(users.map((user) => [user.userId, user]));
    for (const { pair, peer } of pairs) {
      const user = userById.get(peer);
      if (user)
        put("USER_DIRECT", pair, {
          category: "direct",
          label: user.displayName,
          peerUsername: user.username,
          canReply: true,
        });
    }
    for (const gamer of gamers)
      put("GAMER_DIRECT", gamer.pair, {
        category: "gamer",
        label: gamer.handle,
        otherProfileId: gamer.id,
        canReply: true,
      });
    for (const request of legacy)
      put("RIDE", request.id, {
        category: "drive",
        label: "Ride request",
        canReply: request.requesterUserId !== userId,
      });
    for (const seat of seats)
      put("RIDE_PARTICIPATION", seat.id, {
        category: "drive",
        label: "Private Ride coordination",
        canReply: true,
      });
    for (const response of responses)
      put("RIDE_REQUEST_RESPONSE", response.id, {
        category: "drive",
        label: "Selected driver coordination",
        canReply: true,
      });
    return result;
  }

  async unreadNotices(userId: string, rows: readonly WhistleMetadataRecord[]) {
    const result = await this.owners.notifications.countUnreadWhistleNotices(
      userId,
      rows.flatMap((row) =>
        row.contextType === "USER_DIRECT" || row.contextType === "RIDE"
          ? [{ contextType: row.contextType, contextId: row.contextId }]
          : [],
      ),
    );
    return new Map(
      result.map((row) => [JSON.stringify([row.contextType, row.contextId]), row._count._all]),
    );
  }
}
