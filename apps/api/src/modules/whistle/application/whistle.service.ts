import { randomUUID } from "node:crypto";
import type { WhistleNotificationAction } from "@hooma/contracts/whistle";
import { AppError } from "../../../http/errors/app-error.js";
import type { AthletesMemberContentAuthorizer } from "../../athletes/application/athletes-content-authorizer.js";
import type { CommunityMemberAuthorizer } from "../../communities/application/community-member.authorizer.js";
import type { EventMemberContentAuthorizer } from "../../events/application/event-member-content.authorizer.js";
import type { GamerDirectWhistleContextResolver } from "../../gamers/application/gamer-direct-whistle-context.resolver.js";
import type { CanonicalUserReader } from "../../identity/application/canonical-user.reader.js";
import { RideError } from "../../rides/domain/ride-error.js";
import type {
  RideRequestResponseWhistleAuthorizer,
  RideWhistleAccessAuthorizer,
} from "../../rides/application/ride-whistle-access.authorizer.js";
import type {
  WhistleContextType,
  WhistleListCursor,
  WhistleMetadataRecord,
  WhistleRepository,
} from "./whistle.repository.js";
import type { WhistleTransientStore } from "./whistle.store.js";

const DAILY_LIMIT = 11;
const LIST_PAGE_SIZE = 100;

function graphemeCount(value: string): number {
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  return Array.from(segmenter.segment(value)).length;
}

function dayKey(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function encodeListCursor(row: WhistleMetadataRecord): string {
  return Buffer.from(JSON.stringify([row.createdAt.toISOString(), row.id])).toString("base64url");
}

function decodeListCursor(value: string | undefined): WhistleListCursor | undefined {
  if (!value) return undefined;
  try {
    const decoded: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (
      !Array.isArray(decoded) ||
      decoded.length !== 2 ||
      typeof decoded[0] !== "string" ||
      typeof decoded[1] !== "string" ||
      !decoded[1]
    ) {
      throw new Error("invalid cursor payload");
    }
    const createdAt = new Date(decoded[0]);
    if (Number.isNaN(createdAt.valueOf())) throw new Error("invalid cursor timestamp");
    return { createdAt, id: decoded[1] };
  } catch {
    throw new AppError(400, "WHISTLE_CURSOR_INVALID", "Whistle history cursor is invalid");
  }
}

export function nextUtcMidnight(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

type ContextAuthorization = { readonly notificationRecipientUserId?: string };

export type WhistleListItem = {
  id: string;
  authorUserId: string;
  body: string;
  createdAt: string;
  expiresAt: string;
  author: WhistleMetadataRecord["author"];
};

export type WhistleListResult = {
  items: WhistleListItem[];
  remainingToday: number;
  resetsAt: string;
  nextCursor: string | null;
};

export class WhistleService {
  constructor(
    private readonly repository: WhistleRepository,
    private readonly transientStore: WhistleTransientStore,
    private readonly communities: CommunityMemberAuthorizer,
    private readonly events: EventMemberContentAuthorizer,
    private readonly gamers: GamerDirectWhistleContextResolver,
    private readonly users: CanonicalUserReader,
    private readonly athletes: AthletesMemberContentAuthorizer,
    private readonly rides?: RideWhistleAccessAuthorizer,
    private readonly rideResponses?: RideRequestResponseWhistleAuthorizer,
  ) {}

  private async authorizeContext(
    userId: string,
    contextType: WhistleContextType,
    contextId: string,
    action: "read" | "post",
  ): Promise<ContextAuthorization> {
    if (contextType === "COMMUNITY") {
      await this.communities.requireMember(contextId, userId);
      return {};
    }
    if (contextType === "EVENT") {
      await this.events.requireMemberContent(userId, contextId);
      return {};
    }
    if (contextType === "ATHLETES") {
      await this.athletes.requireMemberContent(userId, contextId);
      return {};
    }
    if (contextType === "RIDE") {
      if (!this.rides) {
        throw new AppError(
          409,
          "WHISTLE_CONTEXT_NOT_ENABLED",
          "RIDE Whistle context is not enabled yet",
        );
      }
      const authorization =
        action === "post"
          ? await this.rides.requireWhistlePost(userId, contextId)
          : await this.rides.requireWhistleRead(userId, contextId);
      return { notificationRecipientUserId: authorization.ownerUserId };
    }
    if (contextType === "RIDE_PARTICIPATION") {
      if (!this.rides) {
        throw new AppError(
          409,
          "WHISTLE_CONTEXT_NOT_ENABLED",
          "RIDE_PARTICIPATION Whistle context is not enabled yet",
        );
      }
      await this.rides.requireParticipationWhistle(userId, contextId);
      return {};
    }
    if (contextType === "RIDE_REQUEST_RESPONSE") {
      if (!this.rideResponses) {
        throw new AppError(
          409,
          "WHISTLE_CONTEXT_NOT_ENABLED",
          "RIDE_REQUEST_RESPONSE Whistle context is not enabled yet",
        );
      }
      await this.rideResponses.requireResponseWhistle(userId, contextId);
      return {};
    }
    throw new AppError(
      409,
      "WHISTLE_CONTEXT_NOT_ENABLED",
      `${contextType} Whistle context is not enabled yet`,
    );
  }

  async list(
    userId: string,
    contextType: WhistleContextType,
    contextId: string,
    cursor?: string,
  ): Promise<WhistleListResult> {
    await this.authorizeContext(userId, contextType, contextId, "read");
    return this.listAuthorized(userId, contextType, contextId, cursor);
  }

  async create(
    userId: string,
    contextType: WhistleContextType,
    contextId: string,
    rawBody: string,
  ) {
    const authorization = await this.authorizeContext(userId, contextType, contextId, "post");
    return this.createAuthorized(
      userId,
      contextType,
      contextId,
      rawBody,
      authorization.notificationRecipientUserId
        ? { recipientUserId: authorization.notificationRecipientUserId }
        : {},
    );
  }

  async listDirectGamer(userId: string, otherProfileId: string, cursor?: string) {
    const contextId = await this.gamers.resolveDirectWhistleContext(userId, otherProfileId);
    return this.listAuthorized(userId, "GAMER_DIRECT", contextId, cursor);
  }

  async createDirectGamer(userId: string, otherProfileId: string, rawBody: string) {
    const contextId = await this.gamers.resolveDirectWhistleContext(userId, otherProfileId);
    return this.createAuthorized(userId, "GAMER_DIRECT", contextId, rawBody);
  }

  async listDirectUser(userId: string, targetUsername: string, cursor?: string) {
    const directContext = await this.resolveDirectUserContext(userId, targetUsername);
    return this.listAuthorized(userId, "USER_DIRECT", directContext.contextId, cursor);
  }

  async createDirectUser(userId: string, targetUsername: string, rawBody: string) {
    const directContext = await this.resolveDirectUserContext(userId, targetUsername);
    return this.createAuthorized(userId, "USER_DIRECT", directContext.contextId, rawBody, {
      recipientUserId: directContext.targetUserId,
    });
  }

  async resolveNotificationConversation(
    userId: string,
    notice: {
      whistleId: string;
      actorUserId: string;
      contextType: "USER_DIRECT" | "RIDE";
      contextId: string;
    },
  ): Promise<WhistleNotificationAction | null> {
    const message = await this.repository.findActiveById(notice.whistleId, new Date());
    if (
      !message ||
      message.authorUserId !== notice.actorUserId ||
      message.authorUserId === userId ||
      message.contextType !== notice.contextType ||
      message.contextId !== notice.contextId
    )
      return null;

    let conversation: WhistleNotificationAction["conversation"];
    if (notice.contextType === "USER_DIRECT") {
      const username = message.author?.presentation?.username;
      if (!username) return null;
      const targetUserId = await this.users.findUserIdByUsername(username);
      if (
        targetUserId !== message.authorUserId ||
        [userId, targetUserId].sort().join(":") !== message.contextId
      )
        return null;
      conversation = { kind: "USER_DIRECT", username };
    } else {
      try {
        const authorization = await this.authorizeContext(
          userId,
          "RIDE",
          message.contextId,
          "read",
        );
        if (authorization.notificationRecipientUserId !== userId) return null;
      } catch (error) {
        if (error instanceof RideError && error.code === "RIDE_WHISTLE_FORBIDDEN") return null;
        throw error;
      }
      conversation = { kind: "RIDE", contextId: message.contextId };
    }
    const bodies = await this.transientStore.getBodies([message.id]);
    if (!bodies.has(message.id) || message.expiresAt.getTime() <= Date.now()) return null;

    return { kind: "OPEN_WHISTLE", expiresAt: message.expiresAt.toISOString(), conversation };
  }

  private async resolveDirectUserContext(
    userId: string,
    targetUsername: string,
  ): Promise<{ contextId: string; targetUserId: string }> {
    const targetUserId = await this.users.findUserIdByUsername(targetUsername);
    if (!targetUserId) {
      throw new AppError(404, "USER_NOT_FOUND", "User not found");
    }
    if (targetUserId === userId) {
      throw new AppError(400, "USER_WHISTLE_SELF_FORBIDDEN", "You cannot Whistle yourself");
    }
    return { contextId: [userId, targetUserId].sort().join(":"), targetUserId };
  }

  private async listAuthorized(
    userId: string,
    contextType: WhistleContextType,
    contextId: string,
    encodedCursor?: string,
  ): Promise<WhistleListResult> {
    const now = new Date();
    const resetsAt = nextUtcMidnight(now);
    const cursor = decodeListCursor(encodedCursor);
    const rows = await this.repository.listActive(
      contextType,
      contextId,
      now,
      LIST_PAGE_SIZE + 1,
      cursor,
    );
    const hasMore = rows.length > LIST_PAGE_SIZE;
    const pageRows = rows.slice(0, LIST_PAGE_SIZE);
    const [bodies, used] = await Promise.all([
      this.transientStore.getBodies(pageRows.map((row) => row.id)),
      this.repository.quotaUsed(userId, dayKey(now)),
    ]);

    return {
      items: pageRows.flatMap((row) => {
        const body = bodies.get(row.id);
        if (body === undefined) return [];
        return [
          {
            id: row.id,
            authorUserId: row.authorUserId,
            body,
            createdAt: row.createdAt.toISOString(),
            expiresAt: row.expiresAt.toISOString(),
            author: row.author,
          },
        ];
      }),
      remainingToday: Math.max(0, DAILY_LIMIT - used),
      resetsAt: resetsAt.toISOString(),
      nextCursor:
        hasMore && pageRows.length ? encodeListCursor(pageRows[pageRows.length - 1]!) : null,
    };
  }

  private async createAuthorized(
    userId: string,
    contextType: WhistleContextType,
    contextId: string,
    rawBody: string,
    notification: { readonly recipientUserId?: string } = {},
  ) {
    const body = rawBody.trim();
    const graphemes = graphemeCount(body);
    if (graphemes < 1) throw new AppError(400, "WHISTLE_EMPTY", "Whistle cannot be empty");
    if (graphemes > 33) {
      throw new AppError(400, "WHISTLE_TOO_LONG", "Whistle is limited to 33 graphemes");
    }

    const now = new Date();
    const expiresAt = nextUtcMidnight(now);
    const expiresInMilliseconds = expiresAt.getTime() - now.getTime();
    const id = randomUUID();

    await this.transientStore.putBody(id, body, expiresInMilliseconds);
    // A transaction error can have an ambiguous commit outcome. Never compensate
    // by deleting this body; unreferenced Redis bodies expire at the UTC boundary.
    const metadata = await this.repository.createWithDailyQuota({
      id,
      authorUserId: userId,
      contextType,
      contextId,
      createdAt: now,
      expiresAt,
      dayKey: dayKey(now),
      dailyLimit: DAILY_LIMIT,
      ...(notification.recipientUserId &&
      notification.recipientUserId !== userId &&
      (contextType === "RIDE" || contextType === "USER_DIRECT")
        ? { notificationRecipientUserId: notification.recipientUserId }
        : {}),
    });
    if (!metadata) {
      // A quota refusal is a confirmed non-commit, unlike a transaction error.
      await this.transientStore.deleteBody(id).catch(() => undefined);
      throw new AppError(429, "WHISTLE_DAILY_LIMIT", "Daily Whistle limit reached");
    }
    // No fallible notification or quota I/O after the database commit.
    return {
      whistle: {
        id: metadata.id,
        authorUserId: metadata.authorUserId,
        body,
        createdAt: metadata.createdAt.toISOString(),
        expiresAt: metadata.expiresAt.toISOString(),
        author: metadata.author,
      },
      remainingToday: Math.max(0, DAILY_LIMIT - metadata.quotaUsed),
      resetsAt: expiresAt.toISOString(),
    };
  }
}

export const WHISTLE_DAILY_LIMIT = DAILY_LIMIT;
