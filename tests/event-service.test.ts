import assert from "node:assert/strict";
import test from "node:test";
import type { EventCreateInput } from "@hooma/contracts";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import type { CommunityCoachAuthorizer } from "../apps/api/src/modules/communities/application/community-coach.authorizer.js";
import type {
  EventAccessRecord,
  EventRepository,
} from "../apps/api/src/modules/events/application/event.repository.js";
import type { EventPlaceAccess } from "../apps/api/src/modules/events/application/event-place-access.js";
import { EventService } from "../apps/api/src/modules/events/application/event.service.js";
import { EventError } from "../apps/api/src/modules/events/domain/event-error.js";
import type { ApprovedPitchReader } from "../apps/api/src/modules/pitch/application/approved-pitch.reader.js";

const weeklyBatches: number[] = [];

function repositoryStub(onCreate: () => void): EventRepository {
  return {
    listPublic: async () => ({ items: [], nextCursor: null }),
    listOpenPlay: async () => ({ items: [], nextCursor: null }),
    openPlayCalendar: async () => ({ items: [], truncated: false }),
    getPublic: async () => null,
    access: async () => null,
    canAccessPlay: async () => false,
    canViewCancelledPlay: async () => false,
    getRsvp: async () => null,
    manualVenuePin: async () => null,
    formationRoster: async () => [],
    attendanceRoster: async () => [],
    markNoShow: async () => "MARKED",
    clearNoShow: async () => "CLEARED",
    create: async () => {
      onCreate();
      return { id: "event-1" } as never;
    },
    createWeekly: async (_userId, _input, later) => {
      weeklyBatches.push(later.length);
      return { id: "event-1" } as never;
    },
    update: async () => ({}) as never,
    cancel: async () => ({}),
    complete: async () => null,
    join: async () => ({ status: "CONFIRMED" }),
    cancelRsvp: async () => ({ cancelled: true, promotedUserId: null }),
    listManagedPlayEvents: async () => [],
    upsertPlayerInvite: async () => ({}),
    listIncomingPlayerInvites: async () => [],
    listPendingPlayerInvitesForManager: async () => [],
    getPlayerInviteForTarget: async () => null,
    acceptPlayerInvite: async () => null,
    declinePlayerInvite: async () => null,
    createFormation: async () => ({}),
    canViewMemberContent: async () => false,
    listFormations: async () => [],
    checkIn: async () => ({}),
    listChat: async () => [],
    postChat: async () => ({}),
  };
}

const watchInput: EventCreateInput = {
  communityId: null,
  placeId: "place-1",
  type: "WATCH",
  repeatWeeks: 0,
  title: "Esperance vs Club Africain",
  startsAt: "2026-08-22T18:00:00.000Z",
  timezone: "Africa/Tunis",
  waitlistEnabled: true,
  entryFeeMinor: 0,
  currency: "TND",
  play: null,
  watch: {
    kind: "MATCH",
    teamOneName: "Esperance",
    teamOneLogoUrl: "https://images.example.com/esperance",
    teamTwoName: "Club Africain",
    teamTwoLogoUrl: "https://images.example.com/club-africain?size=512",
  },
};
const playInput: EventCreateInput = {
  communityId: "community-1",
  placeId: null,
  address: "1 Test Street, Tunis",
  type: "PLAY",
  repeatWeeks: 0,
  title: "Friday football",
  startsAt: "2030-08-22T18:00:00.000Z",
  timezone: "Africa/Tunis",
  waitlistEnabled: true,
  entryFeeMinor: 0,
  currency: "TND",
  play: {
    pitchType: "FIVE_A_SIDE",
    skillLevel: "MIXED",
    format: "FIVE_V_FIVE",
    visibility: "OPEN",
  },
  watch: null,
};

function publicPlace(placeId: string): PublicPlaceSummary {
  return {
    id: placeId,
    slug: `place-${placeId}`,
    name: "Test Place",
    address: "1 Test Street",
    city: "Tunis",
    houma: "Test",
    latitude: null,
    longitude: null,
    phone: null,
    websiteUrl: null,
    imageUrl: null,
    images: [],
    description: null,
    category: null,
    email: null,
    menuItems: [],
    submissionOrigin: null,
  };
}

function approvedPlaces(onGet?: (placeId: string) => void): EventPlaceAccess {
  return {
    getPublic: async (placeId: string) => {
      onGet?.(placeId);
      return publicPlace(placeId);
    },
    isVerifiedOwner: async () => true,
  };
}

function approvedPitch(onGet?: (placeId: string) => void): ApprovedPitchReader {
  return {
    getApproved: async (placeId: string) => {
      onGet?.(placeId);
      return { id: "pitch-1", place: { id: placeId } };
    },
  } as unknown as ApprovedPitchReader;
}

function playAccess(overrides: Partial<EventAccessRecord> = {}): EventAccessRecord {
  return {
    communityId: "community-1",
    placeId: null,
    type: "PLAY",
    playVisibility: "OPEN",
    playFormat: "FIVE_V_FIVE",
    playReconfirmation: false,
    watchKind: null,
    createdByUserId: "founder",
    status: "PUBLISHED",
    startsAt: new Date("2026-12-01T18:00:00.000Z"),
    entryFeeMinor: 0n,
    ...overrides,
  };
}

test("EventService creates WATCH events through an approved canonical Place", async () => {
  let createCalled = false;
  let coachCheckCalled = false;
  let placeCheckCalled = false;
  const communities = {
    requireCoach: async () => {
      coachCheckCalled = true;
    },
  } as CommunityCoachAuthorizer;
  const service = new EventService(
    repositoryStub(() => {
      createCalled = true;
    }),
    communities,
    approvedPlaces((placeId) => {
      assert.equal(placeId, "place-1");
      placeCheckCalled = true;
    }),
  );
  await service.create("user-1", watchInput);
  assert.equal(placeCheckCalled, true);
  assert.equal(coachCheckCalled, false);
  assert.equal(createCalled, true);
});

test("EventService rejects CULTURAL create after Place validation when ownership is not verified", async () => {
  const order: string[] = [];
  let createCalled = false;
  const places: EventPlaceAccess = {
    getPublic: async (placeId: string) => {
      assert.equal(placeId, "place-1");
      order.push("place");
      return publicPlace(placeId);
    },
    isVerifiedOwner: async (placeId: string, userId: string) => {
      assert.equal(placeId, "place-1");
      assert.equal(userId, "user-1");
      order.push("owner");
      return false;
    },
  };
  const service = new EventService(
    repositoryStub(() => {
      createCalled = true;
    }),
    {} as CommunityCoachAuthorizer,
    places,
  );

  await assert.rejects(
    () =>
      service.create("user-1", {
        ...watchInput,
        watch: { kind: "CULTURAL", culturalCategory: "MUSIC", imageUrl: null },
      }),
    (error: unknown) =>
      error instanceof EventError && error.code === "WATCH_CULTURAL_OWNER_REQUIRED",
  );

  assert.deepEqual(order, ["place", "owner"]);
  assert.equal(createCalled, false);
});

test("EventService authorizes cultural poster management only for an active cultural owner", async () => {
  const repository = repositoryStub(() => {});
  repository.access = async () => ({
    communityId: null,
    placeId: "place-1",
    type: "WATCH",
    playVisibility: null,
    playFormat: null,
    playReconfirmation: false,
    watchKind: "CULTURAL",
    createdByUserId: "creator-1",
    status: "PUBLISHED",
    startsAt: new Date("2026-12-01T18:00:00.000Z"),
    entryFeeMinor: 0n,
  });
  let verified = true;
  const service = new EventService(repository, {} as CommunityCoachAuthorizer, {
    getPublic: async (placeId) => publicPlace(placeId),
    isVerifiedOwner: async (placeId, userId) => {
      assert.equal(placeId, "place-1");
      assert.equal(userId, "creator-1");
      return verified;
    },
  });

  await service.requireCulturalManage("creator-1", "event-1");
  verified = false;
  await assert.rejects(service.requireCulturalManage("creator-1", "event-1"), {
    code: "WATCH_CULTURAL_OWNER_REQUIRED",
  });
  await assert.rejects(service.requireCulturalManage("other-user", "event-1"), {
    code: "EVENT_MANAGE_FORBIDDEN",
  });
});

test("EventService exposes cultural poster bytes only for a public cultural Watch event", async () => {
  const repository = repositoryStub(() => {});
  repository.getPublic = async () =>
    ({
      id: "event-1",
      type: "WATCH",
      watchDetails: { kind: "CULTURAL", culturalCategory: "MUSIC", imageUrl: null },
    }) as never;
  const service = new EventService(repository, {} as CommunityCoachAuthorizer, approvedPlaces());

  await service.requirePublicCultural("event-1");
  repository.getPublic = async () =>
    ({
      id: "event-1",
      type: "WATCH",
      watchDetails: {
        kind: "MATCH",
        eventId: "event-1",
        teamOneName: "One",
        teamOneLogoUrl: null,
        teamTwoName: "Two",
        teamTwoLogoUrl: null,
      },
    }) as never;
  await assert.rejects(service.requirePublicCultural("event-1"), { code: "EVENT_NOT_FOUND" });
});

test("EventService restricts Match logo mutation to the creator of an active Watch Match", async () => {
  const repository = repositoryStub(() => {});
  repository.access = async () => ({
    communityId: null,
    placeId: "place-1",
    type: "WATCH",
    playVisibility: null,
    playFormat: null,
    playReconfirmation: false,
    watchKind: "MATCH",
    createdByUserId: "creator-1",
    status: "PUBLISHED",
    startsAt: new Date(),
    entryFeeMinor: 0n,
  });
  const service = new EventService(repository, {} as CommunityCoachAuthorizer, approvedPlaces());
  await service.requireMatchManage("creator-1", "event-1");
  await assert.rejects(service.requireMatchManage("other-user", "event-1"), {
    code: "EVENT_MANAGE_FORBIDDEN",
  });
  repository.access = async () => ({
    communityId: null,
    placeId: "place-1",
    type: "WATCH",
    playVisibility: null,
    playFormat: null,
    playReconfirmation: false,
    watchKind: "CULTURAL",
    createdByUserId: "creator-1",
    status: "PUBLISHED",
    startsAt: new Date(),
    entryFeeMinor: 0n,
  });
  await assert.rejects(service.requireMatchManage("creator-1", "event-1"), {
    code: "EVENT_NOT_FOUND",
  });
});

test("EventService still creates free PLAY events through community coach authority", async () => {
  let createCalled = false;
  let coachCheckCalled = false;
  const communities = {
    requireCoach: async (communityId: string, userId: string) => {
      assert.equal(communityId, "community-1");
      assert.equal(userId, "user-1");
      coachCheckCalled = true;
    },
  } as CommunityCoachAuthorizer;
  const service = new EventService(
    repositoryStub(() => {
      createCalled = true;
    }),
    communities,
    approvedPlaces(),
  );
  await service.create("user-1", playInput);
  assert.equal(coachCheckCalled, true);
  assert.equal(createCalled, true);
});

test("EventService preserves PLAY create ordering through the narrow Community coach authorizer", async () => {
  const order: string[] = [];
  let createCalled = false;
  const communities: CommunityCoachAuthorizer = {
    requireCoach: async (communityId, userId) => {
      assert.equal(communityId, "community-1");
      assert.equal(userId, "user-1");
      order.push("community-coach");
    },
  };
  const service = new EventService(
    repositoryStub(() => {
      createCalled = true;
      order.push("repository-create");
    }),
    communities,
    approvedPlaces(),
    approvedPitch((placeId) => {
      assert.equal(placeId, "pitch-place-1");
      order.push("approved-pitch");
    }),
  );

  await assert.rejects(
    () =>
      service.create("user-1", {
        ...playInput,
        placeId: "pitch-place-1",
        entryFeeMinor: 100,
      }),
    (error: unknown) => error instanceof EventError && error.code === "EVENT_PAYMENTS_NOT_ENABLED",
  );

  assert.deepEqual(order, ["community-coach", "approved-pitch"]);
  assert.equal(createCalled, false);
});

test("EventService validates an optional PLAY placeId as an approved Pitch", async () => {
  let pitchCheckCalled = false;
  let createCalled = false;
  const communities = {
    requireCoach: async () => undefined,
  } as CommunityCoachAuthorizer;
  const service = new EventService(
    repositoryStub(() => {
      createCalled = true;
    }),
    communities,
    approvedPlaces(),
    approvedPitch((placeId) => {
      assert.equal(placeId, "pitch-place-1");
      pitchCheckCalled = true;
    }),
  );

  await service.create("user-1", { ...playInput, placeId: "pitch-place-1" });
  assert.equal(pitchCheckCalled, true);
  assert.equal(createCalled, true);
});

test("EventService checks persisted Cultural subtype on partial updates", async () => {
  const repository = repositoryStub(() => {});
  let updateCalled = false;
  repository.access = async () => ({
    communityId: null,
    placeId: "place-1",
    type: "WATCH",
    playVisibility: null,
    playFormat: null,
    playReconfirmation: false,
    watchKind: "CULTURAL",
    createdByUserId: "user-1",
    status: "PUBLISHED",
    startsAt: new Date("2026-12-01T18:00:00.000Z"),
    entryFeeMinor: 0n,
  });
  repository.update = async () => {
    updateCalled = true;
    return {} as never;
  };
  const places: EventPlaceAccess = {
    getPublic: async (placeId: string) => publicPlace(placeId),
    isVerifiedOwner: async (placeId: string, userId: string) => {
      assert.equal(placeId, "place-1");
      assert.equal(userId, "user-1");
      return false;
    },
  };
  const service = new EventService(repository, {} as CommunityCoachAuthorizer, places);

  await assert.rejects(
    () => service.update("user-1", "event-1", { title: "Updated Cultural title" }),
    (error: unknown) =>
      error instanceof EventError && error.code === "WATCH_CULTURAL_OWNER_REQUIRED",
  );
  assert.equal(updateCalled, false);
});

const notCoach = {
  requireCoach: async () => {
    throw new EventError("COMMUNITY_COACH_REQUIRED", "Coach required");
  },
} as CommunityCoachAuthorizer;

test("EventService returns only the authenticated user's RSVP state", async () => {
  const repository = repositoryStub(() => {});
  repository.access = async () => playAccess();
  repository.canAccessPlay = async () => true;
  repository.getRsvp = async (eventId, userId) => {
    assert.equal(eventId, "event-1");
    assert.equal(userId, "user-1");
    return { status: "WAITLISTED" };
  };
  const service = new EventService(repository, notCoach, approvedPlaces());
  assert.deepEqual(await service.getMyRsvp("user-1", "event-1"), {
    rsvp: { status: "WAITLISTED" },
    actions: {
      isCreator: false,
      canManage: false,
      canJoin: false,
      canCancelRsvp: true,
      canCheckIn: false,
      checkInOpensAt: "2026-12-01T17:00:00.000Z",
      attended: false,
      checkInUnavailableReason: "ORGANIZER_RECORDS",
      reconfirmation: {
        enabled: false,
        opensAt: "2026-11-30T18:00:00.000Z",
        reconfirmedAt: null,
        canReconfirm: false,
      },
    },
  });
});

test("EventService reports canManage for a community coach on a PLAY event", async () => {
  const repository = repositoryStub(() => {});
  repository.access = async () => playAccess();
  repository.canAccessPlay = async () => true;
  repository.getRsvp = async () => null;
  const coach = { requireCoach: async () => {} } as CommunityCoachAuthorizer;
  const service = new EventService(repository, coach, approvedPlaces());
  assert.equal((await service.getMyRsvp("coach-1", "event-1")).actions.canManage, true);
});

test("EventService hides a private PLAY event from an unauthorized viewer and joiner", async () => {
  const repository = repositoryStub(() => {});
  repository.access = async () => playAccess({ playVisibility: "PRIVATE" });
  repository.canAccessPlay = async () => false;
  repository.getPublic = async () => ({ id: "event-1" }) as never;
  const service = new EventService(repository, {} as CommunityCoachAuthorizer, approvedPlaces());

  await assert.rejects(
    () => service.getVisible("event-1", "outsider"),
    (error: unknown) => error instanceof EventError && error.code === "EVENT_NOT_FOUND",
  );
  await assert.rejects(
    () => service.join("outsider", "event-1"),
    (error: unknown) => error instanceof EventError && error.code === "EVENT_NOT_FOUND",
  );
});

test("EventService allows authorized users to open an OPEN PLAY event", async () => {
  const repository = repositoryStub(() => {});
  repository.access = async () => playAccess();
  repository.canAccessPlay = async () => true;
  repository.getPublic = async () => ({ id: "event-1", type: "PLAY" }) as never;
  const service = new EventService(repository, {} as CommunityCoachAuthorizer, approvedPlaces());

  const event = await service.getVisible("event-1", "viewer");
  assert.equal(event.id, "event-1");
});

test("EventService keeps public Event detail non-Play and routes Play through authenticated access", async () => {
  const repository = repositoryStub(() => {});
  const service = new EventService(repository, {} as CommunityCoachAuthorizer, approvedPlaces());

  repository.getPublic = async (eventId) => ({ id: eventId, type: "WATCH" }) as never;
  assert.equal((await service.getPublicEvent("watch-1")).id, "watch-1");

  repository.getPublic = async (eventId) => ({ id: eventId, type: "PLAY" }) as never;
  await assert.rejects(
    () => service.getPublicEvent("play-1"),
    (error: unknown) => error instanceof EventError && error.code === "EVENT_NOT_FOUND",
  );

  repository.access = async () => playAccess({ playVisibility: "OPEN" });
  repository.canAccessPlay = async (eventId, userId) => eventId === "play-1" && userId === "viewer";
  const play = await service.getVisiblePlay("play-1", "viewer");
  assert.equal(play.id, "play-1");

  await assert.rejects(
    () => service.getVisiblePlay("play-1", "outsider"),
    (error: unknown) => error instanceof EventError && error.code === "EVENT_NOT_FOUND",
  );
});

test("EventService rejects formation players outside the confirmed event roster", async () => {
  const repository = repositoryStub(() => {});
  repository.access = async () => playAccess({ createdByUserId: "user-1" });
  repository.formationRoster = async () => [
    { userId: "player-1", status: "CONFIRMED", presentation: null },
  ];
  const service = new EventService(repository, {} as CommunityCoachAuthorizer, approvedPlaces());
  await assert.rejects(
    () =>
      service.createFormation("user-1", "event-1", {
        name: "5v5",
        format: "FIVE_V_FIVE",
        published: true,
        slots: [
          ...Array.from({ length: 5 }, (_, index) => ({
            userId: index === 0 ? "outsider" : null,
            team: "A" as const,
            position: index === 0 ? "GK" : null,
            label: index === 0 ? "GK" : `A${index + 1}`,
            x: 20 + index * 15,
            y: 80 - index * 12,
          })),
          ...Array.from({ length: 5 }, (_, index) => ({
            userId: null,
            team: "B" as const,
            position: index === 0 ? "GK" : null,
            label: index === 0 ? "GK" : `B${index + 1}`,
            x: 20 + index * 15,
            y: 20 + index * 12,
          })),
        ],
      }),
    (error: unknown) =>
      error instanceof Error && error.message.includes("confirmed or attended RSVP"),
  );
});

test("Event directions check visibility before Place lookup and keep disabled routing unavailable", async () => {
  let canAccess = false;
  let placeReads = 0;
  const service = new EventService(
    {
      ...repositoryStub(() => {}),
      access: async () => playAccess({ playVisibility: "PRIVATE", placeId: "place-1" }),
      canAccessPlay: async () => canAccess,
      getPublic: async () => ({ placeId: "place-1", status: "PUBLISHED" }) as never,
    },
    {} as CommunityCoachAuthorizer,
    {
      ...approvedPlaces(),
      getPublic: async (id) => {
        placeReads++;
        return { ...publicPlace(id), latitude: 0, longitude: 0 };
      },
    },
  );
  const signal = new AbortController().signal;
  await assert.rejects(
    service.getDrivingDirections("viewer", "match", { latitude: 37, longitude: 10 }, signal),
    {
      code: "EVENT_NOT_FOUND",
    },
  );
  assert.equal(placeReads, 0);

  canAccess = true;
  assert.deepEqual(await service.getDirectionsVenue("viewer", "match"), {
    coordinates: { latitude: 0, longitude: 0 },
    address: "1 Test Street",
    label: "Test Place",
    routingAvailable: false,
  });
  assert.deepEqual(
    await service.getDrivingDirections("viewer", "match", { latitude: 37, longitude: 10 }, signal),
    {
      ok: false,
      reason: "UNAVAILABLE",
    },
  );
});

test("Event directions route to the authorized canonical Place and recheck access before returning geometry", async () => {
  let canAccess = true;
  let revokeAfterDispatch = false;
  const routingCalls: unknown[] = [];
  const service = new EventService(
    {
      ...repositoryStub(() => {}),
      access: async () => playAccess({ playVisibility: "PRIVATE", placeId: "place-1" }),
      canAccessPlay: async () => canAccess,
      getPublic: async () => ({ placeId: "place-1", status: "PUBLISHED" }) as never,
    },
    {} as CommunityCoachAuthorizer,
    {
      ...approvedPlaces(),
      getPublic: async (id) => ({ ...publicPlace(id), latitude: 36.8, longitude: 10.18 }),
    },
    undefined,
    {
      calculate: async (request) => {
        routingCalls.push(request);
        if (revokeAfterDispatch) canAccess = false;
        return {
          ok: true,
          payload: {
            distanceMeters: 1200,
            durationSeconds: 180,
            geometry: {
              type: "LineString",
              coordinates: [
                [10, 37],
                [10.18, 36.8],
              ],
            },
          },
        };
      },
    },
  );

  const origin = { latitude: 37, longitude: 10 };
  const signal = new AbortController().signal;
  const result = await service.getDrivingDirections("viewer", "match", origin, signal);
  assert.deepEqual(routingCalls[0], {
    profile: "DRIVING",
    points: [origin, { latitude: 36.8, longitude: 10.18 }],
  });
  assert.ok(result.ok);
  assert.equal(result.route.distanceMeters, 1200);
  assert.equal(result.route.durationSeconds, 180);
  assert.deepEqual(result.route.geometry.coordinates, [
    [10, 37],
    [10.18, 36.8],
  ]);

  revokeAfterDispatch = true;
  await assert.rejects(service.getDrivingDirections("viewer", "match", origin, signal), {
    code: "EVENT_NOT_FOUND",
  });
});

test("EventService offers reconfirmation only inside the 24-hour window and once", async () => {
  const startsAt = (hours: number) => new Date(Date.now() + hours * 60 * 60_000);
  const stateFor = async (
    hours: number,
    options: { enabled?: boolean; reconfirmedAt?: Date | null } = {},
  ) => {
    const repository = repositoryStub(() => {});
    repository.access = async () =>
      playAccess({ startsAt: startsAt(hours), playReconfirmation: options.enabled ?? true });
    repository.canAccessPlay = async () => true;
    repository.getRsvp = async () => ({
      status: "CONFIRMED",
      reconfirmedAt: options.reconfirmedAt ?? null,
    });
    const service = new EventService(repository, notCoach, approvedPlaces());
    return (await service.getMyRsvp("user-1", "event-1")).actions.reconfirmation.canReconfirm;
  };

  assert.equal(await stateFor(30), false);
  assert.equal(await stateFor(12), true);
  assert.equal(await stateFor(12, { enabled: false }), false);
  assert.equal(await stateFor(12, { reconfirmedAt: new Date() }), false);
  assert.equal(await stateFor(-1), false);
});

test("EventService authorizes a weekly Play series once, before any game is created", async () => {
  weeklyBatches.length = 0;
  let created = false;
  const denied = new EventService(
    repositoryStub(() => {
      created = true;
    }),
    {
      requireCoach: async () => {
        throw new EventError("COMMUNITY_COACH_REQUIRED", "Coach required");
      },
    } as CommunityCoachAuthorizer,
    approvedPlaces(),
  );
  await assert.rejects(() => denied.create("user-1", { ...playInput, repeatWeeks: 3 }));
  assert.deepEqual(weeklyBatches, []);
  assert.equal(created, false);

  const allowed = new EventService(
    repositoryStub(() => {}),
    { requireCoach: async () => {} } as CommunityCoachAuthorizer,
    approvedPlaces(),
  );
  await allowed.create("user-1", { ...playInput, repeatWeeks: 3 });
  assert.deepEqual(weeklyBatches, [3]);
  await assert.rejects(
    () => allowed.create("user-1", { ...playInput, repeatWeeks: 3, entryFeeMinor: 500 }),
    (error: unknown) => error instanceof EventError && error.code === "EVENT_PAYMENTS_NOT_ENABLED",
  );
  assert.deepEqual(weeklyBatches, [3]);
});

test("Play referee search accepts the owner's confirmed pitch booking without a community", async () => {
  const lookup = "pitch-1";
  const service = new EventService(
    repositoryStub(() => assert.fail("Referee search must not create an event")),
    notCoach,
    approvedPlaces(),
    undefined,
    undefined,
    {
      getPlayableBooking: async (bookingId, actor) =>
        bookingId === lookup && actor === "owner"
          ? {
              placeId: "approved-pitch",
              startsAt: new Date("2030-04-03T12:30:00Z"),
              endsAt: new Date("2030-04-03T13:30:00Z"),
            }
          : null,
    },
  );
  await service.requirePlayRefereeSearchAccess("owner", { pitchBookingId: lookup });
  await assert.rejects(
    service.requirePlayRefereeSearchAccess("non-owner", { pitchBookingId: lookup }),
    { code: "PITCH_BOOKING_NOT_PLAYABLE" },
  );
  await assert.rejects(service.requirePlayRefereeSearchAccess("owner", {}), {
    code: "COMMUNITY_REQUIRED",
  });
});
