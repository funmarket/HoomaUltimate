import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Ride migration integration tests");

const db = getDatabaseClient();

test("Ride M4 migrates populated legacy attempt histories and fails closed for old writers", async () => {
  const migration = await readFile(
    new URL(
      "../packages/database/prisma/migrations/20261213010000_ride_agreed_dropoff/migration.sql",
      import.meta.url,
    ),
    "utf8",
  );
  const schema = `ride_m4_${crypto.randomUUID().replaceAll("-", "")}`;
  await db.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
      await tx.$executeRawUnsafe(`
      CREATE TABLE "RideOffer" (
        "id" TEXT PRIMARY KEY, "context" TEXT, "eventId" TEXT, "destinationPlaceId" TEXT,
        "customDestinationLabel" TEXT, "customDestinationLatitude" DECIMAL, "customDestinationLongitude" DECIMAL,
        "originAreaLabel" TEXT, "originLocationLabel" TEXT, "originLatitude" DECIMAL, "originLongitude" DECIMAL,
        "originPlaceId" TEXT, "originEventId" TEXT, "departureAt" TIMESTAMP,
        "compensationType" TEXT, "compensationAmountMinor" INTEGER, "compensationCurrency" TEXT,
        "compensationBasis" TEXT, "vehicleMake" TEXT, "vehicleModel" TEXT, "vehicleColor" TEXT,
        "vehicleYear" INTEGER
      )`);
      await tx.$executeRawUnsafe(`
      CREATE TABLE "RideParticipation" (
        "id" TEXT PRIMARY KEY, "rideOfferId" TEXT NOT NULL, "passengerUserId" TEXT NOT NULL,
        "seatCount" INTEGER NOT NULL, "status" TEXT NOT NULL, "requestedAt" TIMESTAMP NOT NULL,
        "respondedAt" TIMESTAMP, "cancelledAt" TIMESTAMP, "cancelReason" TEXT,
        "driverConfirmedPickupAt" TIMESTAMP, "passengerConfirmedPickupAt" TIMESTAMP
      )`);
      await tx.$executeRawUnsafe(`
      CREATE TABLE "RideParticipationAttempt" (
        "id" TEXT PRIMARY KEY, "participationId" TEXT NOT NULL, "passengerUserId" TEXT NOT NULL,
        "seatCount" INTEGER NOT NULL, "requestedAt" TIMESTAMP NOT NULL, "respondedAt" TIMESTAMP,
        "cancelledAt" TIMESTAMP, "cancelReason" TEXT, "driverConfirmedPickupAt" TIMESTAMP,
        "passengerConfirmedPickupAt" TIMESTAMP, "supersededAt" TIMESTAMP NOT NULL
      )`);
      await tx.$executeRawUnsafe(`
      CREATE TABLE "RideOfferWaypoint" (
        "id" TEXT PRIMARY KEY, "rideOfferId" TEXT NOT NULL, "sequence" INTEGER NOT NULL,
        "placeId" TEXT, "areaLabel" TEXT NOT NULL
      )`);

      await tx.$executeRawUnsafe(`
      INSERT INTO "RideOffer" ("id", "departureAt") VALUES
        ('offer', NOW() + INTERVAL '1 day')`);
      await tx.$executeRawUnsafe(`
      INSERT INTO "RideParticipation" ("id", "rideOfferId", "passengerUserId", "seatCount", "status", "requestedAt") VALUES
        ('no-history', 'offer', 'u0', 1, 'REQUESTED', '2026-01-01T00:00:00Z'),
        ('one-history', 'offer', 'u1', 1, 'CANCELLED', '2026-01-02T00:00:00Z'),
        ('many-history', 'offer', 'u2', 1, 'CANCELLED', '2026-01-03T00:00:00Z'),
        ('independent-history', 'offer', 'u3', 1, 'ACCEPTED', '2026-01-04T00:00:00Z'),
        ('rebookable', 'offer', 'u4', 1, 'CANCELLED', '2026-01-05T00:00:00Z')`);
      await tx.$executeRawUnsafe(`
      INSERT INTO "RideParticipationAttempt" ("id", "participationId", "passengerUserId", "seatCount", "requestedAt", "supersededAt") VALUES
        ('one-a', 'one-history', 'u1', 1, '2026-01-01T00:00:00Z', NOW()),
        ('many-a', 'many-history', 'u2', 1, '2026-01-01T00:00:00Z', NOW()),
        ('many-b', 'many-history', 'u2', 1, '2026-01-02T00:00:00Z', NOW()),
        ('many-c', 'many-history', 'u2', 1, '2026-01-03T00:00:00Z', NOW()),
        ('ind-a', 'independent-history', 'u3', 1, '2026-01-01T00:00:00Z', NOW())`);

      for (const statement of splitSql(migration)) await tx.$executeRawUnsafe(statement);

      const attempts = await tx.$queryRawUnsafe<
        {
          id: string;
          participationId: string;
          attemptNumber: number;
          dropoffLabel: string | null;
          agreedTermsVersion: number | null;
        }[]
      >(
        `SELECT "id", "participationId", "attemptNumber", "dropoffLabel", "agreedTermsVersion" FROM "RideParticipationAttempt" ORDER BY "id"`,
      );
      assert.deepEqual(
        attempts.map(({ id, participationId, attemptNumber }) => [
          id,
          participationId,
          attemptNumber,
        ]),
        [
          ["ind-a", "independent-history", 1],
          ["many-a", "many-history", 1],
          ["many-b", "many-history", 2],
          ["many-c", "many-history", 3],
          ["one-a", "one-history", 1],
        ],
      );
      const live = await tx.$queryRawUnsafe<
        {
          id: string;
          attemptNumber: number;
          agreedTermsVersion: number | null;
          dropoffLabel: string | null;
        }[]
      >(
        `SELECT "id", "attemptNumber", "agreedTermsVersion", "dropoffLabel" FROM "RideParticipation" ORDER BY "id"`,
      );
      assert.deepEqual(
        live.map(({ id, attemptNumber }) => [id, attemptNumber]),
        [
          ["independent-history", 2],
          ["many-history", 4],
          ["no-history", 1],
          ["one-history", 2],
          ["rebookable", 1],
        ],
      );
      assert.ok(live.every((row) => row.agreedTermsVersion === null && row.dropoffLabel === null));
      assert.equal(attempts.length, 5, "the migration retains all historical attempts");
      assert.ok(
        attempts.every((row) => row.agreedTermsVersion === null && row.dropoffLabel === null),
      );
      const accepted = await tx.$queryRawUnsafe<{ status: string }[]>(
        `SELECT "status" FROM "RideParticipation" WHERE "id" = 'independent-history'`,
      );
      assert.equal(accepted[0]?.status, "ACCEPTED");

      const unique = await tx.$queryRawUnsafe<{ count: bigint }[]>(
        `SELECT COUNT(*) AS count FROM (SELECT DISTINCT "participationId", "attemptNumber" FROM "RideParticipationAttempt") a`,
      );
      assert.equal(Number(unique[0]?.count), 5);
      await tx.$executeRawUnsafe("SAVEPOINT duplicate_attempt");
      await assert.rejects(
        tx.$executeRawUnsafe(`
          INSERT INTO "RideParticipationAttempt" ("id", "participationId", "passengerUserId", "attemptNumber", "seatCount", "requestedAt", "supersededAt")
          VALUES ('duplicate-attempt', 'one-history', 'u1', 1, 1, NOW(), NOW())`),
      );
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT duplicate_attempt");

      // A pre-M4 writer omits the new sequence field. The migration derives one, but its attempt to reopen
      // the booking without fresh explicit agreement is rejected and leaves no partial history behind.
      await tx.$executeRawUnsafe("SAVEPOINT legacy_rebook");
      await tx.$executeRawUnsafe(`
      INSERT INTO "RideParticipationAttempt" ("id", "participationId", "passengerUserId", "seatCount", "requestedAt", "supersededAt")
      VALUES ('legacy-attempt', 'rebookable', 'u4', 1, '2026-01-05T00:00:00Z', NOW())`);
      await assert.rejects(
        tx.$executeRawUnsafe(
          `UPDATE "RideParticipation" SET "status" = 'REQUESTED' WHERE "id" = 'rebookable'`,
        ),
      );
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT legacy_rebook");
      const afterLegacy = await tx.$queryRawUnsafe<{ count: bigint; attemptNumber: number }[]>(
        `SELECT (SELECT COUNT(*) FROM "RideParticipationAttempt" WHERE "participationId" = 'rebookable') AS count,
        (SELECT "attemptNumber" FROM "RideParticipation" WHERE "id" = 'rebookable') AS "attemptNumber"`,
      );
      assert.equal(Number(afterLegacy[0]?.count), 0);
      assert.equal(afterLegacy[0]?.attemptNumber, 1);

      // New writers can book with explicit current terms and a known agreed drop-off.
      await tx.$executeRawUnsafe(`
      INSERT INTO "RideParticipation" ("id", "rideOfferId", "passengerUserId", "seatCount", "status", "requestedAt", "agreedTermsVersion", "dropoffLabel")
      VALUES ('new-booking', 'offer', 'u5', 1, 'REQUESTED', NOW(), 1, 'Final destination')`);
      await tx.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
    },
    { timeout: 30_000 },
  );
});

function splitSql(source: string): string[] {
  const statements: string[] = [];
  let current = "";
  let quote: "single" | "double" | null = null;
  let dollarTag: string | null = null;
  let lineComment = false;
  for (let index = 0; index < source.length; index++) {
    const char = source[index]!;
    const next = source[index + 1];
    if (lineComment) {
      current += char;
      if (char === "\n") lineComment = false;
      continue;
    }
    if (!quote && !dollarTag && char === "-" && next === "-") {
      current += char + next;
      index++;
      lineComment = true;
      continue;
    }
    if (dollarTag) {
      if (source.startsWith(dollarTag, index)) {
        current += dollarTag;
        index += dollarTag.length - 1;
        dollarTag = null;
      } else current += char;
      continue;
    }
    if (!quote && char === "$" && next === "$") {
      dollarTag = "$$";
      current += dollarTag;
      index++;
      continue;
    }
    if (quote) {
      current += char;
      if (
        (quote === "single" && char === "'" && next === "'") ||
        (quote === "double" && char === '"' && next === '"')
      ) {
        current += next;
        index++;
      } else if ((quote === "single" && char === "'") || (quote === "double" && char === '"'))
        quote = null;
      continue;
    }
    if (char === "'") quote = "single";
    else if (char === '"') quote = "double";
    if (char === ";") {
      if (current.trim()) statements.push(current.trim());
      current = "";
    } else current += char;
  }
  if (current.trim()) statements.push(current.trim());
  return statements;
}
