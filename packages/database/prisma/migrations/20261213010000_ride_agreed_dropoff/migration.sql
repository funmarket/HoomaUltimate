-- Ride M4: custom stop coordinates, agreed drop-off snapshot, booking-terms version, attempt counter.
-- Additive and nullable (or defaulted); no row is rewritten except the attempt-number backfill, which only
-- counts rows that already exist. Seats booked before this migration keep a NULL drop-off: unknown, not guessed.

ALTER TABLE "RideOffer" ADD COLUMN "termsVersion" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "RideOfferWaypoint"
  ADD COLUMN "latitude" DECIMAL(10,7),
  ADD COLUMN "longitude" DECIMAL(10,7),
  ADD CONSTRAINT "RideOfferWaypoint_coordinates_pair_check"
    CHECK (("latitude" IS NULL) = ("longitude" IS NULL)),
  ADD CONSTRAINT "RideOfferWaypoint_coordinates_range_check"
    CHECK ("latitude" IS NULL OR ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180)),
  ADD CONSTRAINT "RideOfferWaypoint_coordinates_custom_check"
    CHECK ("latitude" IS NULL OR "placeId" IS NULL);

ALTER TABLE "RideParticipation"
  ADD COLUMN "attemptNumber" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "dropoffLabel" TEXT,
  ADD COLUMN "dropoffLatitude" DECIMAL(10,7),
  ADD COLUMN "dropoffLongitude" DECIMAL(10,7),
  ADD COLUMN "dropoffPlaceId" TEXT,
  ADD COLUMN "agreedTermsVersion" INTEGER,
  ADD CONSTRAINT "RideParticipation_attemptNumber_check" CHECK ("attemptNumber" >= 1),
  ADD CONSTRAINT "RideParticipation_dropoff_pair_check"
    CHECK (("dropoffLatitude" IS NULL) = ("dropoffLongitude" IS NULL)),
  ADD CONSTRAINT "RideParticipation_dropoff_range_check"
    CHECK ("dropoffLatitude" IS NULL OR ("dropoffLatitude" BETWEEN -90 AND 90 AND "dropoffLongitude" BETWEEN -180 AND 180)),
  ADD CONSTRAINT "RideParticipation_dropoff_label_check"
    CHECK ("dropoffLabel" IS NULL OR length(btrim("dropoffLabel")) > 0),
  ADD CONSTRAINT "RideParticipation_dropoff_point_label_check"
    CHECK ("dropoffLatitude" IS NULL OR "dropoffLabel" IS NOT NULL);

ALTER TABLE "RideParticipationAttempt"
  ADD COLUMN "attemptNumber" INTEGER,
  ADD COLUMN "dropoffLabel" TEXT,
  ADD COLUMN "agreedTermsVersion" INTEGER;

-- Existing superseded attempts are numbered in their recorded order per participation; the live row then
-- continues after them. Only existing rows are counted.
UPDATE "RideParticipationAttempt" a
SET "attemptNumber" = n.rn
FROM (
  SELECT id, row_number() OVER (PARTITION BY "participationId" ORDER BY "requestedAt", id) AS rn
  FROM "RideParticipationAttempt"
) n
WHERE a.id = n.id;

UPDATE "RideParticipation" p
SET "attemptNumber" = c.total + 1
FROM (
  SELECT "participationId", count(*)::int AS total FROM "RideParticipationAttempt" GROUP BY "participationId"
) c
WHERE p.id = c."participationId";

ALTER TABLE "RideParticipationAttempt"
  ALTER COLUMN "attemptNumber" SET NOT NULL,
  ADD CONSTRAINT "RideParticipationAttempt_attemptNumber_check" CHECK ("attemptNumber" >= 1);

CREATE UNIQUE INDEX "RideParticipationAttempt_participationId_attemptNumber_key"
  ON "RideParticipationAttempt"("participationId", "attemptNumber");

ALTER TABLE "RideParticipation"
  ADD CONSTRAINT "RideParticipation_agreedTermsVersion_check"
    CHECK ("agreedTermsVersion" IS NULL OR "agreedTermsVersion" >= 1);

ALTER TABLE "RideParticipationAttempt"
  ADD CONSTRAINT "RideParticipationAttempt_agreedTermsVersion_check"
    CHECK ("agreedTermsVersion" IS NULL OR "agreedTermsVersion" >= 1);

-- M4 writes are owned by the canonical Ride repository. Offer edits and booking/rebooking share its Offer-row
-- lock; API input names the version it reviewed. Release this additive schema only after every pre-M4 API
-- process is drained. Keep schema-level shape, range, not-null and uniqueness constraints here; do not install
-- row triggers that duplicate Ride policy or interfere with database-owned cascades.
