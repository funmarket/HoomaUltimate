-- Ride request driver responses: a driver's saved response to a published Ride Request.
-- Additive only. No existing Request is changed or backfilled; historical MATCHED rows stay unlinked.

-- CreateEnum
CREATE TYPE "RideRequestResponseStatus" AS ENUM ('OFFERED', 'ACCEPTED', 'REJECTED');

-- CreateTable
CREATE TABLE "RideRequestDriverResponse" (
    "id" TEXT NOT NULL,
    "rideRequestId" TEXT NOT NULL,
    "driverUserId" TEXT NOT NULL,
    "status" "RideRequestResponseStatus" NOT NULL DEFAULT 'OFFERED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),

    CONSTRAINT "RideRequestDriverResponse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RideRequestDriverResponse_rideRequestId_driverUserId_key" ON "RideRequestDriverResponse"("rideRequestId", "driverUserId");

-- CreateIndex
CREATE INDEX "RideRequestDriverResponse_rideRequestId_status_createdAt_idx" ON "RideRequestDriverResponse"("rideRequestId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "RideRequestDriverResponse_driverUserId_createdAt_id_idx" ON "RideRequestDriverResponse"("driverUserId", "createdAt", "id");

-- Integrity: at most one selected driver per Request, independent of application locking.
CREATE UNIQUE INDEX "RideRequestDriverResponse_one_accepted_per_request_key" ON "RideRequestDriverResponse"("rideRequestId") WHERE "status" = 'ACCEPTED';

-- AddForeignKey
ALTER TABLE "RideRequestDriverResponse" ADD CONSTRAINT "RideRequestDriverResponse_rideRequestId_fkey" FOREIGN KEY ("rideRequestId") REFERENCES "RideRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RideRequestDriverResponse" ADD CONSTRAINT "RideRequestDriverResponse_driverUserId_fkey" FOREIGN KEY ("driverUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
