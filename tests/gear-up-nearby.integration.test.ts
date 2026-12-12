// Real PostgreSQL: Gear Up distance ordering spans the whole eligible set and keeps public eligibility.
import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaGearUpProductRepository } from "../apps/api/src/modules/gear-up/infrastructure/prisma-gear-up-product.repository.js";
import { PrismaGearUpRepository } from "../apps/api/src/modules/gear-up/infrastructure/prisma-gear-up.repository.js";

const db = getDatabaseClient();
const origin = { lat: 36.8, lng: 10.1 };

test("shops and products are ordered by distance across the eligible set and stay eligible", async () => {
  const suffix = Date.now().toString(36);
  const user = await db.user.create({ data: {} });
  const shop = (
    key: string,
    longitude: number | null,
    status: "APPROVED" | "PENDING" = "APPROVED",
  ) =>
    db.place.create({
      data: {
        slug: `gu-nearby-${key}-${suffix}`,
        name: `Nearby ${key} ${suffix}`,
        address: `${key} Street ${suffix}`,
        city: "Tunis",
        latitude: longitude === null ? null : 36.8,
        longitude,
        moderationStatus: status,
        submissionOrigin: "OWNER",
        suggestedByUserId: user.id,
        discoveries: { create: { kind: "GEAR_UP" } },
        gearUpShop: {
          create: {
            moderationStatus: status,
            offerTypes: ["GEAR"],
            sports: ["FOOTBALL"],
            categories: ["BALLS"],
          },
        },
      },
    });
  // Created far-first so default (updatedAt desc) order is the reverse of distance order.
  const far = await shop("far", 12);
  const unlocated = await shop("unlocated", null);
  const near = await shop("near", 10.15);
  const nearest = await shop("nearest", 10.1);
  const pending = await shop("pending", 10.1, "PENDING");
  const placeIds = [far, unlocated, near, nearest, pending].map((place) => place.id);

  const shops = new PrismaGearUpRepository(db, {} as never);
  const products = new PrismaGearUpProductRepository(db);
  try {
    const page = await shops.listPublic({ q: suffix, limit: 2 }, origin);
    assert.deepEqual(
      page.map((item) => item.place.id),
      [nearest.id, near.id],
    );
    const all = await shops.listPublic({ q: suffix, limit: 10 }, origin);
    assert.deepEqual(
      all.map((item) => item.place.id),
      [nearest.id, near.id, far.id, unlocated.id],
    );

    for (const [placeId, title] of [
      [far.id, "Far ball"],
      [nearest.id, "Nearest ball"],
      [near.id, "Near ball"],
      [pending.id, "Pending ball"],
    ] as const) {
      await products.create(placeId, {
        title: `${title} ${suffix}`,
        brand: null,
        description: "Football ball.",
        sports: ["FOOTBALL"],
        category: "BALLS",
        price: null,
        currency: "TND",
      });
    }
    const first = await products.listPublic({ q: suffix, limit: 2 }, origin);
    assert.deepEqual(
      first.items.map((item) => item.title),
      [`Nearest ball ${suffix}`, `Near ball ${suffix}`],
    );
    assert.ok(first.nextCursor);
    assert.equal(first.items[0]?.shop.longitude, 10.1);
    const second = await products.listPublic(
      { q: suffix, limit: 2, cursor: first.nextCursor },
      origin,
    );
    assert.deepEqual(
      second.items.map((item) => item.title),
      [`Far ball ${suffix}`],
    );
    assert.equal(second.nextCursor, null);
  } finally {
    await db.gearUpProduct.deleteMany({ where: { shopPlaceId: { in: placeIds } } });
    await db.gearUpShop.deleteMany({ where: { placeId: { in: placeIds } } });
    await db.placeDiscovery.deleteMany({ where: { placeId: { in: placeIds } } });
    await db.place.deleteMany({ where: { id: { in: placeIds } } });
    await db.user.delete({ where: { id: user.id } });
  }
});
