BEGIN;

-- Keep this bridge on the database when rolling back the application.
-- The structured writer targets venue; the legacy writer targets venueLabel.
CREATE FUNCTION "tournament_match_venue_compatibility"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_ARGV[0] = 'legacy' THEN
    -- A legacy replacement or explicit clear supersedes the structured choice.
    NEW."venue" := NULL;
  ELSIF TG_OP = 'UPDATE' OR NEW."venue" IS NOT NULL THEN
    NEW."venueLabel" := CASE NEW."venue"->>'kind'
      WHEN 'ADDRESS' THEN NEW."venue"->>'address'
      ELSE NEW."venue"->>'name'
    END;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "TournamentMatch_legacy_venue_write"
BEFORE UPDATE OF "venueLabel" ON "TournamentMatch"
FOR EACH ROW
-- The legacy form resends the unchanged label during a kickoff edit.
WHEN (
  OLD."venue" IS NOT DISTINCT FROM NEW."venue"
  AND OLD."venueLabel" IS DISTINCT FROM NEW."venueLabel"
)
EXECUTE FUNCTION "tournament_match_venue_compatibility"('legacy');

CREATE TRIGGER "TournamentMatch_structured_venue_write"
BEFORE INSERT OR UPDATE OF "venue" ON "TournamentMatch"
FOR EACH ROW EXECUTE FUNCTION "tournament_match_venue_compatibility"('structured');

-- Populate the rollback reader's label for any existing structured-only rows.
UPDATE "TournamentMatch" SET "venue" = "venue"
WHERE "venue" IS NOT NULL AND "venueLabel" IS NULL;

COMMIT;
