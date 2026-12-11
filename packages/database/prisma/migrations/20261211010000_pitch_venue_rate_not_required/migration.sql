-- Pitch pricing lives on each field (ADR-073). The venue-wide hourly rate is no longer submitted
-- or required, so drop the rule that demanded it. The columns stay as submission history; they are
-- retired in a separate, separately authorized migration.
ALTER TABLE "PlaceCapability" DROP CONSTRAINT IF EXISTS "PlaceCapability_pitch_pricing_required";
ALTER TABLE "PlaceCapabilityApplication" DROP CONSTRAINT IF EXISTS "PlaceCapabilityApplication_pitch_pricing_required";
