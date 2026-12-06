-- Ride lift responses: a responder's "I can give you a lift" reply to one Ride request.
-- Additive only: creates one enum, one table, three indexes and two foreign keys.
-- Existing RideRequest and User rows are untouched; the table starts empty.

-- CreateEnum
CREATE TYPE "RideLiftResponseStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'SUPERSEDED');

-- CreateTable
CREATE TABLE "RideRequestLiftResponse" (
    "id" TEXT NOT NULL,
    "rideRequestId" TEXT NOT NULL,
    "responderUserId" TEXT NOT NULL,
    "status" "RideLiftResponseStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "RideRequestLiftResponse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RideRequestLiftResponse_rideRequestId_responderUserId_key" ON "RideRequestLiftResponse"("rideRequestId", "responderUserId");

-- CreateIndex
CREATE INDEX "RideRequestLiftResponse_rideRequestId_status_idx" ON "RideRequestLiftResponse"("rideRequestId", "status");

-- CreateIndex
CREATE INDEX "RideRequestLiftResponse_responderUserId_status_idx" ON "RideRequestLiftResponse"("responderUserId", "status");

-- AddForeignKey
ALTER TABLE "RideRequestLiftResponse" ADD CONSTRAINT "RideRequestLiftResponse_rideRequestId_fkey" FOREIGN KEY ("rideRequestId") REFERENCES "RideRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RideRequestLiftResponse" ADD CONSTRAINT "RideRequestLiftResponse_responderUserId_fkey" FOREIGN KEY ("responderUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
