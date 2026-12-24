import { Router } from "express";
import { createRideDriverCardMemberRouter } from "./drivers/http/ride-driver-card.routes.js";
import {
  createRideDriverProfileMemberRouter,
  createRideDriverProfilePublicRouter,
} from "./drivers/http/ride-driver-profile.routes.js";
import { createRideParticipationMemberRouter } from "./matching/http/ride-participation.routes.js";
import { createRideRequestResponseRouter } from "./matching/http/ride-request-response.routes.js";
import {
  createRideOfferMemberRouter,
  createRideOfferPublicRouter,
} from "./offers/http/ride-offer.routes.js";
import { createRideCommunityInteractionRouter } from "./requests/http/ride-community-interaction.routes.js";
import {
  createRideRequestMemberRouter,
  createRideRequestPublicRouter,
} from "./requests/http/ride-request.routes.js";
import type { RideModule } from "./ride-module.js";
import { createRideContactRouter } from "./trip/http/ride-contact.routes.js";
import {
  createRideDirectionsMemberRouter,
  createRideDirectionsPublicRouter,
} from "./trip/http/ride-directions.routes.js";
import { createRideMeetingPointDirectionsRouter } from "./trip/http/ride-meeting-point-directions.routes.js";
import { createRidePickupDirectionsRouter } from "./trip/http/ride-pickup-directions.routes.js";
import { createRidePlannedRouteRouter } from "./trip/http/ride-planned-route.routes.js";
import {
  createRideTripMemberRouter,
  createRideTripPublicRouter,
} from "./trip/http/ride-trip.routes.js";

/** Everything a visitor may read under /rides. */
export function createRidePublicRouter(rides: RideModule): Router {
  const router = Router();
  router.use(
    createRideOfferPublicRouter({
      offers: rides.rideOfferService,
      vehiclePhotos: rides.rideVehiclePhotoService,
    }),
  );
  router.use(createRideRequestPublicRouter({ requests: rides.rideRequestService }));
  router.use(createRideTripPublicRouter({ locations: rides.rideLocationService }));
  router.use(createRideDirectionsPublicRouter(rides.rideDirectionsService));
  router.use(createRideDriverProfilePublicRouter(rides.rideDriverProfileService));
  return router;
}

/** Everything a signed-in member may do under /rides. */
export function createRideMemberRouter(rides: RideModule): Router {
  const router = Router();
  router.use(
    createRideOfferMemberRouter({
      offers: rides.rideOfferService,
      vehiclePhotos: rides.rideVehiclePhotoService,
    }),
  );
  router.use(createRideRequestMemberRouter({ requests: rides.rideRequestService }));
  router.use(createRideCommunityInteractionRouter(rides.rideCommunityInteractionService));
  router.use(
    createRideParticipationMemberRouter({ participations: rides.rideParticipationService }),
  );
  router.use(createRideRequestResponseRouter(rides.rideRequestResponseService));
  router.use(
    createRideTripMemberRouter({
      locations: rides.rideLocationService,
      meetingPoints: rides.rideMeetingPointService,
      mine: rides.rideMineService,
    }),
  );
  router.use(createRideContactRouter(rides.rideContactService));
  router.use(createRideDirectionsMemberRouter(rides.rideDirectionsService));
  router.use(createRidePickupDirectionsRouter(rides.ridePickupDirectionsService));
  router.use(createRideMeetingPointDirectionsRouter(rides.rideMeetingPointDirectionsService));
  router.use(createRidePlannedRouteRouter(rides.ridePlannedRouteService));
  router.use(createRideDriverProfileMemberRouter(rides.rideDriverProfileService));
  router.use(createRideDriverCardMemberRouter(rides.rideDriverCardService));
  return router;
}
