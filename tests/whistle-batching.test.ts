import { WhistleSendExpiredError } from "../apps/api/src/modules/whistle/domain/whistle-send-error.js";
import { nextLocalMidnight } from "@hooma/domain/time";
import assert from "node:assert/strict";
import test from "node:test";
import type { AthletesService } from "../apps/api/src/modules/athletes/application/athletes.service.js";
import type { CommunityMemberAuthorizer } from "../apps/api/src/modules/communities/application/community-member.authorizer.js";
import type { EventMemberContentAuthorizer } from "../apps/api/src/modules/events/application/event-member-content.authorizer.js";
import type { GamerDirectWhistleContextResolver } from "../apps/api/src/modules/gamers/application/gamer-direct-whistle-context.resolver.js";
import type { CanonicalUserReader } from "../apps/api/src/modules/identity/application/canonical-user.reader.js";
import type { RideWhistleAccessAuthorizer } from "../apps/api/src/modules/rides/trip/application/ride-whistle-access.authorizer.js";
import type {
  WhistleMetadataRecord,
  WhistleRepository,
} from "../apps/api/src/modules/whistle/application/whistle.repository.js";
import { WhistleService } from "../apps/api/src/modules/whistle/application/whistle.service.js";
import type { WhistleTransientStore } from "../apps/api/src/modules/whistle/application/whistle.store.js";

function metadata(id: string): WhistleMetadataRecord {
  return {
    id,
    authorUserId: `author-${id}`,
    contextType: "COMMUNITY",
    contextId: "community-1",
    createdAt: new Date("2026-08-25T12:00:00.000Z"),
    expiresAt: new Date("2026-08-26T00:00:00.000Z"),
  };
}

function repositoryStub(overrides: Partial<WhistleRepository> = {}): WhistleRepository {
  return {
    async createWithDailyQuota() {
      throw new Error("not used");
    },
    async createMatchMessage() {
      throw new Error("not used");
    },
    async extendMatchMessages() {},
    async findActiveById() {
      return null;
    },
    async quota(_userId, now) {
      return { used: 3, resetsAt: nextLocalMidnight(now, "UTC"), timeZone: "UTC" };
    },
    async listActive() {
      return [];
    },
    ...overrides,
  };
}

function storeStub(overrides: Partial<WhistleTransientStore> = {}): WhistleTransientStore {
  return {
    async putBody() {},
    async getBodies() {
      return new Map();
    },
    async extendBodies() {
      return [];
    },
    async deleteBody() {},
    ...overrides,
  };
}

function serviceWith(options: {
  repository?: Partial<WhistleRepository>;
  store?: Partial<WhistleTransientStore>;
  communities?: Partial<CommunityMemberAuthorizer>;
  events?: Partial<EventMemberContentAuthorizer>;
  gamers?: Partial<GamerDirectWhistleContextResolver>;
  users?: Partial<CanonicalUserReader>;
  athletes?: Partial<AthletesService>;
  rides?: Partial<RideWhistleAccessAuthorizer>;
  notificationIntents?: Array<Record<string, unknown>>;
}) {
  const repository = repositoryStub(options.repository);
  return new WhistleService(
    {
      ...repository,
      async createWithDailyQuota(input) {
        if (input.notificationRecipientUserId || input.notifyPublicParticipants)
          options.notificationIntents?.push(input);
        return repository.createWithDailyQuota(input);
      },
    },
    storeStub(options.store),
    {
      requireMember: async () => undefined,
      ...options.communities,
    } as unknown as CommunityMemberAuthorizer,
    { requireMemberContent: async () => undefined, ...options.events },
    {
      resolveDirectWhistleContext: async () => {
        throw new Error("not used");
      },
      ...options.gamers,
    },
    { ...options.users } as unknown as CanonicalUserReader,
    {
      requireMemberContent: async () => undefined,
      ...options.athletes,
    } as unknown as AthletesService,
    {
      requireWhistleRead: async () => ({ ownerUserId: "ride-owner-1" }),
      requireWhistlePost: async () => ({ ownerUserId: "ride-owner-1" }),
      ...options.rides,
    },
  );
}

test("Whistle list hydrates all transient bodies with one batch read", async () => {
  const rows = [metadata("one"), metadata("two"), metadata("expired-body")];
  const batchCalls: string[][] = [];
  const service = serviceWith({
    repository: {
      async listActive() {
        return rows;
      },
    },
    store: {
      async getBodies(ids) {
        batchCalls.push([...ids]);
        return new Map([
          ["one", "first whistle"],
          ["two", "second whistle"],
        ]);
      },
    },
  });

  const result = await service.list("viewer-1", "COMMUNITY", "community-1");

  assert.deepEqual(batchCalls, [["one", "two", "expired-body"]]);
  assert.deepEqual(
    result.items.map((item) => [item.id, item.body]),
    [
      ["one", "first whistle"],
      ["two", "second whistle"],
    ],
  );
  assert.equal(result.remainingToday, 8);
});

test("Athletes Whistle authorizes through active Athletes membership and uses shared quota", async () => {
  const calls: Array<[string, string]> = [];
  const created: Array<{ contextType: string; contextId: string; dailyLimit: number }> = [];
  const service = serviceWith({
    athletes: {
      async requireMemberContent(userId: string, athletesCommunityId: string) {
        calls.push([userId, athletesCommunityId]);
      },
    },
    repository: {
      async createWithDailyQuota(input) {
        created.push({
          contextType: input.contextType,
          contextId: input.contextId,
          dailyLimit: input.dailyLimit,
        });
        return {
          id: input.id,
          authorUserId: input.authorUserId,
          contextType: input.contextType,
          contextId: input.contextId,
          createdAt: input.createdAt,
          expiresAt: input.expiresAt,
          quotaUsed: 1,
          resetsAt: nextLocalMidnight(new Date(), "UTC"),
        };
      },
      async quota(_userId, now) {
        return { used: 1, resetsAt: nextLocalMidnight(now, "UTC"), timeZone: "UTC" };
      },
    },
  });

  const result = await service.create(
    "athlete-1",
    "ATHLETES",
    "athletes-community-1",
    "🏃🏽‍♀️".repeat(33),
  );

  assert.deepEqual(calls, [["athlete-1", "athletes-community-1"]]);
  assert.deepEqual(created, [
    { contextType: "ATHLETES", contextId: "athletes-community-1", dailyLimit: 11 },
  ]);
  assert.equal(result.remainingToday, 10);
});

test("Ride Whistle authorizes through Ride domain and commits owner notification intent without body", async () => {
  const rideCalls: Array<["read" | "post", string, string]> = [];
  const created: Array<{ contextType: string; contextId: string; dailyLimit: number }> = [];
  const notifications: Array<Record<string, unknown>> = [];
  const service = serviceWith({
    rides: {
      async requireWhistleRead(userId: string, rideRequestId: string) {
        rideCalls.push(["read", userId, rideRequestId]);
        return { ownerUserId: "ride-read-owner-1" };
      },
      async requireWhistlePost(userId: string, rideRequestId: string) {
        rideCalls.push(["post", userId, rideRequestId]);
        return { ownerUserId: "ride-owner-1" };
      },
    },
    repository: {
      async createWithDailyQuota(input) {
        created.push({
          contextType: input.contextType,
          contextId: input.contextId,
          dailyLimit: input.dailyLimit,
        });
        return {
          id: input.id,
          authorUserId: input.authorUserId,
          contextType: input.contextType,
          contextId: input.contextId,
          createdAt: input.createdAt,
          expiresAt: input.expiresAt,
          quotaUsed: 1,
          resetsAt: nextLocalMidnight(new Date(), "UTC"),
        };
      },
      async quota(_userId, now) {
        return { used: 1, resetsAt: nextLocalMidnight(now, "UTC"), timeZone: "UTC" };
      },
    },
    notificationIntents: notifications,
  });

  await service.list("reader-1", "RIDE", "ride-request-read");
  await service.create("rider-1", "RIDE", "ride-request-1", "I can help");

  assert.deepEqual(rideCalls, [
    ["read", "reader-1", "ride-request-read"],
    ["post", "rider-1", "ride-request-1"],
  ]);
  assert.deepEqual(created, [{ contextType: "RIDE", contextId: "ride-request-1", dailyLimit: 11 }]);
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0]?.notificationRecipientUserId, "ride-owner-1");
  assert.equal(notifications[0]?.authorUserId, "rider-1");
  assert.equal(notifications[0]?.contextType, "RIDE");
  assert.equal(notifications[0]?.contextId, "ride-request-1");
  assert.equal(Object.hasOwn(notifications[0] ?? {}, "body"), false);
});

test("the Request owner posting on their own public board creates no self-notification", async () => {
  const notifications: Array<Record<string, unknown>> = [];
  const service = serviceWith({
    rides: {
      async requireWhistlePost() {
        return { ownerUserId: "ride-owner-1" };
      },
    },
    repository: {
      async createWithDailyQuota(input) {
        return {
          id: input.id,
          authorUserId: input.authorUserId,
          contextType: input.contextType,
          contextId: input.contextId,
          createdAt: input.createdAt,
          expiresAt: input.expiresAt,
          quotaUsed: 1,
          resetsAt: input.expiresAt,
        };
      },
      async quota(_userId, now) {
        return { used: 1, resetsAt: nextLocalMidnight(now, "UTC"), timeZone: "UTC" };
      },
    },
    notificationIntents: notifications,
  });

  await service.create("ride-owner-1", "RIDE", "ride-request-1", "Still looking for a driver");

  assert.equal(notifications.length, 1);
  assert.equal(notifications[0]?.notificationRecipientUserId, undefined);
  assert.equal(notifications[0]?.notifyPublicParticipants, true);
});

test("a participation Whistle authorizes through Ride, keeps its own context, and sends no notification", async () => {
  const calls: Array<[string, string]> = [];
  const created: Array<{ contextType: string; contextId: string }> = [];
  const notifications: Array<Record<string, unknown>> = [];
  const service = serviceWith({
    rides: {
      async requireParticipationWhistle(userId: string, participationId: string) {
        calls.push([userId, participationId]);
      },
    },
    repository: {
      async createWithDailyQuota(input) {
        created.push({ contextType: input.contextType, contextId: input.contextId });
        return {
          id: input.id,
          authorUserId: input.authorUserId,
          contextType: input.contextType,
          contextId: input.contextId,
          createdAt: input.createdAt,
          expiresAt: input.expiresAt,
          quotaUsed: 1,
          resetsAt: nextLocalMidnight(new Date(), "UTC"),
        };
      },
      async quota(_userId, now) {
        return { used: 1, resetsAt: nextLocalMidnight(now, "UTC"), timeZone: "UTC" };
      },
    },
    notificationIntents: notifications,
  });

  await service.list("driver-1", "RIDE_PARTICIPATION", "participation-1");
  await service.create("passenger-1", "RIDE_PARTICIPATION", "participation-1", "On my way");

  assert.deepEqual(calls, [
    ["driver-1", "participation-1"],
    ["passenger-1", "participation-1"],
  ]);
  assert.deepEqual(created, [{ contextType: "RIDE_PARTICIPATION", contextId: "participation-1" }]);
  assert.equal(notifications.length, 0);
});

test("direct User Whistle remains USER_DIRECT and commits only recipient notification intent without body", async () => {
  const created: Array<{ contextType: string; contextId: string; dailyLimit: number }> = [];
  const notifications: Array<Record<string, unknown>> = [];
  const service = serviceWith({
    users: {
      async findUserIdByUsername(username: string) {
        assert.equal(username, "target-user");
        return "target-user-id";
      },
    },
    repository: {
      async createWithDailyQuota(input) {
        created.push({
          contextType: input.contextType,
          contextId: input.contextId,
          dailyLimit: input.dailyLimit,
        });
        return {
          id: input.id,
          authorUserId: input.authorUserId,
          contextType: input.contextType,
          contextId: input.contextId,
          createdAt: input.createdAt,
          expiresAt: input.expiresAt,
          quotaUsed: 1,
          resetsAt: nextLocalMidnight(new Date(), "UTC"),
        };
      },
      async quota(_userId, now) {
        return { used: 1, resetsAt: nextLocalMidnight(now, "UTC"), timeZone: "UTC" };
      },
    },
    notificationIntents: notifications,
  });

  await service.createDirectUser("sender-user-id", "target-user", "hello");

  assert.deepEqual(created, [
    { contextType: "USER_DIRECT", contextId: "sender-user-id:target-user-id", dailyLimit: 11 },
  ]);
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0]?.notificationRecipientUserId, "target-user-id");
  assert.equal(notifications[0]?.authorUserId, "sender-user-id");
  assert.equal(notifications[0]?.contextType, "USER_DIRECT");
  assert.equal(notifications[0]?.contextId, "sender-user-id:target-user-id");
  assert.equal(Object.hasOwn(notifications[0] ?? {}, "body"), false);
});

test("Community Whistle read and post delegate membership authorization through the narrow boundary", async () => {
  const calls: Array<[string, string]> = [];
  const service = serviceWith({
    communities: {
      async requireMember(communityId: string, userId: string) {
        calls.push([communityId, userId]);
      },
    },
    repository: {
      async createWithDailyQuota(input) {
        return {
          id: input.id,
          authorUserId: input.authorUserId,
          contextType: input.contextType,
          contextId: input.contextId,
          createdAt: input.createdAt,
          expiresAt: input.expiresAt,
          quotaUsed: 1,
          resetsAt: nextLocalMidnight(new Date(), "UTC"),
        };
      },
      async quota(_userId, now) {
        return { used: 1, resetsAt: nextLocalMidnight(now, "UTC"), timeZone: "UTC" };
      },
    },
  });

  await service.list("reader-1", "COMMUNITY", "community-read-1");
  await service.create("poster-1", "COMMUNITY", "community-post-1", "hello");

  assert.deepEqual(calls, [
    ["community-read-1", "reader-1"],
    ["community-post-1", "poster-1"],
  ]);
});

test("Event Whistle read and post delegate member-content authorization through the Events boundary", async () => {
  const calls: Array<[string, string]> = [];
  const service = serviceWith({
    events: {
      async requireMemberContent(userId: string, eventId: string) {
        calls.push([userId, eventId]);
      },
    },
    repository: {
      async createWithDailyQuota(input) {
        return {
          id: input.id,
          authorUserId: input.authorUserId,
          contextType: input.contextType,
          contextId: input.contextId,
          createdAt: input.createdAt,
          expiresAt: input.expiresAt,
          quotaUsed: 1,
          resetsAt: nextLocalMidnight(new Date(), "UTC"),
        };
      },
      async quota(_userId, now) {
        return { used: 1, resetsAt: nextLocalMidnight(now, "UTC"), timeZone: "UTC" };
      },
    },
  });

  await service.list("reader-1", "EVENT", "event-read-1");
  await service.create("poster-1", "EVENT", "event-post-1", "hello");

  assert.deepEqual(calls, [
    ["reader-1", "event-read-1"],
    ["poster-1", "event-post-1"],
  ]);
});

test("direct Gamer Whistle read and post use the Gamers-resolved context", async () => {
  const calls: Array<[string, string]> = [];
  const listed: Array<[string, string]> = [];
  const created: Array<[string, string]> = [];
  const resolvedContexts: Record<string, string> = {
    "target-profile-read": "game-read:profile-a:profile-b",
    "target-profile-post": "game-post:profile-c:profile-d",
  };
  const service = serviceWith({
    gamers: {
      async resolveDirectWhistleContext(userId: string, otherProfileId: string) {
        calls.push([userId, otherProfileId]);
        return resolvedContexts[otherProfileId]!;
      },
    },
    repository: {
      async listActive(contextType, contextId) {
        listed.push([contextType, contextId]);
        return [];
      },
      async createWithDailyQuota(input) {
        created.push([input.contextType, input.contextId]);
        return {
          id: input.id,
          authorUserId: input.authorUserId,
          contextType: input.contextType,
          contextId: input.contextId,
          createdAt: input.createdAt,
          expiresAt: input.expiresAt,
          quotaUsed: 1,
          resetsAt: nextLocalMidnight(new Date(), "UTC"),
        };
      },
    },
  });

  await service.listDirectGamer("reader-1", "target-profile-read");
  await service.createDirectGamer("poster-1", "target-profile-post", "hello");

  assert.deepEqual(calls, [
    ["reader-1", "target-profile-read"],
    ["poster-1", "target-profile-post"],
  ]);
  assert.deepEqual(listed, [["GAMER_DIRECT", resolvedContexts["target-profile-read"]]]);
  assert.deepEqual(created, [["GAMER_DIRECT", resolvedContexts["target-profile-post"]]]);
});

test("Whistle returns its committed quota without fallible post-commit I/O", async () => {
  let deleted = 0;
  let committed = false;
  const service = serviceWith({
    repository: {
      async createWithDailyQuota(input) {
        committed = true;
        return { ...input, quotaUsed: 11, resetsAt: input.expiresAt };
      },
      async quota(_userId, now) {
        if (committed) throw new Error("post-commit quota read unavailable");
        return { used: 10, resetsAt: nextLocalMidnight(now, "UTC"), timeZone: "UTC" };
      },
    },
    store: {
      async deleteBody() {
        deleted += 1;
      },
    },
  });
  const result = await service.create("sender", "COMMUNITY", "community", "committed");
  assert.equal(result.remainingToday, 0);
  assert.equal(result.whistle.body, "committed");
  assert.equal(deleted, 0);
});

test("an uncertain database outcome never deletes the transient body", async () => {
  let deleted = 0;
  const service = serviceWith({
    repository: {
      async createWithDailyQuota() {
        throw new Error("commit acknowledgement lost");
      },
    },
    store: {
      async deleteBody() {
        deleted += 1;
      },
    },
  });
  await assert.rejects(
    service.create("sender", "COMMUNITY", "community", "uncertain"),
    /acknowledgement/,
  );
  assert.equal(deleted, 0);
});

test("confirmed quota refusal may clean its uncommitted body without masking the quota result", async () => {
  const service = serviceWith({
    repository: {
      async createWithDailyQuota() {
        return null;
      },
    },
    store: {
      async deleteBody() {
        throw new Error("Redis cleanup unavailable");
      },
    },
  });
  await assert.rejects(
    service.create("sender", "COMMUNITY", "community", "over quota"),
    /Daily Whistle limit/,
  );
});

test("confirmed expired-send refusal cleans only its uncommitted body and reports a retryable conflict", async () => {
  let prepared = "";
  let cleaned = "";
  const service = serviceWith({
    repository: {
      async createWithDailyQuota() {
        throw new WhistleSendExpiredError();
      },
    },
    store: {
      async putBody(id) {
        prepared = id;
      },
      async deleteBody(id) {
        cleaned = id;
        throw new Error("cleanup unavailable");
      },
    },
  });
  await assert.rejects(service.create("sender", "COMMUNITY", "community", "retry this"), {
    statusCode: 409,
    code: "WHISTLE_SEND_EXPIRED",
    message: "Whistle expired before it could be sent. Please try again.",
  });
  assert.ok(prepared);
  assert.equal(cleaned, prepared);
});
