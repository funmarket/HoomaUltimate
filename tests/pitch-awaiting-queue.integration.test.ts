import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaPitchBookingReadRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking-read.repository.js";

const db = getDatabaseClient();
const reads = new PrismaPitchBookingReadRepository(db, { findLinks: async () => new Map() });

test("the owner's awaiting count and paged queues read the existing reservations exactly", async () => {
  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const owner = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  const customer = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `awaiting-queue-${suffix}`,
      name: `Queue ${suffix}`,
      address: "1 Queue Road",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Queue Pitch",
          hourlyRateMinor: 1000,
          currency: "TND",
          reviewedByUserId: admin.id,
        },
      },
    },
    include: { capabilities: true },
  });
  const resource = await db.pitchResource.create({
    data: {
      pitchCapabilityId: place.capabilities[0]!.id,
      name: "Field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
    },
  });
  const day = 86_400_000;
  const make = (n: number, extra: Record<string, unknown> = {}) =>
    db.pitchBooking.create({
      data: {
        resourceId: resource.id,
        bookedByUserId: customer.id,
        startsAt: new Date(Date.now() + (n + 1) * day),
        endsAt: new Date(Date.now() + (n + 1) * day + 3_600_000),
        durationMinutes: 60,
        quotedPriceMinor: 0,
        quotedCurrency: "TND",
        idempotencyKey: `${suffix}-${n}`,
        createdAt: new Date(Date.UTC(2030, 0, 1 + n)),
        ...extra,
      },
    });
  try {
    const a = await make(0);
    const b = await make(1);
    const c = await make(2);
    const confirmed = await make(3, { confirmedAt: new Date(), confirmedByUserId: owner.id });
    const cancelled = await make(4, { status: "CANCELLED", cancelledAt: new Date() });

    assert.equal(await reads.countAwaitingForPlaceOwner(owner.id, place.id), 3);
    assert.equal(await reads.countAwaitingForPlaceOwner(outsider.id, place.id), null);
    assert.deepEqual(
      await reads.listForPlaceOwner(outsider.id, place.id, { view: "awaiting", limit: 20 }),
      { kind: "ACCESS_DENIED" },
    );

    // Awaiting: oldest first, paged by cursor with no gap or repeat.
    const first = await reads.listForPlaceOwner(owner.id, place.id, { view: "awaiting", limit: 2 });
    assert.equal(first.kind, "PAGE");
    if (first.kind !== "PAGE") return;
    assert.deepEqual(
      first.page.items.map((item) => item.id),
      [a.id, b.id],
    );
    assert.equal(first.page.nextCursor, b.id);
    const second = await reads.listForPlaceOwner(owner.id, place.id, {
      view: "awaiting",
      limit: 2,
      cursor: first.page.nextCursor!,
    });
    assert.equal(second.kind === "PAGE" && second.page.items.map((i) => i.id).join(), c.id);
    assert.equal(second.kind === "PAGE" && second.page.nextCursor, null);

    // Other: confirmed and cancelled only, newest start first; the awaiting cursor space is separate.
    const other = await reads.listForPlaceOwner(owner.id, place.id, { view: "other", limit: 20 });
    assert.deepEqual(other.kind === "PAGE" && other.page.items.map((item) => item.id), [
      cancelled.id,
      confirmed.id,
    ]);
    assert.deepEqual(
      await reads.listForPlaceOwner(owner.id, place.id, {
        view: "awaiting",
        limit: 20,
        cursor: confirmed.id,
      }),
      { kind: "INVALID_CURSOR" },
    );

    // Without a view the existing full history read is unchanged (all five, newest start first).
    const all = await reads.listForPlaceOwner(owner.id, place.id, { limit: 20 });
    assert.equal(all.kind === "PAGE" && all.page.items.length, 5);

    // Confirming moves a booking out of the count.
    await db.pitchBooking.update({ where: { id: a.id }, data: { confirmedAt: new Date() } });
    assert.equal(await reads.countAwaitingForPlaceOwner(owner.id, place.id), 2);
  } finally {
    await db.pitchBooking.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResource.delete({ where: { id: resource.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({
      where: { id: { in: [owner.id, admin.id, outsider.id, customer.id] } },
    });
  }
});
