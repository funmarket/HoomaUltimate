import assert from "node:assert/strict";
import test from "node:test";
import {
  ATHLETES_PHOTO_MAX_BYTES,
  athletesCalendarListPageSchema,
  athletesCalendarListQuerySchema,
  athletesCommunityCreateSchema,
  athletesCommunityUpdateSchema,
  athletesJoinRequestListQuerySchema,
  athletesJoinRequestPageSchema,
  athletesJoinRequestStatusSchema,
  athletesMemberAddSchema,
  athletesMemberListQuerySchema,
  athletesMemberPageSchema,
  athletesMemberSchema,
  athletesPhotoContentTypeSchema,
  athletesPhotoDeliverySchema,
  athletesPhotoListSchema,
  athletesPhotoMetadataSchema,
  athletesPhotoUploadResponseSchema,
  athletesPublicDetailSchema,
  athletesPublicSummarySchema,
  athletesRoleSchema,
  athletesSportSchema,
} from "@hooma/contracts/athletes";

test("Athletes contracts accept a bounded valid create payload", () => {
  const parsed = athletesCommunityCreateSchema.parse({
    name: "Carthage Runners",
    sport: "RUNNING",
    description: "Morning runs and race prep.",
    city: "Tunis",
    houma: "Carthage",
    logoUrl: "https://images.example.com/logo.png",
    bannerUrl: "https://images.example.com/banner.png",
    visibility: "PUBLIC",
    joinPolicy: "APPROVAL_REQUIRED",
  });
  assert.equal(parsed.name, "Carthage Runners");
  assert.equal(parsed.sport, "RUNNING");
});

test("Athletes identity URL contracts accept HTTP(S) and explicit empty values", () => {
  const created = athletesCommunityCreateSchema.parse({
    name: "Carthage Runners",
    sport: "RUNNING",
    logoUrl: null,
    bannerUrl: "https://images.example.com/banner.png",
  });
  assert.equal(created.logoUrl, null);
  assert.equal(created.bannerUrl, "https://images.example.com/banner.png");

  const updated = athletesCommunityUpdateSchema.parse({
    logoUrl: "http://images.example.com/logo.png",
    bannerUrl: null,
  });
  assert.equal(updated.logoUrl, "http://images.example.com/logo.png");
  assert.equal(updated.bannerUrl, null);

  for (const url of ["ftp://images.example.com/logo.png", "javascript:alert(1)"]) {
    assert.throws(() =>
      athletesCommunityCreateSchema.parse({
        name: "Carthage Runners",
        sport: "RUNNING",
        logoUrl: url,
      }),
    );
    assert.throws(() => athletesCommunityUpdateSchema.parse({ bannerUrl: url }));
  }
});

test("Athletes contracts reject invalid sport, role, status and generic fields", () => {
  assert.throws(() => athletesSportSchema.parse("ULTRAS"));
  assert.throws(() => athletesRoleSchema.parse("COACH"));
  assert.throws(() => athletesJoinRequestStatusSchema.parse("ACCEPTED"));
  assert.throws(() =>
    athletesCommunityCreateSchema.parse({
      name: "Generic",
      sport: "CYCLING",
      visibility: "PUBLIC",
      joinPolicy: "OPEN",
      communityId: "community-1",
    }),
  );
});

test("private Squad approval validation keeps the same contract and correct message", () => {
  const create = athletesCommunityCreateSchema.safeParse({
    name: "Carthage Runners",
    sport: "RUNNING",
    visibility: "PRIVATE",
    joinPolicy: "OPEN",
  });
  const update = athletesCommunityUpdateSchema.safeParse({
    visibility: "PRIVATE",
    joinPolicy: "OPEN",
  });
  for (const result of [create, update]) {
    assert.equal(result.success, false);
    if (!result.success) {
      assert.ok(
        result.error.issues.some(
          (issue) =>
            issue.path.join(".") === "joinPolicy" &&
            issue.message === "Private Squads require approval",
        ),
      );
    }
  }
});

test("Athletes Calendar list contracts enforce bounded cursor pages", () => {
  assert.deepEqual(
    athletesCalendarListQuerySchema.parse({
      from: "2026-09-20T00:00:00.000Z",
      to: "2026-09-21T00:00:00.000Z",
    }),
    {
      from: "2026-09-20T00:00:00.000Z",
      to: "2026-09-21T00:00:00.000Z",
      limit: 50,
    },
  );
  assert.deepEqual(
    athletesCalendarListQuerySchema.parse({
      from: "2026-09-20T00:00:00.000Z",
      to: "2026-09-21T00:00:00.000Z",
      cursor: "calendar-1",
      limit: "100",
    }),
    {
      from: "2026-09-20T00:00:00.000Z",
      to: "2026-09-21T00:00:00.000Z",
      cursor: "calendar-1",
      limit: 100,
    },
  );
  assert.throws(() =>
    athletesCalendarListQuerySchema.parse({
      from: "2026-09-20T00:00:00.000Z",
      to: "2026-09-21T00:00:00.000Z",
      limit: 101,
    }),
  );

  const entry = {
    id: "calendar-1",
    athletesCommunityId: "ath-1",
    title: "Training",
    description: null,
    location: null,
    photoUrl: null,
    photoMediaId: null,
    startsAt: "2026-09-20T17:00:00.000Z",
    endsAt: "2026-09-20T18:00:00.000Z",
    timezone: "UTC",
    cancelledAt: null,
    createdAt: "2026-09-13T12:00:00.000Z",
    updatedAt: "2026-09-13T12:00:00.000Z",
    rsvp: { viewerStatus: null, counts: { going: 0, maybe: 0, notGoing: 0 } },
  };
  assert.deepEqual(athletesCalendarListPageSchema.parse({ items: [entry], nextCursor: null }), {
    items: [entry],
    nextCursor: null,
  });
});

test("Athletes direct add uses username input only", () => {
  assert.deepEqual(athletesMemberAddSchema.parse({ username: "runner_one" }), {
    username: "runner_one",
  });
  assert.throws(() => athletesMemberAddSchema.parse({ userId: "user-1" }));
});

test("Athletes member and join-request list contracts enforce bounded cursor pages", () => {
  assert.deepEqual(athletesMemberListQuerySchema.parse({}), { limit: 50 });
  assert.deepEqual(athletesJoinRequestListQuerySchema.parse({ cursor: "cursor-1", limit: "100" }), {
    cursor: "cursor-1",
    limit: 100,
  });
  assert.throws(() => athletesMemberListQuerySchema.parse({ limit: 101 }));
  assert.throws(() => athletesJoinRequestListQuerySchema.parse({ limit: 0 }));

  const member = {
    userId: "runner-1",
    role: "MEMBER" as const,
    joinedAt: "2026-09-12T09:00:00.000Z",
    lastSeenAt: null,
    presentation: null,
  };
  assert.deepEqual(athletesMemberPageSchema.parse({ items: [member], nextCursor: "member-1" }), {
    items: [member],
    nextCursor: "member-1",
  });

  const request = {
    id: "request-1",
    athletesCommunityId: "ath-1",
    userId: "runner-2",
    status: "PENDING" as const,
    requestedAt: "2026-09-12T09:00:00.000Z",
    resolvedAt: null,
    resolvedByUserId: null,
    requester: { presentation: null },
  };
  assert.deepEqual(athletesJoinRequestPageSchema.parse({ items: [request], nextCursor: null }), {
    items: [request],
    nextCursor: null,
  });
});

test("Athletes member projection carries nullable canonical web last-seen", () => {
  const member = {
    userId: "runner-1",
    role: "MEMBER" as const,
    joinedAt: "2026-09-12T09:00:00.000Z",
    lastSeenAt: "2026-09-12T10:00:00.000Z",
    presentation: {
      displayName: "Runner One",
      username: "runner_one",
      photoUrl: null,
    },
  };
  assert.deepEqual(athletesMemberSchema.parse(member), member);
  assert.equal(athletesMemberSchema.parse({ ...member, lastSeenAt: null }).lastSeenAt, null);
  assert.throws(() => athletesMemberSchema.parse({ ...member, lastSeenAt: "online" }));
});

test("public Athletes projections do not expose creator user ids", () => {
  assert.equal("createdByUserId" in athletesPublicSummarySchema.shape, false);
  assert.equal("createdByUserId" in athletesPublicDetailSchema.shape, false);
  assert.equal(athletesPublicSummarySchema.shape.logoMediaPath.parse(null), null);
  assert.equal(athletesPublicSummarySchema.shape.bannerMediaPath.parse(null), null);
});

test("Athletes Photo contracts expose canonical private-board metadata", () => {
  const photo = {
    id: "photo-1",
    athletesCommunityId: "ath-1",
    contentType: "image/jpeg" as const,
    sizeBytes: 1024,
    createdAt: "2026-09-05T11:30:00.000Z",
    updatedAt: "2026-09-05T11:30:00.000Z",
  };

  assert.deepEqual(athletesPhotoMetadataSchema.parse(photo), photo);
  assert.deepEqual(athletesPhotoUploadResponseSchema.parse(photo), photo);
  assert.deepEqual(athletesPhotoListSchema.parse([photo]), [photo]);
});

test("Athletes Photo delivery is a separate short-lived response projection", () => {
  const delivery = {
    contentUrl: "https://storage.example.com/private/photo.webp?X-Amz-Signature=abc",
    expiresAt: "2026-09-05T11:35:00.000Z",
  };

  assert.deepEqual(athletesPhotoDeliverySchema.parse(delivery), delivery);
  assert.throws(() => athletesPhotoDeliverySchema.parse({ ...delivery, objectKey: "private/key" }));
  assert.throws(() => athletesPhotoDeliverySchema.parse({ ...delivery, expiresAt: "not-a-date" }));
});

test("Athletes Photo contracts enforce the accepted MIME and size policy", () => {
  for (const contentType of ["image/jpeg", "image/png", "image/webp"]) {
    assert.equal(athletesPhotoContentTypeSchema.parse(contentType), contentType);
  }
  assert.throws(() => athletesPhotoContentTypeSchema.parse("image/gif"));

  const basePhoto = {
    id: "photo-1",
    athletesCommunityId: "ath-1",
    contentType: "image/png" as const,
    createdAt: "2026-09-05T11:30:00.000Z",
    updatedAt: "2026-09-05T11:30:00.000Z",
  };

  assert.equal(
    athletesPhotoMetadataSchema.parse({ ...basePhoto, sizeBytes: ATHLETES_PHOTO_MAX_BYTES })
      .sizeBytes,
    ATHLETES_PHOTO_MAX_BYTES,
  );
  assert.throws(() => athletesPhotoMetadataSchema.parse({ ...basePhoto, sizeBytes: 0 }));
  assert.throws(() =>
    athletesPhotoMetadataSchema.parse({
      ...basePhoto,
      sizeBytes: ATHLETES_PHOTO_MAX_BYTES + 1,
    }),
  );
});

test("Athletes Photo metadata rejects storage, uploader, delivery, and social fields", () => {
  const photo = {
    id: "photo-1",
    athletesCommunityId: "ath-1",
    contentType: "image/webp" as const,
    sizeBytes: 2048,
    createdAt: "2026-09-05T11:30:00.000Z",
    updatedAt: "2026-09-05T11:30:00.000Z",
  };

  for (const [field, value] of [
    ["objectKey", "athletes/ath-1/photo-1"],
    ["uploadedByUserId", "founder"],
    ["storageUrl", "https://storage.example.com/private/photo-1"],
    ["contentUrl", "https://storage.example.com/private/photo-1?signed=1"],
    ["caption", "finish line"],
    ["reactions", 3],
  ] as const) {
    assert.throws(() => athletesPhotoMetadataSchema.parse({ ...photo, [field]: value }));
  }
});
