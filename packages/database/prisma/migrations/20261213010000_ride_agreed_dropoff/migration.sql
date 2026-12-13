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

-- Older API revisions do not know the new attempt fields. Derive the superseded attempt number from durable
-- history and copy the existing label/version. This avoids a missing-column-writer failure without inventing facts.
CREATE FUNCTION "ride_m4_fill_legacy_attempt"() RETURNS trigger AS $$
DECLARE
  current_label TEXT;
  current_terms_version INTEGER;
  next_attempt INTEGER;
BEGIN
  IF NEW."attemptNumber" IS NULL THEN
    SELECT "dropoffLabel", "agreedTermsVersion"
      INTO current_label, current_terms_version
      FROM "RideParticipation"
      WHERE "id" = NEW."participationId"
      FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Ride participation for archived attempt does not exist'
        USING ERRCODE = 'foreign_key_violation';
    END IF;
    SELECT COALESCE(MAX("attemptNumber"), 0) + 1
      INTO next_attempt
      FROM "RideParticipationAttempt"
      WHERE "participationId" = NEW."participationId";
    NEW."attemptNumber" := next_attempt;
    NEW."dropoffLabel" := COALESCE(NEW."dropoffLabel", current_label);
    NEW."agreedTermsVersion" := COALESCE(NEW."agreedTermsVersion", current_terms_version);
    -- The legacy writer cannot carry an explicit new agreement on its subsequent row update. Advance the
    -- counter here so that transition is recognized and rejected by the fail-closed agreement guard below.
    UPDATE "RideParticipation"
      SET "attemptNumber" = NEW."attemptNumber" + 1
      WHERE "id" = NEW."participationId";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "RideParticipationAttempt_fill_legacy_attempt"
  BEFORE INSERT ON "RideParticipationAttempt"
  FOR EACH ROW EXECUTE FUNCTION "ride_m4_fill_legacy_attempt"();

-- New bookings and rebookings must carry the version actually reviewed. Existing rows are not rewritten;
-- clients that predate M4 fail safely instead of silently creating an unversioned booking.
CREATE FUNCTION "ride_m4_require_explicit_agreement"() RETURNS trigger AS $$
DECLARE
  current_terms_version INTEGER;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT "termsVersion" INTO current_terms_version
      FROM "RideOffer" WHERE "id" = NEW."rideOfferId";
    IF NEW."agreedTermsVersion" IS NULL
       OR NEW."agreedTermsVersion" <> current_terms_version
       OR NEW."dropoffLabel" IS NULL THEN
      RAISE EXCEPTION 'Ride booking requires explicit review of current terms and drop-off'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'RideParticipation_explicit_agreement_check';
    END IF;
  ELSIF OLD."status" = 'CANCELLED' AND NEW."status" = 'REQUESTED' THEN
    SELECT "termsVersion" INTO current_terms_version
      FROM "RideOffer" WHERE "id" = NEW."rideOfferId";
    IF NEW."agreedTermsVersion" IS NULL
       OR NEW."agreedTermsVersion" <> current_terms_version
       OR NEW."dropoffLabel" IS NULL THEN
      RAISE EXCEPTION 'Ride booking requires explicit review of current terms and drop-off'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'RideParticipation_explicit_agreement_check';
    END IF;
    IF NEW."attemptNumber" <> OLD."attemptNumber" + 1 THEN
      RAISE EXCEPTION 'Ride rebooking requires a new reviewed attempt'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'RideParticipation_new_attempt_check';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "RideParticipation_require_explicit_agreement"
  BEFORE INSERT OR UPDATE OF "status" ON "RideParticipation"
  FOR EACH ROW EXECUTE FUNCTION "ride_m4_require_explicit_agreement"();

-- The database remains authoritative even while a pre-M4 API process is still draining. Old revisions cannot
-- change agreed Offer terms under a live booking; an allowed old-revision edit advances the version itself.
CREATE FUNCTION "ride_m4_guard_offer_terms"() RETURNS trigger AS $$
DECLARE
  terms_changed BOOLEAN;
BEGIN
  terms_changed := ROW(
    NEW."context", NEW."eventId", NEW."destinationPlaceId", NEW."customDestinationLabel",
    NEW."customDestinationLatitude", NEW."customDestinationLongitude", NEW."originAreaLabel",
    NEW."originLocationLabel", NEW."originLatitude", NEW."originLongitude", NEW."originPlaceId",
    NEW."originEventId", NEW."departureAt", NEW."compensationType", NEW."compensationAmountMinor",
    NEW."compensationCurrency", NEW."compensationBasis", NEW."vehicleMake", NEW."vehicleModel",
    NEW."vehicleColor", NEW."vehicleYear"
  ) IS DISTINCT FROM ROW(
    OLD."context", OLD."eventId", OLD."destinationPlaceId", OLD."customDestinationLabel",
    OLD."customDestinationLatitude", OLD."customDestinationLongitude", OLD."originAreaLabel",
    OLD."originLocationLabel", OLD."originLatitude", OLD."originLongitude", OLD."originPlaceId",
    OLD."originEventId", OLD."departureAt", OLD."compensationType", OLD."compensationAmountMinor",
    OLD."compensationCurrency", OLD."compensationBasis", OLD."vehicleMake", OLD."vehicleModel",
    OLD."vehicleColor", OLD."vehicleYear"
  );
  IF NOT terms_changed THEN RETURN NEW; END IF;
  IF EXISTS (
    SELECT 1 FROM "RideParticipation"
    WHERE "rideOfferId" = OLD."id" AND "status" IN ('REQUESTED', 'ACCEPTED')
  ) THEN
    RAISE EXCEPTION 'Ride Offer terms are locked while a requested or accepted seat exists'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'RideOffer_terms_locked_check';
  END IF;
  IF NEW."termsVersion" = OLD."termsVersion" THEN
    NEW."termsVersion" := OLD."termsVersion" + 1;
  ELSIF NEW."termsVersion" <> OLD."termsVersion" + 1 THEN
    RAISE EXCEPTION 'Ride Offer terms version must advance exactly once'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'RideOffer_terms_version_check';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "RideOffer_guard_m4_terms"
  BEFORE UPDATE ON "RideOffer"
  FOR EACH ROW EXECUTE FUNCTION "ride_m4_guard_offer_terms"();

-- Stop edits/removals/reordering are forbidden under a live seat. Appending is the sole allowed edit and uses
-- new rows only, preserving the stop sequence and snapshot the passenger reviewed.
CREATE FUNCTION "ride_m4_guard_waypoint_mutation"() RETURNS trigger AS $$
DECLARE
  offer_id TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    offer_id := NEW."rideOfferId";
  ELSE
    offer_id := OLD."rideOfferId";
  END IF;
  -- Serialize stop edits with both booking and Offer edits, which use this same parent-row lock.
  PERFORM 1 FROM "RideOffer" WHERE "id" = offer_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM "RideParticipation"
    WHERE "rideOfferId" = offer_id AND "status" IN ('REQUESTED', 'ACCEPTED')
  ) THEN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
      RAISE EXCEPTION 'Declared Ride stops cannot be changed under a live seat; append after existing stops'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'RideOfferWaypoint_terms_locked_check';
    END IF;
    IF NEW."sequence" <= COALESCE((
      SELECT MAX("sequence") FROM "RideOfferWaypoint" WHERE "rideOfferId" = offer_id
    ), -1) THEN
      RAISE EXCEPTION 'Declared Ride stops can only be appended after existing stops'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'RideOfferWaypoint_terms_locked_check';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "RideOfferWaypoint_guard_m4_terms"
  BEFORE INSERT OR UPDATE OR DELETE ON "RideOfferWaypoint"
  FOR EACH ROW EXECUTE FUNCTION "ride_m4_guard_waypoint_mutation"();
