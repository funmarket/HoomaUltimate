-- Record the authenticated account that registered a Place as a Gear Up store.
-- Nullable and not backfilled: Place.suggestedByUserId is the original Place submitter, not
-- necessarily the Gear Up applicant, so historical rows stay unknown.
ALTER TABLE "GearUpShop" ADD COLUMN "submittedByUserId" TEXT;

CREATE INDEX "GearUpShop_submittedByUserId_createdAt_idx" ON "GearUpShop"("submittedByUserId", "createdAt");

ALTER TABLE "GearUpShop" ADD CONSTRAINT "GearUpShop_submittedByUserId_fkey" FOREIGN KEY ("submittedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
