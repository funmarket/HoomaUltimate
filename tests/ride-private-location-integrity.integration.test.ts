import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Ride private-location tests");

const db = getDatabaseClient();
const migration = readFileSync(
  new URL(
    "../packages/database/prisma/migrations/20261201020000_ride_private_location_integrity/migration.sql",
    import.meta.url,
  ),
  "utf8",
);

test("private-location migration preserves legacy incomplete meeting points and enforces new values", async () => {
  const schema = `ride_location_${randomUUID().replaceAll("-", "")}`;
  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
    await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
    await tx.$executeRawUnsafe(
      'CREATE TABLE "RideMeetingPoint" ("label" TEXT NOT NULL, "latitude" DECIMAL(10,7), "longitude" DECIMAL(10,7))',
    );
    await tx.$executeRawUnsafe(
      'CREATE TABLE "RideOffer" ("id" TEXT PRIMARY KEY, "originAreaLabel" TEXT NOT NULL)',
    );
    await tx.$executeRawUnsafe(
      'CREATE TABLE "RideRequest" ("id" TEXT PRIMARY KEY, "pickupAreaLabel" TEXT NOT NULL)',
    );
    await tx.$executeRawUnsafe(
      'INSERT INTO "RideMeetingPoint" ("label", "latitude", "longitude") VALUES (\'Legacy incomplete\', 36.8, NULL)',
    );
    for (const statement of migration
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)) {
      await tx.$executeRawUnsafe(statement);
    }

    const legacy = await tx.$queryRawUnsafe<
      Array<{ label: string; latitude: number; longitude: number | null }>
    >('SELECT "label", "latitude", "longitude" FROM "RideMeetingPoint"');
    assert.equal(legacy.length, 1);
    assert.equal(legacy[0]?.longitude, null);

    await tx.$executeRawUnsafe(
      'INSERT INTO "RideMeetingPoint" ("label") VALUES (\'Legacy label only\')',
    );
    await tx.$executeRawUnsafe(
      'INSERT INTO "RideMeetingPoint" ("label", "latitude", "longitude") VALUES (\'Valid exact\', 36.8, 10.2)',
    );

    await tx.$executeRawUnsafe("SAVEPOINT invalid_pair");
    await assert.rejects(
      tx.$executeRawUnsafe(
        'INSERT INTO "RideMeetingPoint" ("label", "latitude") VALUES (\'Invalid new point\', 36.8)',
      ),
    );
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT invalid_pair");
    await tx.$executeRawUnsafe("SAVEPOINT invalid_range");
    await assert.rejects(
      tx.$executeRawUnsafe(
        'INSERT INTO "RideMeetingPoint" ("label", "latitude", "longitude") VALUES (\'Invalid range\', 91, 10)',
      ),
    );
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT invalid_range");
    await tx.$executeRawUnsafe("SAVEPOINT invalid_label");
    await assert.rejects(
      tx.$executeRawUnsafe(
        `INSERT INTO "RideMeetingPoint" ("label", "latitude", "longitude") VALUES ('   ', 36, 10)`,
      ),
    );
    await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT invalid_label");

    await tx.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
  });
});
