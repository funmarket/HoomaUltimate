CREATE TYPE "VenueListingKind" AS ENUM ('RENTAL', 'GYM', 'CLASS');
CREATE TYPE "VenueBookingState" AS ENUM ('PENDING', 'CONFIRMED', 'DECLINED', 'CANCELLED');
CREATE TYPE "VenuePaymentMethod" AS ENUM ('CASH', 'PAY_BY_PHONE', 'PAY_ON_SITE');

CREATE TABLE "VenueListing" (
    "id" TEXT NOT NULL,
    "publisherUserId" TEXT NOT NULL,
    "placeId" TEXT,
    "kind" "VenueListingKind" NOT NULL,
    "title" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "details" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VenueListing_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "VenueListing_physical_place_check" CHECK ("placeId" IS NOT NULL OR "kind" = 'CLASS'),
    CONSTRAINT "VenueListing_revision_check" CHECK ("revision" > 0)
);

CREATE TABLE "VenueQuote" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "listingRevision" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "selection" JSONB NOT NULL,
    "estimate" JSONB NOT NULL,
    CONSTRAINT "VenueQuote_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VenueBooking" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "resourceKey" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" "VenueBookingState" NOT NULL DEFAULT 'PENDING',
    "paymentMethod" "VenuePaymentMethod" NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "details" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VenueBooking_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "VenueBooking_interval_check" CHECK ("endsAt" > "startsAt"),
    CONSTRAINT "VenueBooking_quantity_check" CHECK ("quantity" BETWEEN 1 AND 500),
    CONSTRAINT "VenueBooking_revision_check" CHECK ("revision" > 0)
);

CREATE TABLE "VenueBookingChange" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "fromStatus" "VenueBookingState" NOT NULL,
    "toStatus" "VenueBookingState" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VenueBookingChange_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "VenueBookingChange_status_check" CHECK ("fromStatus" <> "toStatus")
);

CREATE INDEX "VenueListing_published_kind_id_idx" ON "VenueListing"("published", "kind", "id");
CREATE INDEX "VenueListing_activityId_id_idx" ON "VenueListing"("activityId", "id");
CREATE INDEX "VenueListing_placeId_id_idx" ON "VenueListing"("placeId", "id");
CREATE INDEX "VenueListing_publisherUserId_id_idx" ON "VenueListing"("publisherUserId", "id");
CREATE INDEX "VenueQuote_expiresAt_idx" ON "VenueQuote"("expiresAt");
CREATE UNIQUE INDEX "VenueBooking_quoteId_key" ON "VenueBooking"("quoteId");
CREATE UNIQUE INDEX "VenueBooking_userId_idempotencyKey_key" ON "VenueBooking"("userId", "idempotencyKey");
CREATE INDEX "VenueBooking_resourceKey_status_startsAt_endsAt_idx" ON "VenueBooking"("resourceKey", "status", "startsAt", "endsAt");
CREATE INDEX "VenueBooking_listingId_status_endsAt_idx" ON "VenueBooking"("listingId", "status", "endsAt");
CREATE INDEX "VenueBooking_listingId_id_idx" ON "VenueBooking"("listingId", "id");
CREATE INDEX "VenueBooking_userId_id_idx" ON "VenueBooking"("userId", "id");
CREATE UNIQUE INDEX "VenueBookingChange_bookingId_revision_key" ON "VenueBookingChange"("bookingId", "revision");

ALTER TABLE "VenueListing" ADD CONSTRAINT "VenueListing_publisherUserId_fkey" FOREIGN KEY ("publisherUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VenueListing" ADD CONSTRAINT "VenueListing_placeId_fkey" FOREIGN KEY ("placeId") REFERENCES "Place"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VenueQuote" ADD CONSTRAINT "VenueQuote_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "VenueListing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VenueBooking" ADD CONSTRAINT "VenueBooking_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "VenueListing"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VenueBooking" ADD CONSTRAINT "VenueBooking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VenueBookingChange" ADD CONSTRAINT "VenueBookingChange_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "VenueBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TYPE "UserNotificationContextType" ADD VALUE 'VENUE_BOOKING';
ALTER TYPE "UserNotificationType" ADD VALUE 'VENUE_BOOKING_REQUESTED';
ALTER TYPE "UserNotificationType" ADD VALUE 'VENUE_BOOKING_UPDATED';

CREATE TYPE "VenueChangeRequestKind" AS ENUM ('EXTENSION', 'CUSTOM');
CREATE TYPE "VenueChangeRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REFUSED', 'FOLLOW_UP', 'CANCELLED');

CREATE TABLE "VenueChangeRequest" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "kind" "VenueChangeRequestKind" NOT NULL,
    "status" "VenueChangeRequestStatus" NOT NULL DEFAULT 'PENDING',
    "message" TEXT,
    "additionalUnits" INTEGER,
    "proposedEndsAt" TIMESTAMP(3),
    "addedMinor" BIGINT,
    "totalMinor" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolvedByUserId" TEXT,
    CONSTRAINT "VenueChangeRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "VenueChangeRequest_kind_check" CHECK (
       ("kind" = 'CUSTOM' AND "message" IS NOT NULL AND "additionalUnits" IS NULL
         AND "proposedEndsAt" IS NULL AND "addedMinor" IS NULL AND "totalMinor" IS NULL) OR
       ("kind" = 'EXTENSION' AND "message" IS NULL AND "additionalUnits" IS NOT NULL
         AND "additionalUnits" BETWEEN 1 AND 13 AND "proposedEndsAt" IS NOT NULL
         AND "addedMinor" IS NOT NULL AND "addedMinor" >= 0 AND "totalMinor" IS NOT NULL
         AND "totalMinor" >= "addedMinor")
    ),
    CONSTRAINT "VenueChangeRequest_resolution_check" CHECK (
      ("status" = 'PENDING' AND "resolvedAt" IS NULL AND "resolvedByUserId" IS NULL) OR
      ("status" <> 'PENDING' AND "resolvedAt" IS NOT NULL AND "resolvedByUserId" IS NOT NULL)
    )
);

CREATE INDEX "VenueChangeRequest_bookingId_createdAt_idx" ON "VenueChangeRequest"("bookingId", "createdAt");
CREATE UNIQUE INDEX "VenueChangeRequest_one_pending_per_kind_idx"
    ON "VenueChangeRequest"("bookingId", "kind") WHERE "status" = 'PENDING';
ALTER TABLE "VenueChangeRequest" ADD CONSTRAINT "VenueChangeRequest_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "VenueBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
