BEGIN;

-- A separate match FK leaves the existing one-destination and coordinate checks intact.
-- NULL product is preserved legacy identity; a V2 trip must opt out of legacy context.

ALTER TABLE "RideOffer"
  ALTER COLUMN "context" DROP NOT NULL,
  ADD COLUMN "productId" "RideProductId",
  ADD COLUMN "matchEventId" TEXT,
  ADD CONSTRAINT "RideOffer_matchEventId_fkey" FOREIGN KEY ("matchEventId")
    REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "RideOffer_product_shape_check" CHECK (
    CASE WHEN "productId" IS NULL THEN
      "context" IS NOT NULL AND "matchEventId" IS NULL AND "compensationType" <> 'SPLIT_GAS'
    ELSE
      "context" IS NULL AND "productId" IN ('MATCHDAY_RIDE', 'HOOMA_RIDE', 'ON_MY_WAY', 'SPLIT_GAS')
      AND "eventId" IS NULL
      AND ("productId" NOT IN ('MATCHDAY_RIDE', 'HOOMA_RIDE') OR "destinationPlaceId" IS NOT NULL)
      AND ("customDestinationLabel" IS NULL OR length(btrim("customDestinationLabel")) <= 160)
      AND ("matchEventId" IS NULL OR "productId" = 'MATCHDAY_RIDE')
      AND (("productId" = 'SPLIT_GAS') = ("compensationType" = 'SPLIT_GAS'))
      AND ("compensationType" = 'FREE' OR "compensationCurrency" IS NOT NULL)
    END
  );

CREATE INDEX "RideOffer_productId_status_departureAt_id_idx"
  ON "RideOffer" ("productId", "status", "departureAt", "id");
CREATE INDEX "RideOffer_matchEventId_idx" ON "RideOffer" ("matchEventId");

ALTER TABLE "RideRequest"
  ALTER COLUMN "context" DROP NOT NULL,
  ADD COLUMN "productId" "RideProductId",
  ADD COLUMN "matchEventId" TEXT,
  ADD CONSTRAINT "RideRequest_matchEventId_fkey" FOREIGN KEY ("matchEventId")
    REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "RideRequest_product_shape_check" CHECK (
    CASE WHEN "productId" IS NULL THEN
      "context" IS NOT NULL AND "matchEventId" IS NULL AND "compensationType" <> 'SPLIT_GAS'
    ELSE
      "context" IS NULL AND "productId" IN ('MATCHDAY_RIDE', 'HOOMA_RIDE', 'REQUEST_RIDE')
      AND "eventId" IS NULL
      AND ("productId" NOT IN ('MATCHDAY_RIDE', 'HOOMA_RIDE') OR "destinationPlaceId" IS NOT NULL)
      AND ("customDestinationLabel" IS NULL OR length(btrim("customDestinationLabel")) <= 160)
      AND ("matchEventId" IS NULL OR "productId" = 'MATCHDAY_RIDE')
      AND (("productId" = 'SPLIT_GAS') = ("compensationType" = 'SPLIT_GAS'))
      AND ("compensationType" = 'FREE' OR "compensationCurrency" IS NOT NULL)
    END
  );

CREATE INDEX "RideRequest_productId_status_desiredDepartureAt_id_idx"
  ON "RideRequest" ("productId", "status", "desiredDepartureAt", "id");
CREATE INDEX "RideRequest_matchEventId_idx" ON "RideRequest" ("matchEventId");

-- Keep the old FREE/CASH behavior for legacy rows exactly as it was; product_shape_check
-- adds the explicit currency presence requirement for all V2 non-FREE terms.
ALTER TABLE "RideOffer"
  DROP CONSTRAINT "RideOffer_compensation_terms_check",
  ADD CONSTRAINT "RideOffer_compensation_terms_check" CHECK (
    ("compensationType" = 'FREE' AND "compensationAmountMinor" IS NULL
      AND "compensationCurrency" IS NULL AND "compensationBasis" IS NULL)
    OR ("compensationType" = 'CASH' AND "compensationAmountMinor" IS NOT NULL
      AND "compensationAmountMinor" > 0 AND "compensationCurrency" IN ('TND', 'EUR', 'USD')
      AND "compensationBasis" IS NOT NULL)
    OR ("compensationType" = 'SPLIT_GAS' AND "compensationAmountMinor" IS NOT NULL
      AND "compensationAmountMinor" > 0 AND "compensationCurrency" IS NOT NULL
      AND "compensationCurrency" IN ('TND', 'EUR', 'USD') AND "compensationBasis" IS NOT NULL
      AND "compensationBasis" = 'PER_SEAT')
  );

CREATE FUNCTION "guardRideProductIdentity"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."productId" IS DISTINCT FROM NEW."productId" THEN
    RAISE EXCEPTION 'Ride product identity is immutable'
      USING ERRCODE = '23514', CONSTRAINT = 'ride_product_identity_immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "RideOffer_product_identity_immutable"
  BEFORE UPDATE OF "productId" ON "RideOffer"
  FOR EACH ROW EXECUTE FUNCTION "guardRideProductIdentity"();
CREATE TRIGGER "RideRequest_product_identity_immutable"
  BEFORE UPDATE OF "productId" ON "RideRequest"
  FOR EACH ROW EXECUTE FUNCTION "guardRideProductIdentity"();

COMMIT;
