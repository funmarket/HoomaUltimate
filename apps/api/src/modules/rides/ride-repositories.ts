import type { PrismaClient } from "@hooma/database";
import { PrismaRideParticipationRepository } from "./matching/infrastructure/prisma-ride-participation.repository.js";
import { PrismaRideRequestResponseRepository } from "./matching/infrastructure/prisma-ride-request-response.repository.js";
import { requestResponses } from "./matching/infrastructure/ride-request-responses.js";
import { offerSeats } from "./matching/infrastructure/ride-seat-changes.js";
import { PrismaRideOfferRepository } from "./offers/infrastructure/prisma-ride-offer.repository.js";
import { PrismaRideRequestRepository } from "./requests/infrastructure/prisma-ride-request.repository.js";
import {
  PrismaRideMeetingPointRepository,
  seatMeetingPoints,
} from "./trip/infrastructure/prisma-ride-meeting-point.repository.js";

/** The Ride lifecycle stores, each given what it needs from the area that owns the other rows. */
export function createRideRepositories(database: PrismaClient) {
  return {
    offers: new PrismaRideOfferRepository(database, offerSeats),
    requests: new PrismaRideRequestRepository(database, requestResponses),
    participations: new PrismaRideParticipationRepository(database, seatMeetingPoints),
    responses: new PrismaRideRequestResponseRepository(database),
    meetingPoints: new PrismaRideMeetingPointRepository(database),
  };
}
