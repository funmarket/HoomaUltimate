-- A class held at a Place is only public once a verified owner of that Place has approved it.
CREATE TYPE "VenueHostApproval" AS ENUM ('PENDING', 'APPROVED', 'REFUSED');
ALTER TABLE "VenueListing"
  ADD COLUMN "hostApproval" "VenueHostApproval",
  ADD COLUMN "hostDecidedByUserId" TEXT,
  ADD COLUMN "hostDecidedAt" TIMESTAMP(3),
  ADD COLUMN "creationKey" TEXT;

UPDATE "VenueListing" AS listing
SET "hostApproval" = 'PENDING'
WHERE listing."kind" = 'CLASS' AND listing."placeId" IS NOT NULL;

UPDATE "VenueListing" AS listing
SET "hostApproval" = 'APPROVED',
    "hostDecidedByUserId" = listing."publisherUserId",
    "hostDecidedAt" = CURRENT_TIMESTAMP
FROM "PlaceOwnership" AS ownership
WHERE listing."hostApproval" = 'PENDING'
  AND ownership."placeId" = listing."placeId"
  AND ownership."userId" = listing."publisherUserId"
  AND ownership."revokedAt" IS NULL;

ALTER TABLE "VenueListing"
  ADD CONSTRAINT "VenueListing_host_approval_check" CHECK (
    ("hostApproval" IS NOT NULL) = ("kind" = 'CLASS' AND "placeId" IS NOT NULL)
  ),
  ADD CONSTRAINT "VenueListing_host_decision_check" CHECK (
    (COALESCE("hostApproval", 'PENDING') = 'PENDING')
      = ("hostDecidedByUserId" IS NULL AND "hostDecidedAt" IS NULL)
  ),
  ADD CONSTRAINT "VenueListing_hostDecidedByUserId_fkey"
    FOREIGN KEY ("hostDecidedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "VenueListing_publisherUserId_creationKey_key"
  ON "VenueListing"("publisherUserId", "creationKey");

-- An undecided request holds capacity only until this time.
ALTER TABLE "VenueBooking"
  ADD COLUMN "expiresAt" TIMESTAMP(3);
UPDATE "VenueBooking"
SET "expiresAt" = LEAST("createdAt" + INTERVAL '48 hours', "startsAt");
ALTER TABLE "VenueBooking" ALTER COLUMN "expiresAt" SET NOT NULL;
CREATE INDEX "VenueBooking_listingId_createdAt_id_idx" ON "VenueBooking"("listingId", "createdAt", "id");
CREATE INDEX "VenueBooking_userId_createdAt_id_idx" ON "VenueBooking"("userId", "createdAt", "id");

-- The request contract allows a 30-night stay, so an extension can add up to 29 units.
ALTER TABLE "VenueChangeRequest" DROP CONSTRAINT "VenueChangeRequest_kind_check";
ALTER TABLE "VenueChangeRequest" ADD CONSTRAINT "VenueChangeRequest_kind_check" CHECK (
  ("kind" = 'CUSTOM' AND "message" IS NOT NULL AND "additionalUnits" IS NULL
    AND "proposedEndsAt" IS NULL AND "addedMinor" IS NULL AND "totalMinor" IS NULL) OR
  ("kind" = 'EXTENSION' AND "message" IS NULL AND "additionalUnits" IS NOT NULL
    AND "additionalUnits" BETWEEN 1 AND 29 AND "proposedEndsAt" IS NOT NULL
    AND "addedMinor" IS NOT NULL AND "addedMinor" >= 0 AND "totalMinor" IS NOT NULL
    AND "totalMinor" >= "addedMinor")
);
