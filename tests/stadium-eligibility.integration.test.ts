import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getDatabaseClient, type Prisma } from "@hooma/database";
import { PrismaFootballVenueReader } from "../apps/api/src/modules/places/infrastructure/prisma-football-venue.reader.js";

const db = getDatabaseClient();
const reader = new PrismaFootballVenueReader(db);

test("the Places football-venue reader requires a current reviewed capability and valid coordinates", async (t) => {
  const actor = await db.user.create({ data: {} });
  t.after(async () => {
    await db.$transaction([
      db.event.deleteMany({ where: { createdByUserId: actor.id } }),
      db.place.deleteMany({ where: { suggestedByUserId: actor.id } }),
      db.user.delete({ where: { id: actor.id } }),
    ]);
  });
  const pitch = {
    kind: "PITCH",
    status: "APPROVED",
    hourlyRateMinor: 100,
    currency: "TND",
  } as const;
  const stadium = {
    kind: "STADIUM",
    status: "APPROVED",
    reviewedAt: new Date(),
    reviewedByUserId: actor.id,
  } as const;
  type PlaceSetup = Partial<
    Pick<
      Prisma.PlaceUncheckedCreateInput,
      "moderationStatus" | "archivedAt" | "latitude" | "longitude" | "category"
    >
  >;
  const setup = (
    label: string,
    overrides: PlaceSetup,
    capabilities: Prisma.PlaceCapabilityCreateWithoutPlaceInput[],
  ) =>
    db.place.create({
      data: {
        slug: randomUUID(),
        name: label,
        address: "Synthetic Venue Address",
        suggestedByUserId: actor.id,
        moderationStatus: "APPROVED",
        latitude: 36.8,
        longitude: 10.2,
        ...overrides,
        capabilities: { create: capabilities },
      },
    });

  const cases = [
    ["pitch approved", {}, [pitch], "pitch"],
    ["stadium approved and reviewed", {}, [stadium], "stadium"],
    ["both independently approved", {}, [pitch, stadium], "both"],
    ["pending stadium", {}, [{ kind: "STADIUM", status: "PENDING" }], null],
    ["rejected stadium", {}, [{ ...stadium, status: "REJECTED" }], null],
    ["unreviewed stadium", {}, [{ ...stadium, reviewedAt: null }], null],
    ["unattributed stadium review", {}, [{ ...stadium, reviewedByUserId: null }], null],
    ["approved ordinary Place", {}, [], null],
    ["stadium category alone", { category: "STADIUM" }, [], null],
    ["pending Place", { moderationStatus: "PENDING" }, [stadium], null],
    ["rejected Place", { moderationStatus: "REJECTED" }, [pitch], null],
    ["archived Place", { archivedAt: new Date() }, [stadium], null],
    ["missing coordinates", { latitude: null, longitude: null }, [pitch], null],
    ["out-of-range latitude", { latitude: 90.01 }, [stadium], null],
    ["out-of-range longitude", { longitude: -180.01 }, [stadium], null],
    ["incomplete coordinate pair", { longitude: null }, [pitch], null],
    ["valid zeroes", { latitude: 0, longitude: 0 }, [stadium], "stadium"],
    ["valid endpoints", { latitude: -90, longitude: 180 }, [pitch], "pitch"],
  ] satisfies [
    string,
    PlaceSetup,
    Prisma.PlaceCapabilityCreateWithoutPlaceInput[],
    string | null,
  ][];

  for (const [label, overrides, capabilities, outcome] of cases) {
    await t.test(label, async () => {
      const venue = await setup(label, overrides, capabilities);
      const result = await reader.getEligible(venue.id);
      if (outcome === null) assert.equal(result, null);
      else
        assert.deepEqual(result, {
          placeId: venue.id,
          latitude: venue.latitude?.toNumber(),
          longitude: venue.longitude?.toNumber(),
          pitch: outcome !== "stadium",
          stadium: outcome !== "pitch",
        });
    });
  }

  const unrelated = await setup("Event venue", {}, []);
  await db.event.create({
    data: {
      createdByUserId: actor.id,
      placeId: unrelated.id,
      type: "PLAY",
      title: "Synthetic linked event",
      startsAt: new Date(),
    },
  });
  assert.equal(await reader.getEligible(unrelated.id), null);
  assert.equal(await reader.getEligible("nonexistent-place"), null);
  const changed = await setup("Changed review", {}, [stadium]);
  assert.ok(await reader.getEligible(changed.id));
  await db.placeCapability.update({
    where: { placeId_kind: { placeId: changed.id, kind: "STADIUM" } },
    data: { status: "REJECTED" },
  });
  assert.equal(await reader.getEligible(changed.id), null);
  await assert.rejects(db.placeCapability.create({ data: { placeId: changed.id, ...stadium } }), {
    code: "P2002",
  });
  await assert.rejects(
    db.placeCapability.create({
      data: { placeId: unrelated.id, kind: "PITCH", status: "APPROVED" },
    }),
    /PlaceCapability_pitch_pricing_required/,
  );
});
