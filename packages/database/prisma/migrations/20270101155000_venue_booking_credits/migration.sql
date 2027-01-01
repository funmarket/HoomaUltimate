ALTER TABLE "VenueBooking" ADD COLUMN "creditSourceId" TEXT;
ALTER TABLE "VenueBooking" ADD CONSTRAINT "VenueBooking_creditSourceId_fkey" FOREIGN KEY ("creditSourceId") REFERENCES "VenueBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "VenueBooking_creditSourceId_status_idx" ON "VenueBooking"("creditSourceId", "status");
CREATE TABLE "VenueGymVisit" (
  "bookingId" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "checkedInAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VenueGymVisit_pkey" PRIMARY KEY ("bookingId", "idempotencyKey"),
  CONSTRAINT "VenueGymVisit_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "VenueBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
