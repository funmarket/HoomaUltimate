import { Prisma, type PrismaClient } from "@hooma/database";
import type { WhistleBoardReaders } from "../application/whistle-board-readers.js";
import {
  boardContextKey,
  type BoardContext,
  type BoardPageCursor,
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
    private readonly owners: WhistleBoardReaders,
  ) {}

  async listActivity(
    userId: string,
    now: Date,
    through: Date,
    limit: number,
    types: WhistleContextType[],
    category?: BoardContext["category"],
    search?: string,
    cursor?: BoardPageCursor,
  ) {
    const staticTypes = types.filter((type) => type !== "USER_DIRECT" && type !== "GAMER_DIRECT");
    const [contexts, profileIds] = await Promise.all([
      this.describe(userId, staticTypes),
      types.includes("GAMER_DIRECT") ? this.owners.gamers.viewerProfileIds(userId) : [],
    ]);
    const scope = Array.from(contexts, ([key, descriptor]) => ({ key, descriptor }))
      .filter(
        ({ descriptor }) =>
          (!category || category === descriptor.category) &&
          (!search || descriptor.label.toLocaleLowerCase().includes(search)),
      )
      .map(({ key }) => JSON.parse(key) as [WhistleContextType, string]);

    const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const active = Prisma.sql`m."expiresAt" > ${now}
      AND m."createdAt" >= ${since} AND m."createdAt" <= ${through}`;
    const scoped = [];
    if (scope.length) {
      scoped.push(Prisma.sql`
        SELECT latest.* FROM jsonb_array_elements(${JSON.stringify(scope)}::jsonb) AS context(pair)
        CROSS JOIN LATERAL (
          SELECT m.* FROM "WhistleMetadata" m
          WHERE m."contextType" = (context.pair->>0)::"WhistleContextType"
            AND m."contextId" = context.pair->>1 AND ${active}
          ORDER BY m."createdAt" DESC, m."id" DESC LIMIT 1
        ) latest
      `);
    }
    if (types.includes("USER_DIRECT")) {
      scoped.push(Prisma.sql`
        WITH viewer_activity AS MATERIALIZED (
          SELECT m.* FROM "WhistleMetadata" m
          WHERE m."contextType" = 'USER_DIRECT' AND ${active}
            AND split_part(m."contextId", ':', 1) = ${userId}
          UNION ALL
          SELECT m.* FROM "WhistleMetadata" m
          WHERE m."contextType" = 'USER_DIRECT' AND ${active}
            AND split_part(m."contextId", ':', 2) = ${userId}
        )
        SELECT DISTINCT ON ("contextId") * FROM viewer_activity
        ORDER BY "contextId", "createdAt" DESC, "id" DESC
      `);
    }
    if (profileIds.length) {
      scoped.push(Prisma.sql`
        WITH viewer_activity AS MATERIALIZED (
          SELECT m.* FROM "WhistleMetadata" m
          WHERE m."contextType" = 'GAMER_DIRECT' AND ${active}
            AND split_part(m."contextId", ':', 2) IN (${Prisma.join(profileIds)})
          UNION ALL
          SELECT m.* FROM "WhistleMetadata" m
          WHERE m."contextType" = 'GAMER_DIRECT' AND ${active}
            AND split_part(m."contextId", ':', 3) IN (${Prisma.join(profileIds)})
        )
        SELECT DISTINCT ON ("contextId") * FROM viewer_activity
        ORDER BY "contextId", "createdAt" DESC, "id" DESC
      `);
    }
    if (!scoped.length) return { rows: [], contexts };
    const boundary = cursor
      ? Prisma.sql`WHERE (activity."createdAt", activity."id")
          ${cursor.resume ? Prisma.sql`<=` : Prisma.sql`<`}
          (${cursor.before.createdAt}, ${cursor.before.id})`
      : Prisma.empty;
    const rows = await this.db.$queryRaw<WhistleMetadataRecord[]>(Prisma.sql`
      SELECT activity.* FROM (${Prisma.join(
        scoped.map((query) => Prisma.sql`(${query})`),
        " UNION ALL ",
      )}) activity
      ${boundary}
      ORDER BY activity."createdAt" DESC, activity."id" DESC LIMIT ${limit}
    `);
    const pairs = rows.filter(
      (row) => row.contextType === "USER_DIRECT" || row.contextType === "GAMER_DIRECT",
    );
    for (const [key, descriptor] of await this.contexts(userId, pairs)) {
      if (!search || descriptor.label.toLocaleLowerCase().includes(search))
        contexts.set(key, descriptor);
    }
    return { rows, contexts };
  }

  olderActivity(
    now: Date,
    requests: readonly { row: WhistleMetadataRecord; before: WhistleListCursor }[],
    limit: number,
  ) {
    if (!requests.length) return Promise.resolve([]);
    const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const anchors = requests.map(({ row, before }) => [
      row.contextType,
      row.contextId,
      before.createdAt,
      before.id,
    ]);
    return this.db.$queryRaw<WhistleMetadataRecord[]>(Prisma.sql`
      SELECT older.*
      FROM jsonb_array_elements(${JSON.stringify(anchors)}::jsonb) AS context(anchor)
      CROSS JOIN LATERAL (
        SELECT m.* FROM "WhistleMetadata" m
        WHERE m."contextType" = (context.anchor->>0)::"WhistleContextType"
          AND m."contextId" = context.anchor->>1
          AND m."expiresAt" > ${now} AND m."createdAt" >= ${since}
          AND (m."createdAt", m."id") < ((context.anchor->>2)::timestamp, context.anchor->>3)
        ORDER BY m."createdAt" DESC, m."id" DESC LIMIT ${limit}
      ) older
      ORDER BY older."createdAt" DESC, older."id" DESC
    `);
  }

  contexts(userId: string, rows: readonly WhistleMetadataRecord[]) {
    return this.describe(userId, [...new Set(rows.map((row) => row.contextType))], rows);
  }

  private async describe(
    userId: string,
    types: WhistleContextType[],
    rows?: readonly WhistleMetadataRecord[],
  ) {
    const ids = (type: WhistleContextType) =>
      rows?.filter((row) => row.contextType === type).map((row) => row.contextId);
    const pairs = (ids("USER_DIRECT") ?? []).flatMap((pair) => {
      const [left = "", right = "", extra] = pair.split(":");
      if (!left || !right || left >= right || extra !== undefined) return [];
      const peer = left === userId ? right : right === userId ? left : null;
      return peer ? [{ pair, peer }] : [];
    });
    const [communities, athletes, events, users, gamers, legacy, seats, responses] =
      await Promise.all([
        types.includes("COMMUNITY")
          ? this.owners.communities.whistleContexts(userId, ids("COMMUNITY"))
          : [],
        types.includes("ATHLETES")
          ? this.owners.athletes.whistleContexts(userId, ids("ATHLETES"))
          : [],
        types.includes("EVENT")
          ? this.owners.events.whistleContexts(userId, ids("EVENT"), true)
          : [],
        pairs.length ? this.owners.users.whistlePeers(pairs.map(({ peer }) => peer)) : [],
        types.includes("GAMER_DIRECT")
          ? this.owners.gamers.eligiblePairs(userId, ids("GAMER_DIRECT") ?? [])
          : [],
        types.includes("RIDE") ? this.owners.rides.legacy(userId, ids("RIDE")) : [],
        types.includes("RIDE_PARTICIPATION")
          ? this.owners.rides.participation(userId, ids("RIDE_PARTICIPATION"))
          : [],
        types.includes("RIDE_REQUEST_RESPONSE")
          ? this.owners.rides.response(userId, ids("RIDE_REQUEST_RESPONSE"))
          : [],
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
    for (const event of events)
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
