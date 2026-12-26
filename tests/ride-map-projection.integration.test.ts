import { createRideRepositories } from "../apps/api/src/modules/rides/ride-repositories.js";
import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient, PrismaClient } from "@hooma/database";
import { PrismaRideReferenceReader } from "../apps/api/src/modules/rides/shared/infrastructure/prisma-ride-reference.readers.js";

test("Ride map snapshot preserves canonical Place/Event geography and clears custom points on switching", async () => {
  const db = getDatabaseClient();
  const user = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `ride-map-${user.id}`,
      name: "Canonical venue",
      address: "Public venue address",
      suggestedByUserId: user.id,
      moderationStatus: "APPROVED",
      latitude: 36.8,
      longitude: 10.2,
    },
  });
  const event = await db.event.create({
    data: {
      timezone: "Africa/Tunis",
      createdByUserId: user.id,
      type: "WATCH",
      title: "Canonical event",
      startsAt: new Date(Date.now() + 3600000),
      placeId: place.id,
    },
  });
  const extraEventIds: string[] = [];
  const offers = createRideRepositories(db).offers;
  const reader = new PrismaRideReferenceReader(db);
  const offer = await offers.create(user.id, {
    destination: { type: "CUSTOM", customDestinationLabel: "Custom", latitude: 0, longitude: 0 },
    originAreaLabel: "Public area",
    departureAt: new Date(Date.now() + 3600000).toISOString(),
    totalSeats: 1,
  });
  try {
    assert.deepEqual((await reader.resolvePublicRideDestinationMapLocation(offer.id))?.location, {
      label: "Custom",
      latitude: 0,
      longitude: 0,
    });
    await offers.update(offer.id, user.id, { destination: { type: "PLACE", placeId: place.id } });
    assert.deepEqual((await reader.resolvePublicRideDestinationMapLocation(offer.id))?.location, {
      label: "Canonical venue",
      latitude: 36.8,
      longitude: 10.2,
    });
    let row = await db.rideOffer.findUniqueOrThrow({ where: { id: offer.id } });
    assert.equal(row.customDestinationLatitude, null);
    assert.equal(row.customDestinationLongitude, null);
    await offers.update(offer.id, user.id, {
      destination: { type: "CUSTOM", customDestinationLabel: "Other", latitude: 1, longitude: 2 },
    });
    await offers.update(offer.id, user.id, { destination: { type: "EVENT", eventId: event.id } });
    assert.deepEqual((await reader.resolvePublicRideDestinationMapLocation(offer.id))?.location, {
      label: "Canonical event",
      latitude: 36.8,
      longitude: 10.2,
    });
    row = await db.rideOffer.findUniqueOrThrow({ where: { id: offer.id } });
    assert.equal(row.customDestinationLatitude, null);
    // A private Play event's venue is not public for Offers either; opening it restores the map.
    const privateEvent = await db.event.create({
      data: {
        timezone: "Africa/Tunis",
        createdByUserId: user.id,
        type: "PLAY",
        title: "Private game",
        startsAt: new Date(Date.now() + 3600000),
        placeId: place.id,
        playDetails: {
          create: { pitchType: "FUTSAL", format: "FIVE_V_FIVE", visibility: "PRIVATE" },
        },
      },
    });
    try {
      await offers.update(offer.id, user.id, {
        destination: { type: "EVENT", eventId: privateEvent.id },
      });
      const hidden = await reader.resolvePublicRideDestinationMapLocation(offer.id);
      assert.equal(hidden?.location, null);
      assert.equal(hidden?.searchText, "Private game");
      await db.playEventDetails.update({
        where: { eventId: privateEvent.id },
        data: { visibility: "OPEN" },
      });
      assert.equal(
        (await reader.resolvePublicRideDestinationMapLocation(offer.id))?.location?.label,
        "Private game",
      );
      await offers.update(offer.id, user.id, {
        destination: { type: "EVENT", eventId: event.id },
      });
    } finally {
      extraEventIds.push(privateEvent.id);
    }
    await db.event.update({ where: { id: event.id }, data: { status: "CANCELLED" } });
    assert.equal((await reader.resolvePublicRideDestinationMapLocation(offer.id))?.location, null);
    await offers.update(offer.id, user.id, { destination: { type: "PLACE", placeId: place.id } });
    await db.place.update({ where: { id: place.id }, data: { archivedAt: new Date() } });
    assert.equal((await reader.resolvePublicRideDestinationMapLocation(offer.id))?.location, null);
  } finally {
    await db.rideOffer.delete({ where: { id: offer.id } });
    await db.event.deleteMany({ where: { id: { in: [event.id, ...extraEventIds] } } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.delete({ where: { id: user.id } });
  }
});

test("Request reads project only the authorized public destination point and never a private pickup", async () => {
  const db = getDatabaseClient();
  const owner = await db.user.create({ data: {} });
  const requests = createRideRepositories(db).requests;
  const place = await db.place.create({
    data: {
      slug: `ride-req-map-${owner.id}`,
      name: "Request venue",
      address: "Public venue address",
      suggestedByUserId: owner.id,
      moderationStatus: "APPROVED",
      latitude: 36.8,
      longitude: 10.2,
    },
  });
  const pendingPlace = await db.place.create({
    data: {
      slug: `ride-req-pending-${owner.id}`,
      name: "Unapproved venue",
      address: "Not public",
      suggestedByUserId: owner.id,
      moderationStatus: "PENDING",
      latitude: 1.1,
      longitude: 2.2,
    },
  });
  const event = await db.event.create({
    data: {
      timezone: "Africa/Tunis",
      createdByUserId: owner.id,
      type: "WATCH",
      title: "Request event",
      startsAt: new Date(Date.now() + 3600000),
      placeId: place.id,
    },
  });
  const base = {
    requesterUserId: owner.id,
    pickupAreaLabel: "Public pickup area",
    desiredDepartureAt: new Date(Date.now() + 3600000),
    passengerCount: 1,
    expiresAt: new Date(Date.now() + 7200000),
  };
  const ids: string[] = [];
  const extraEventIds: string[] = [];
  const make = async (data: Record<string, unknown>) => {
    const row = await db.rideRequest.create({ data: { ...base, ...data } as never });
    ids.push(row.id);
    return row.id;
  };
  try {
    const custom = await make({
      customDestinationLabel: "Custom stop",
      customDestinationLatitude: 36.5,
      customDestinationLongitude: 10.5,
      context: "GENERAL",
      endpointPolicy: "CURRENT_LOCATION_PICKUP",
      pickupLocationLabel: "My private spot",
      pickupLatitude: 12.3456789,
      pickupLongitude: 45.6789012,
    });
    const publicRead = await requests.getPublic(custom);
    assert.deepEqual(publicRead?.destinationLocation, {
      label: "Custom stop",
      latitude: 36.5,
      longitude: 10.5,
    });
    const publicJson = JSON.stringify(publicRead);
    assert.equal(publicJson.includes("12.3456789"), false);
    assert.equal(publicJson.includes("45.6789012"), false);
    assert.equal(publicJson.includes("My private spot"), false);
    const ownerRead = await requests.getForRequester(custom, owner.id);
    assert.deepEqual(ownerRead?.pickupLocation, {
      label: "My private spot",
      latitude: 12.3456789,
      longitude: 45.6789012,
    });
    assert.equal(ownerRead?.destinationLocation?.label, "Custom stop");
    assert.equal(await requests.getForRequester(custom, "someone-else"), null);

    const placeId = await make({ destinationPlaceId: place.id });
    assert.deepEqual((await requests.getPublic(placeId))?.destinationLocation, {
      label: "Request venue",
      latitude: 36.8,
      longitude: 10.2,
    });
    const eventId = await make({ eventId: event.id });
    assert.deepEqual((await requests.getPublic(eventId))?.destinationLocation, {
      label: "Request event",
      latitude: 36.8,
      longitude: 10.2,
    });

    // Never invented: no coordinates, unapproved place, cancelled event, archived place.
    const noCoordinates = await make({
      customDestinationLabel: "No point",
      pickupLocationLabel: "Private",
      pickupLatitude: 12.3456789,
      pickupLongitude: 45.6789012,
    });
    assert.equal((await requests.getPublic(noCoordinates))?.destinationLocation, null);
    const pendingId = await make({ destinationPlaceId: pendingPlace.id });
    assert.equal((await requests.getPublic(pendingId))?.destinationLocation, null);
    await db.event.update({ where: { id: event.id }, data: { status: "CANCELLED" } });
    assert.equal((await requests.getPublic(eventId))?.destinationLocation, null);
    await db.place.update({ where: { id: place.id }, data: { archivedAt: new Date() } });
    assert.equal((await requests.getPublic(placeId))?.destinationLocation, null);

    // A private Play event's venue is not public, so a Request never projects it.
    const privateEvent = await db.event.create({
      data: {
        timezone: "Africa/Tunis",
        createdByUserId: owner.id,
        type: "PLAY",
        title: "Private game",
        startsAt: new Date(Date.now() + 3600000),
        placeId: pendingPlace.id,
        playDetails: {
          create: { pitchType: "FUTSAL", format: "FIVE_V_FIVE", visibility: "PRIVATE" },
        },
      },
    });
    await db.place.update({
      where: { id: pendingPlace.id },
      data: { moderationStatus: "APPROVED" },
    });
    const privateId = await make({ eventId: privateEvent.id });
    assert.equal((await requests.getPublic(privateId))?.destinationLocation, null);
    await db.playEventDetails.update({
      where: { eventId: privateEvent.id },
      data: { visibility: "OPEN" },
    });
    assert.equal((await requests.getPublic(privateId))?.destinationLocation?.label, "Private game");
    extraEventIds.push(privateEvent.id);

    // Snapshot consistency: Prisma reads the Event and Place relations in separate statements, so
    // each single Request read must run in one RepeatableRead snapshot.
    const statements: string[] = [];
    const counted = new PrismaClient({ log: [{ emit: "event", level: "query" }] });
    (counted as unknown as { $on(e: string, f: (q: { query: string }) => void): void }).$on(
      "query",
      (q) => statements.push(q.query),
    );
    try {
      const countedRepo = createRideRepositories(counted).requests;
      const freshEventId = await make({ eventId: event.id });
      await db.event.update({ where: { id: event.id }, data: { status: "PUBLISHED" } });
      await db.place.update({ where: { id: place.id }, data: { archivedAt: null } });
      for (const read of [
        () => countedRepo.getPublic(freshEventId),
        () => countedRepo.getForRequester(freshEventId, owner.id),
      ]) {
        statements.length = 0;
        const result = await read();
        assert.equal(result?.destinationLocation?.label, "Request event");
        assert.ok(statements.some((q) => /REPEATABLE READ/i.test(q)));
      }
    } finally {
      await counted.$disconnect();
    }

    // List reads stay lean: the projection belongs to a single Request read only.
    const listed = await requests.listPublic({ limit: 50 } as never);
    assert.ok(listed.items.length > 0);
    assert.ok(listed.items.every((item) => item.destinationLocation === undefined));
  } finally {
    await db.rideRequest.deleteMany({ where: { id: { in: ids } } });
    await db.event.deleteMany({ where: { id: { in: [event.id, ...extraEventIds] } } });
    await db.place.deleteMany({ where: { id: { in: [place.id, pendingPlace.id] } } });
    await db.user.delete({ where: { id: owner.id } });
  }
});

test("near lists an Offer by its public destination only: a hidden venue or a far one never answers", async () => {
  const db = getDatabaseClient();
  const user = await db.user.create({ data: {} });
  const offers = createRideRepositories(db).offers;
  // A spot of its own for every run, so other Offers in the database stay out of the answer.
  const near = { latitude: -40 - Math.random() * 20, longitude: -100 - Math.random() * 20 };
  const venue = await db.place.create({
    data: {
      slug: `ride-near-${user.id}`,
      name: "Venue",
      address: "Public venue address",
      suggestedByUserId: user.id,
      moderationStatus: "APPROVED",
      latitude: near.latitude + 0.005,
      longitude: near.longitude,
    },
  });
  const event = await db.event.create({
    data: {
      timezone: "Africa/Tunis",
      createdByUserId: user.id,
      type: "PLAY",
      title: "Game",
      startsAt: new Date(Date.now() + 3600000),
      placeId: venue.id,
      playDetails: {
        create: { pitchType: "FUTSAL", format: "FIVE_V_FIVE", visibility: "PRIVATE" },
      },
    },
  });
  const post = async (destination: Parameters<typeof offers.create>[1]["destination"]) =>
    (
      await offers.create(user.id, {
        destination,
        originAreaLabel: "Area",
        departureAt: new Date(Date.now() + 3600000).toISOString(),
        totalSeats: 1,
      })
    ).id;
  const custom = (latitude: number) =>
    post({
      type: "CUSTOM",
      customDestinationLabel: "Address",
      latitude,
      longitude: near.longitude,
    });
  const found = async () =>
    (await offers.listPublic({ limit: 20, near })).items.map(({ id }) => id).sort();
  try {
    const address = await custom(near.latitude + 0.01);
    await custom(near.latitude + 0.05);
    const place = await post({ type: "PLACE", placeId: venue.id });
    const game = await post({ type: "EVENT", eventId: event.id });
    assert.deepEqual(await found(), [address, place].sort(), "a private game is not located");
    await db.playEventDetails.update({
      where: { eventId: event.id },
      data: { visibility: "OPEN" },
    });
    assert.deepEqual(await found(), [address, place, game].sort());
    await db.place.update({ where: { id: venue.id }, data: { archivedAt: new Date() } });
    assert.deepEqual(await found(), [address]);
  } finally {
    await db.rideOffer.deleteMany({ where: { driverUserId: user.id } });
    await db.event.delete({ where: { id: event.id } });
    await db.place.delete({ where: { id: venue.id } });
    await db.user.delete({ where: { id: user.id } });
  }
});
