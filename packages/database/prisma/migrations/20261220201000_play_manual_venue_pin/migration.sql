ALTER TABLE "PlayEventDetails"
  ADD COLUMN "venueLatitude" DOUBLE PRECISION,
  ADD COLUMN "venueLongitude" DOUBLE PRECISION,
  ADD CONSTRAINT "PlayEventDetails_venue_pin_complete_and_in_range"
    CHECK (
      ("venueLatitude" IS NULL AND "venueLongitude" IS NULL)
      OR (
        "venueLatitude" IS NOT NULL AND "venueLongitude" IS NOT NULL
        AND "venueLatitude" BETWEEN -90 AND 90
        AND "venueLongitude" BETWEEN -180 AND 180
      )
    );

-- Earlier API versions can still change a manual address without knowing about the pin.
-- Invalidate it through the Event write itself so rollback and later re-upgrade stay safe.
CREATE FUNCTION "clear_manual_play_pin_on_venue_change"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE "PlayEventDetails"
  SET "venueLatitude" = NULL, "venueLongitude" = NULL, "venueCountryCode" = NULL
  WHERE "eventId" = NEW.id AND "venueLatitude" IS NOT NULL;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Event_manual_play_venue_change"
AFTER UPDATE OF "address", "placeId" ON "Event"
FOR EACH ROW
WHEN (
  OLD."type" = 'PLAY' AND OLD."placeId" IS NULL
  AND (OLD."address" IS DISTINCT FROM NEW."address" OR OLD."placeId" IS DISTINCT FROM NEW."placeId")
)
EXECUTE FUNCTION "clear_manual_play_pin_on_venue_change"();
