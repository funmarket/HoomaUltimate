// Shared nearby discovery: one bounds/trim primitive, consumed by Pitch, Places and Gear Up. The
// explicit device position travels in a private no-store body and is never persisted.
import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import {
  geographicBoundsFilter,
  geographicNearbySchema,
  nearestFirst,
  withinRadiusNearestFirst,
} from "../packages/contracts/src/geolocation/nearby.js";
import { createPlacesPublicRouter } from "../apps/api/src/modules/places/http/place.routes.js";
import { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";
import { GearUpProductService } from "../apps/api/src/modules/gear-up/application/gear-up-product.service.js";
import { PrismaGearUpRepository } from "../apps/api/src/modules/gear-up/infrastructure/prisma-gear-up.repository.js";
import { PrismaGearUpProductRepository } from "../apps/api/src/modules/gear-up/infrastructure/prisma-gear-up-product.repository.js";
import { GearUpService } from "../apps/api/src/modules/gear-up/application/gear-up.service.js";

test("bounds narrow by latitude and longitude, clamp at the poles and wrap the antimeridian", () => {
  const plain = geographicBoundsFilter({ lat: 36.8, lng: 10.18 }, 25);
  assert.ok("longitude" in plain);
  assert.ok(plain.latitude.gte < 36.8 && plain.latitude.lte > 36.8);
  assert.ok(plain.longitude.gte < 10.18 && plain.longitude.lte > 10.18);

  const pole = geographicBoundsFilter({ lat: 89.9, lng: 0 }, 50);
  assert.equal(pole.latitude.lte, 90);

  const east = geographicBoundsFilter({ lat: 0, lng: 179.9 }, 50);
  assert.ok("OR" in east);
  assert.deepEqual(Object.keys(east.OR[0]), ["longitude"]);
  const west = geographicBoundsFilter({ lat: 0, lng: -179.9 }, 50);
  assert.ok("OR" in west);
});

test("only coordinates inside the true radius survive, nearest first; unmapped items are dropped", () => {
  const at = (longitude: number | null) =>
    ({ latitude: 36.8, longitude }) as { latitude: number; longitude: number | null };
  const near = at(10.15);
  const nearer = at(10.1);
  const far = at(11);
  const unmapped = at(null);
  const kept = withinRadiusNearestFirst(
    [far, near, unmapped, nearer],
    { lat: 36.8, lng: 10.1 },
    25,
    (item) =>
      item.longitude === null ? null : { latitude: item.latitude, longitude: item.longitude },
  );
  assert.deepEqual(kept, [nearer, near]);
});

test("the nearby query is explicit, bounded and strict", () => {
  assert.ok(geographicNearbySchema.safeParse({ lat: 1, lng: 2, radiusKm: 25 }).success);
  assert.equal(geographicNearbySchema.safeParse({ lat: 1, lng: 2 }).success, false);
  assert.equal(geographicNearbySchema.safeParse({ lat: 91, lng: 2, radiusKm: 25 }).success, false);
  assert.equal(geographicNearbySchema.safeParse({ lat: 1, lng: 2, radiusKm: 501 }).success, false);
  assert.equal(
    geographicNearbySchema.safeParse({ lat: 1, lng: 2, radiusKm: 25, extra: 1 }).success,
    false,
  );
});

test("Places nearby asks the repository for bounded candidates, trims to the radius and caps results", async () => {
  const seen: unknown[] = [];
  const row = (id: string, longitude: number | null) => ({ id, latitude: 36.8, longitude });
  const service = new PlaceService(
    {
      listPublic: async (nearby?: unknown) => {
        seen.push(nearby);
        return [row("far", 12), row("near", 10.15), row("none", null), row("nearest", 10.1)];
      },
    } as never,
    {} as never,
    {} as never,
  );
  const query = { lat: 36.8, lng: 10.1, radiusKm: 25 };
  const result = await service.listPublicNearby(query);
  assert.deepEqual(seen, [query]);
  assert.deepEqual(
    result.map((place) => (place as { id: string }).id),
    ["nearest", "near"],
  );
});

test("Gear Up nearby services pass the position separately from the discovery filters", async () => {
  const shopCalls: unknown[][] = [];
  const shops = new GearUpService(
    {
      listPublic: async (...args: unknown[]) => {
        shopCalls.push(args);
        return [];
      },
    } as never,
    {} as never,
    {} as never,
    {} as never,
  );
  await shops.listPublicNearby({ lat: 36.8, lng: 10.1, offer: "GEAR", limit: 2 });
  assert.deepEqual(shopCalls, [
    [
      { offer: "GEAR", limit: 2 },
      { lat: 36.8, lng: 10.1 },
    ],
  ]);

  const productCalls: unknown[][] = [];
  const products = new GearUpProductService(
    {
      listPublic: async (...args: unknown[]) => {
        productCalls.push(args);
        return { items: [], nextCursor: null };
      },
    } as never,
    {} as never,
    {} as never,
  );
  await products.listPublicNearby({ lat: 36.8, lng: 10.1, featured: true, limit: 5, cursor: "5" });
  assert.deepEqual(productCalls, [
    [
      { featured: true, limit: 5, cursor: "5" },
      { lat: 36.8, lng: 10.1 },
    ],
  ]);
});

test("nearestFirst orders every item and keeps unlocated ones last in their original order", () => {
  const items = [
    { id: "unmapped-1", longitude: null },
    { id: "far", longitude: 12 },
    { id: "unmapped-2", longitude: null },
    { id: "near", longitude: 10.15 },
  ];
  const ordered = nearestFirst(items, { lat: 36.8, lng: 10.1 }, ({ longitude }) =>
    longitude === null ? null : { latitude: 36.8, longitude },
  );
  assert.deepEqual(
    ordered.map(({ id }) => id),
    ["near", "far", "unmapped-1", "unmapped-2"],
  );
});

const LOCATED_ORIGIN = { lat: 36.8, lng: 10.1 };
const decimal = (value: number | null) => (value === null ? null : { toNumber: () => value });

test("Gear Up shop distance order spans the whole eligible set before the page is cut", async () => {
  const eligible = [
    { placeId: "far", longitude: 12 },
    { placeId: "none", longitude: null },
    { placeId: "nearest", longitude: 10.1 },
    { placeId: "near", longitude: 10.15 },
  ];
  const pageReads: unknown[] = [];
  const db = {
    gearUpShop: {
      findMany: async (args: {
        where: { placeId?: { in: string[] }; moderationStatus?: string };
        take?: number;
      }) => {
        if (!args.where.placeId) {
          return eligible.map(({ placeId, longitude }) => ({
            placeId,
            place: { latitude: decimal(36.8), longitude: decimal(longitude) },
          }));
        }
        assert.equal(args.where.moderationStatus, "APPROVED");
        pageReads.push(args.where.placeId.in);
        return args.where.placeId.in
          .slice()
          .reverse()
          .map((placeId) => ({ placeId, place: { ownerships: [] } }));
      },
    },
    placeImage: { findMany: async () => [] },
  };
  const repository = new PrismaGearUpRepository(db as never, {} as never);
  // The nearest shops sit later in the default (updatedAt) order than the page size.
  await assert.rejects(() => repository.listPublic({ limit: 2 }, LOCATED_ORIGIN));
  assert.deepEqual(pageReads, [["nearest", "near"]]);
});

test("Gear Up product distance order uses the shop location and an offset cursor", async () => {
  const eligible = [
    { id: "p-far", longitude: 12 },
    { id: "p-near", longitude: 10.15 },
    { id: "p-none", longitude: null },
    { id: "p-nearest", longitude: 10.1 },
    { id: "p-near-2", longitude: 10.15 },
  ];
  const reads: string[][] = [];
  const db = {
    gearUpProduct: {
      findMany: async (args: { where: { id?: { in: string[] }; archivedAt?: null } }) => {
        if (!args.where.id) {
          return eligible.map(({ id, longitude }) => ({
            id,
            shop: { place: { latitude: decimal(36.8), longitude: decimal(longitude) } },
          }));
        }
        assert.equal(args.where.archivedAt, null);
        reads.push(args.where.id.in);
        return args.where.id.in.map((id) => ({ id }));
      },
    },
  };
  const repository = new PrismaGearUpProductRepository(db as never);
  // Rows are partial fakes, so mapping to the public listing is exercised through the ordering only.
  await assert.rejects(() => repository.listPublic({ limit: 2 }, LOCATED_ORIGIN));
  await assert.rejects(() => repository.listPublic({ limit: 2, cursor: "2" }, LOCATED_ORIGIN));
  await assert.rejects(() => repository.listPublic({ limit: 2, cursor: "4" }, LOCATED_ORIGIN));
  assert.deepEqual(reads, [["p-nearest", "p-near"], ["p-near-2", "p-far"], ["p-none"]]);
});

test("the Places nearby route never caches the position", async () => {
  const service = { listPublicNearby: async () => [] } as unknown as PlaceService;
  const app = express();
  app.use(express.json());
  app.use("/places", createPlacesPublicRouter(service, {} as never));
  const server = app.listen(0);
  try {
    const { port } = server.address() as { port: number };
    const response = await fetch(`http://127.0.0.1:${port}/places/nearby`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lat: 36.8, lng: 10.1, radiusKm: 25 }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  } finally {
    server.close();
  }
});
