import { WhistleSendExpiredError } from "../domain/whistle-send-error.js";
import type { RideNotificationEligibility } from "./ride-notification-eligibility.js";
import { nextLocalMidnight } from "@hooma/domain/time";
import { MATCH_WHISTLE_MAX_GRAPHEMES } from "@hooma/domain/matchday";
import { randomUUID } from "node:crypto";
import {
  HOOMA_G_ENGLISH,
  hoomaGPresetSchema,
  type HoomaGPreset,
  type WhistleDraft,
  type WhistleBoardQuery,
  type WhistleNotificationAction,
} from "@hooma/contracts/whistle";
import { ordinaryWhistleScope, scopedWhistleUsage } from "../domain/ordinary-whistle-quota.js";
import { AppError } from "../../../http/errors/app-error.js";
import type { AthletesMemberContentAuthorizer } from "../../athletes/application/athletes-content-authorizer.js";
import type { CommunityMemberAuthorizer } from "../../communities/application/community-member.authorizer.js";
import type { EventMemberContentAuthorizer } from "../../events/application/event-member-content.authorizer.js";
import type { GamerDirectWhistleContextResolver } from "../../gamers/application/gamer-direct-whistle-context.resolver.js";
import type { CanonicalUserReader } from "../../identity/application/canonical-user.reader.js";
import { RideError } from "../../rides/domain/ride-error.js";
import type { TeamRoomWhistleAuthorizer } from "./team-room-whistle.authorizer.js";
import type { RideWhistleAccessAuthorizer } from "../../rides/application/ride-whistle-access.authorizer.js";
import type {
  WhistleContextType,
  WhistleListCursor,
  WhistleMetadataRecord,
  WhistleRepository,
} from "./whistle.repository.js";
import type { WhistleBoardService } from "./whistle-board.service.js";
import type { WhistleTransientStore } from "./whistle.store.js";

const DAILY_LIMIT = { PRIVATE: 11, GROUP: 33 } as const;
const LIST_PAGE_SIZE = 100;
// Match Whistle (TEAM_GAME) is a temporary match conversation, not a personal Whistle:
// longer messages and no personal daily quota. Burst protection is the shared whistle-write limiter.
const MATCH_MESSAGE_MAX_GRAPHEMES = MATCH_WHISTLE_MAX_GRAPHEMES;

function graphemeCount(value: string): number {
  const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  return Array.from(segmenter.segment(value)).length;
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

type ContextAuthorization = {
  readonly notificationRecipientUserId?: string;
  readonly notifyPublicParticipants?: boolean;
  readonly publicOwnerUserId?: string;
};

export type WhistleListItem = {
  id: string;
  authorUserId: string;
  body: string;
  hoomaG?: HoomaGPreset;
  createdAt: string;
  expiresAt: string;
  author: WhistleMetadataRecord["author"];
};

export type WhistleListResult = {
  serverNow: string;
  items: WhistleListItem[];
  remainingToday: number;
  dailyLimit: number;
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
    private readonly board?: WhistleBoardService,
    private readonly rideNotifications?: RideNotificationEligibility,
    private readonly deviceTimeZone: () => string | undefined = () => undefined,
    private readonly teamRooms?: TeamRoomWhistleAuthorizer,
  ) {}

  listBoard(userId: string, query: WhistleBoardQuery) {
    if (!this.board)
      throw new AppError(404, "WHISTLE_CONTEXT_UNAVAILABLE", "Whistle Board unavailable");
    return this.board.list(userId, query);
  }

  private async requireBoardActivity(userId: string, activityId: string) {
    const row = await this.repository.findActiveById(activityId, new Date());
    const descriptor = row && (await this.board?.resolve(userId, row));
    if (!row || !descriptor) {
      throw new AppError(404, "WHISTLE_CONTEXT_UNAVAILABLE", "Whistle conversation unavailable");
    }
    return { row, descriptor };
  }

  async listBoardConversation(userId: string, activityId: string, cursor?: string) {
    const { row, descriptor } = await this.requireBoardActivity(userId, activityId);
    if (row.contextType === "USER_DIRECT" || row.contextType === "GAMER_DIRECT")
      return this.listAuthorized(userId, row.contextType, row.contextId, cursor);
    // Contextual access remains under the domain's existing read boundary.
    return this.list(userId, row.contextType, row.contextId, cursor).then((result) => ({
      ...result,
      canReply: descriptor.canReply,
    }));
  }

  async createBoardWhistle(userId: string, activityId: string, body: WhistleDraft) {
    const { row, descriptor } = await this.requireBoardActivity(userId, activityId);
    if (!descriptor.canReply)
      throw new AppError(409, "WHISTLE_REPLY_UNAVAILABLE", "Whistle reply is unavailable");
    if (row.contextType === "USER_DIRECT" && descriptor.peerUsername) {
      const targetUserId = await this.users.findUserIdByUsername(descriptor.peerUsername);
      if (!targetUserId || [userId, targetUserId].sort().join(":") !== row.contextId)
        throw new AppError(404, "WHISTLE_CONTEXT_UNAVAILABLE", "Whistle conversation unavailable");
      return this.createAuthorized(userId, row.contextType, row.contextId, body, {
        recipientUserId: targetUserId,
      });
    }
    if (row.contextType === "GAMER_DIRECT" && descriptor.otherProfileId) {
      const verified = await this.gamers.resolveDirectWhistleContext(
        userId,
        descriptor.otherProfileId,
      );
      if (verified !== row.contextId)
        throw new AppError(404, "WHISTLE_CONTEXT_UNAVAILABLE", "Whistle conversation unavailable");
      return this.createAuthorized(userId, row.contextType, row.contextId, body);
    }
    return this.create(userId, row.contextType, row.contextId, body);
  }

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
    if (contextType === "TEAM") {
      if (!this.teamRooms) {
        throw new AppError(
          409,
          "WHISTLE_CONTEXT_NOT_ENABLED",
          "TEAM Whistle context is not enabled yet",
        );
      }
      // The Team Room is the only Whistle a Team Red suspends; the Teams policy owns the decision.
      await this.teamRooms.requireTeamRoomAccess(userId, contextId);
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
      return authorization.ownerUserId === userId
        ? { publicOwnerUserId: authorization.ownerUserId, notifyPublicParticipants: true }
        : {
            publicOwnerUserId: authorization.ownerUserId,
            notificationRecipientUserId: authorization.ownerUserId,
          };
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
      if (!this.rideNotifications) {
        throw new AppError(
          409,
          "WHISTLE_CONTEXT_NOT_ENABLED",
          "RIDE_REQUEST_RESPONSE Whistle context is not enabled yet",
        );
      }
      const selection = await this.rideNotifications.resolveLiveSelectedCounterpart(
        contextId,
        userId,
      );
      if (!selection)
        throw new RideError(
          "RIDE_REQUEST_RESPONSE_WHISTLE_FORBIDDEN",
          "Ride conversation unavailable",
        );
      return { notificationRecipientUserId: selection.counterpartUserId };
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
    rawBody: WhistleDraft,
    replyTo?: Parameters<WhistleService["resolveNotificationConversation"]>[1],
  ) {
    if (replyTo) {
      const action = await this.resolveNotificationConversation(userId, replyTo);
      if (!action || action.conversation.kind !== contextType || replyTo.contextId !== contextId)
        throw new AppError(404, "WHISTLE_CONTEXT_UNAVAILABLE", "Whistle conversation unavailable");
    }
    const authorization = await this.authorizeContext(userId, contextType, contextId, "post");
    return this.createAuthorized(
      userId,
      contextType,
      contextId,
      rawBody,
      authorization.notifyPublicParticipants
        ? { publicParticipants: true }
        : authorization.notificationRecipientUserId
          ? { recipientUserId: authorization.notificationRecipientUserId }
          : {},
    );
  }

  async listDirectGamer(userId: string, otherProfileId: string, cursor?: string) {
    const contextId = await this.gamers.resolveDirectWhistleContext(userId, otherProfileId);
    return this.listAuthorized(userId, "GAMER_DIRECT", contextId, cursor);
  }

  async createDirectGamer(userId: string, otherProfileId: string, rawBody: WhistleDraft) {
    const contextId = await this.gamers.resolveDirectWhistleContext(userId, otherProfileId);
    return this.createAuthorized(userId, "GAMER_DIRECT", contextId, rawBody);
  }

  async listDirectUser(userId: string, targetUsername: string, cursor?: string) {
    const directContext = await this.resolveDirectUserContext(userId, targetUsername);
    return this.listAuthorized(userId, "USER_DIRECT", directContext.contextId, cursor);
  }

  async createDirectUser(
    userId: string,
    targetUsername: string,
    rawBody: WhistleDraft,
    replyTo?: Parameters<WhistleService["resolveNotificationConversation"]>[1],
  ) {
    const directContext = await this.resolveDirectUserContext(userId, targetUsername);
    if (replyTo) {
      const action = await this.resolveNotificationConversation(userId, replyTo);
      if (
        action?.conversation.kind !== "USER_DIRECT" ||
        replyTo.contextId !== directContext.contextId ||
        replyTo.actorUserId !== directContext.targetUserId
      ) {
        throw new AppError(404, "WHISTLE_CONTEXT_UNAVAILABLE", "Whistle conversation unavailable");
      }
    }
    return this.createAuthorized(userId, "USER_DIRECT", directContext.contextId, rawBody, {
      recipientUserId: directContext.targetUserId,
    });
  }

  async resolveNotificationConversation(
    userId: string,
    notice: {
      whistleId: string;
      actorUserId: string;
      contextType: "USER_DIRECT" | "RIDE" | "RIDE_REQUEST_RESPONSE";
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
    } else if (notice.contextType === "RIDE") {
      try {
        const authorization = await this.authorizeContext(
          userId,
          "RIDE",
          message.contextId,
          "read",
        );
        if (
          message.authorUserId !== authorization.publicOwnerUserId &&
          authorization.publicOwnerUserId !== userId
        )
          return null;
      } catch (error) {
        if (error instanceof RideError && error.code === "RIDE_WHISTLE_FORBIDDEN") return null;
        throw error;
      }
      conversation = { kind: "RIDE", contextId: message.contextId };
    } else {
      const selection = await this.rideNotifications?.resolveLiveSelectedCounterpart(
        message.contextId,
        message.authorUserId,
      );
      if (selection?.counterpartUserId !== userId) return null;
      conversation = { kind: "RIDE_REQUEST_RESPONSE", contextId: message.contextId };
    }
    const bodies = await this.transientStore.getBodies([message.id]);
    if (!bodies.has(message.id) || message.expiresAt.getTime() <= Date.now()) return null;

    return { kind: "OPEN_WHISTLE", expiresAt: message.expiresAt.toISOString(), conversation };
  }

  async listNotificationConversation(
    userId: string,
    notice: Parameters<WhistleService["resolveNotificationConversation"]>[1],
    cursor?: string,
  ): Promise<WhistleListResult | null> {
    const action = await this.resolveNotificationConversation(userId, notice);
    if (!action) return null;
    return this.listAuthorized(userId, notice.contextType, notice.contextId, cursor);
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

  // Team routes authorize a live match window before calling these methods.
  // Newest page first on the wire cursor; items are returned oldest to newest within the page.
  async listMatchMessages(
    gameId: string,
    closesAt: Date,
    encodedCursor?: string,
  ): Promise<{ items: WhistleListItem[]; nextCursor: string | null }> {
    const now = new Date();
    if (now >= closesAt) return { items: [], nextCursor: null };
    const rows = await this.repository.listActive(
      "TEAM_GAME",
      gameId,
      now,
      LIST_PAGE_SIZE + 1,
      decodeListCursor(encodedCursor),
    );
    const pageRows = rows.slice(0, LIST_PAGE_SIZE);
    const items = await this.readMessages(pageRows);
    if (new Date() >= closesAt) return { items: [], nextCursor: null };
    return {
      items: items.reverse(),
      nextCursor:
        rows.length > LIST_PAGE_SIZE && pageRows.length
          ? encodeListCursor(pageRows[pageRows.length - 1]!)
          : null,
    };
  }

  async createMatchMessage(userId: string, gameId: string, rawBody: string, closesAt: Date) {
    const body = rawBody.trim();
    const graphemes = graphemeCount(body);
    if (graphemes < 1) throw new AppError(400, "WHISTLE_EMPTY", "Message cannot be empty");
    if (graphemes > MATCH_MESSAGE_MAX_GRAPHEMES) {
      throw new AppError(
        400,
        "WHISTLE_TOO_LONG",
        `Message is limited to ${MATCH_MESSAGE_MAX_GRAPHEMES} graphemes`,
      );
    }
    const createdAt = new Date();
    if (createdAt >= closesAt) {
      throw new AppError(409, "MATCH_WHISTLE_CLOSED", "Match Whistle has closed");
    }
    const id = randomUUID();
    const metadata = await this.persistBody(id, body, closesAt, () =>
      this.repository.createMatchMessage({
        id,
        authorUserId: userId,
        contextType: "TEAM_GAME",
        contextId: gameId,
        createdAt,
        expiresAt: closesAt,
      }),
    );
    return this.presentMessage(metadata, body);
  }

  // The Teams-owned schedule hook supplies the latest committed closing time.
  extendMatchMessages(gameId: string, closesAt: Date): Promise<void> {
    return this.repository.extendMatchMessages(gameId, closesAt, (ids) =>
      this.transientStore.extendBodies(ids, closesAt),
    );
  }

  private async readMessages(
    rows: WhistleMetadataRecord[],
    includePresets = false,
  ): Promise<WhistleListItem[]> {
    const ids = rows.map((row) => row.id);
    if (includePresets && this.transientStore.getMessages) {
      const messages = await this.transientStore.getMessages(ids);
      return rows.flatMap((row) => {
        const item = messages.get(row.id);
        return item ? [this.presentMessage(row, item.body, item.hoomaG)] : [];
      });
    }
    const bodies = await this.transientStore.getBodies(ids);
    return rows.flatMap((row) => {
      const body = bodies.get(row.id);
      return body === undefined ? [] : [this.presentMessage(row, body)];
    });
  }

  private presentMessage(
    row: WhistleMetadataRecord,
    body: string,
    hoomaG?: HoomaGPreset,
  ): WhistleListItem {
    return {
      id: row.id,
      authorUserId: row.authorUserId,
      body,
      ...(hoomaG && { hoomaG }),
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      author: row.author,
    };
  }

  private async listAuthorized(
    userId: string,
    contextType: WhistleContextType,
    contextId: string,
    encodedCursor?: string,
  ): Promise<WhistleListResult> {
    const now = new Date();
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
    const scope = ordinaryWhistleScope(contextType);
    const dailyLimit = DAILY_LIMIT[scope];
    const [items, quota] = await Promise.all([
      this.readMessages(pageRows, true),
      this.repository.quota(userId, now, this.deviceTimeZone()),
    ]);

    return {
      serverNow: now.toISOString(),
      items,
      dailyLimit,
      remainingToday: Math.max(0, dailyLimit - scopedWhistleUsage(quota, scope)),
      resetsAt: quota.resetsAt.toISOString(),
      nextCursor:
        hasMore && pageRows.length ? encodeListCursor(pageRows[pageRows.length - 1]!) : null,
    };
  }

  private async createAuthorized(
    userId: string,
    contextType: WhistleContextType,
    contextId: string,
    rawBody: WhistleDraft,
    notification: { readonly recipientUserId?: string; readonly publicParticipants?: boolean } = {},
  ) {
    const hoomaG =
      typeof rawBody === "string" ? undefined : hoomaGPresetSchema.parse(rawBody.hoomaG);
    const body =
      typeof rawBody === "string" ? rawBody.trim() : `⚽ ${HOOMA_G_ENGLISH[rawBody.hoomaG]}`;
    if (!hoomaG) {
      const graphemes = graphemeCount(body);
      if (graphemes < 1) throw new AppError(400, "WHISTLE_EMPTY", "Whistle cannot be empty");
      if (graphemes > 33)
        throw new AppError(400, "WHISTLE_TOO_LONG", "Whistle is limited to 33 graphemes");
    }
    const quotaScope = ordinaryWhistleScope(contextType);
    const dailyLimit = DAILY_LIMIT[quotaScope];

    const now = new Date();
    const quota = await this.repository.quota(userId, now, this.deviceTimeZone());
    const expiresAt = nextLocalMidnight(now, quota.timeZone);
    const id = randomUUID();

    const metadata = await this.persistBody(
      id,
      body,
      expiresAt,
      () =>
        this.repository.createWithDailyQuota({
          id,
          authorUserId: userId,
          contextType,
          contextId,
          createdAt: now,
          expiresAt,
          timeZone: quota.timeZone,
          dailyLimit,
          quotaScope,
          ...(notification.recipientUserId &&
          notification.recipientUserId !== userId &&
          (contextType === "RIDE" ||
            contextType === "USER_DIRECT" ||
            contextType === "RIDE_REQUEST_RESPONSE")
            ? { notificationRecipientUserId: notification.recipientUserId }
            : {}),
          ...(notification.publicParticipants && contextType === "RIDE"
            ? { notifyPublicParticipants: true }
            : {}),
        }),
      hoomaG,
    );
    // No fallible notification or quota I/O after the database commit.
    return {
      whistle: this.presentMessage(metadata, body, hoomaG),
      dailyLimit,
      remainingToday: Math.max(0, dailyLimit - metadata.quotaUsed),
      resetsAt: metadata.resetsAt.toISOString(),
    };
  }

  private async persistBody<T>(
    id: string,
    body: string,
    expiresAt: Date,
    commit: () => Promise<T | null>,
    hoomaG?: HoomaGPreset,
  ): Promise<T> {
    await this.transientStore.putBody(id, body, expiresAt, hoomaG);
    // A transaction error can have an ambiguous commit outcome. Never compensate
    // by deleting this body; unreferenced Redis bodies expire at their original expiry.
    let metadata: T | null;
    try {
      metadata = await commit();
    } catch (error) {
      if (!(error instanceof WhistleSendExpiredError)) throw error;
      // This typed refusal guarantees no metadata/quota/intent committed.
      await this.transientStore.deleteBody(id).catch(() => undefined);
      throw new AppError(409, error.code, error.message);
    }
    if (!metadata) {
      // A quota refusal is a confirmed non-commit, unlike a transaction error.
      await this.transientStore.deleteBody(id).catch(() => undefined);
      throw new AppError(429, "WHISTLE_DAILY_LIMIT", "Daily Whistle limit reached");
    }
    return metadata;
  }
}

export const WHISTLE_DAILY_LIMIT = DAILY_LIMIT;
