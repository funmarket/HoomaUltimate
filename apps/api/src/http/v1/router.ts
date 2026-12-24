import { createDiscoveryMemberRouter } from "../../modules/discovery/http/discovery.routes.js";
import { createPhoneMemberRouter } from "../../modules/identity/http/phone.routes.js";
import {
  createRideContactRouter,
  createRideDriverPhoneGate,
} from "../../modules/rides/http/ride-contact.routes.js";
import { asyncHandler } from "../middleware/async-handler.js";
import {
  createRefereeInviteClaimRouter,
  createRefereeInviteOrganizerRouter,
} from "../../modules/officiating/http/referee-invite.routes.js";
import { getAuth } from "../../modules/identity/http/auth-request.js";
import { createTeamGameOfficiatingRouter } from "../../modules/teams/http/team-game-officiating.routes.js";
import { createRideMeetingPointDirectionsRouter } from "../../modules/rides/http/ride-meeting-point-directions.routes.js";
import { createRidePlannedRouteRouter } from "../../modules/rides/http/ride-planned-route.routes.js";
import { createRidePickupDirectionsRouter } from "../../modules/rides/http/ride-pickup-directions.routes.js";
import { createRideDirectionsMemberRouter } from "../../modules/rides/http/ride-directions.routes.js";
import { createPitchOwnerProfileMemberRouter } from "../../modules/pitch/http/pitch-owner-profile.routes.js";
import { createNotificationDeliveryRouter } from "../../modules/notifications/http/notification-delivery.routes.js";
import { Router } from "express";
import type { ApiConfig } from "@hooma/config";
import type { AppContainer } from "../../bootstrap/container.js";
import { createApiRateLimitMiddleware } from "../rate-limit/api-rate-limit.middleware.js";
import { requireAuthentication } from "../../modules/identity/http/auth.middleware.js";
import { createIdentityMemberRouter } from "../../modules/identity/http/identity.member.routes.js";
import { createPlatformAdminRouter } from "../../modules/platform-admin/http/platform-admin.routes.js";
import { createVenueDirectionsMemberRouter } from "../../modules/routing/http/venue-directions.routes.js";
import { createPlacesMemberRouter } from "../../modules/places/http/place.routes.js";
import { createPitchMemberRouter } from "../../modules/pitch/http/pitch.routes.js";
import { createCommunityMemberRouter } from "../../modules/communities/http/community.routes.js";
import { createAthletesMemberRouter } from "../../modules/athletes/http/athletes.routes.js";
import { createTeamMemberRouter } from "../../modules/teams/http/team.routes.js";
import { createTeamGameListRouter } from "../../modules/teams/http/team-game-list.routes.js";
import { createTeamGameCheckInRouter } from "../../modules/teams/http/team-game-check-in.routes.js";
import { createTeamGameLifecycleRouter } from "../../modules/teams/http/team-game-lifecycle.routes.js";
import { createTeamJoinRequestRouter } from "../../modules/teams/http/team-join-request.routes.js";
import { createTeamGameGuestRouter } from "../../modules/teams/http/team-game-guest.routes.js";
import { createTeamGameSquadRouter } from "../../modules/teams/http/team-game-squad.routes.js";
import { createTeamDisciplineRouter } from "../../modules/teams/http/team-discipline.routes.js";
import { createTeamGameScheduleRouter } from "../../modules/teams/http/team-game-schedule.routes.js";
import { createTeamGameMatchWhistleRouter } from "../../modules/teams/http/team-game-match-whistle.routes.js";
import { createTeamGameTacticsRouter } from "../../modules/teams/http/team-game-tactics.routes.js";
import { createEventShareMemberRouter } from "../../modules/events/http/event-share.routes.js";
import { createEventMemberRouter } from "../../modules/events/http/event.routes.js";
import { createTournamentMemberRouter } from "../../modules/tournaments/http/tournament.routes.js";
import { createRefereeBoardRouter } from "../../modules/officiating/http/referee-board.routes.js";
import { createRefereeHireRouter } from "../../modules/officiating/http/referee-hire.routes.js";
import { createRefereeCenterRouter } from "../../modules/officiating/http/referee-center.routes.js";
import { createPrivateRefereeFixtureRouter } from "../../modules/officiating/http/private-referee-fixture.routes.js";
import { createGamerMemberRouter } from "../../modules/gamers/http/gamer.routes.js";
import { createTrainingRouter } from "../../modules/training/http/training.routes.js";
import { createArenaEnrollmentRouter } from "../../modules/arena/http/arena-enrollment.routes.js";
import { createPlayMemberRouter } from "../../modules/play/http/play.routes.js";
import { createRequestMemberRouter } from "../../modules/requests/http/request.routes.js";
import { createRideCommunityInteractionRouter } from "../../modules/rides/http/ride-community-interaction.routes.js";
import { createLocationMemberRouter } from "../../modules/geolocation/http/location.routes.js";
import { createRideMemberRouter } from "../../modules/rides/http/ride.routes.js";
import { createRideDriverProfileMemberRouter } from "../../modules/rides/http/ride-driver-profile.routes.js";
import {
  createRideDriverCardMemberRouter,
  createRideDriverCardAdminRouter,
} from "../../modules/rides/http/ride-driver-card.routes.js";
import { createRideRequestResponseRouter } from "../../modules/rides/http/ride-request-response.routes.js";
import { createWhistleRouter } from "../../modules/whistle/http/whistle.routes.js";
import { createUserNotificationRouter } from "../../modules/notifications/http/user-notification.routes.js";
import { createGearUpMemberRouter } from "../../modules/gear-up/http/gear-up.routes.js";
import { createDonationMemberRouter } from "../../modules/donations/http/donation.routes.js";
import { createFundraisingMemberRouter } from "../../modules/fundraising/http/fundraising.routes.js";

export function createMemberV1Router(container: AppContainer, config: ApiConfig): Router {
  const router = Router();
  router.use(requireAuthentication(container.identityService, config));
  router.use(
    createApiRateLimitMiddleware(container.apiRateLimiter, {
      bucket: "member",
      identity: "authenticated-user",
    }),
  );
  router.use(
    createIdentityMemberRouter(
      container.identityService,
      config,
      container.passwordRecoveryService,
      container.avatarService,
    ),
  );
  router.use(
    "/admin",
    createPlatformAdminRouter(
      container.platformAdminService,
      container.identityAdminService,
      container.placeService,
      container.pitchModerationService,
      container.gamerMatchService,
      container.gearUpService,
      container.gearUpSettingsService,
      container.pageBannerService,
    ),
  );
  router.use(
    "/admin/rides/driver-card",
    createRideDriverCardAdminRouter(
      container.rideDriverCardService,
      container.rideDriverProfileService,
    ),
  );
  router.use("/pitch", createPitchOwnerProfileMemberRouter(container.pitchOwnerProfileService));
  router.use(
    "/places",
    createPlacesMemberRouter(container.placeService, container.placeMediaService),
  );
  router.use(
    "/places",
    createVenueDirectionsMemberRouter(container.placeDirectionsService, "placeId"),
  );
  router.use(
    "/pitch",
    createPitchMemberRouter(
      container.pitchSuggestionService,
      container.pitchOwnerService,
      container.pitchResourceService,
      container.pitchScheduleService,
      container.pitchRateService,
      container.pitchBookingService,
      container.pitchCalendarService,
      container.pitchAvailabilityWatchService,
      container.pitchBookingShareService,
      container.pitchShareTargetService,
    ),
  );
  router.use(
    "/pitch",
    createVenueDirectionsMemberRouter(container.pitchDirectionsService, "placeId"),
  );
  router.use(
    "/gear-up/shops",
    createVenueDirectionsMemberRouter(container.gearUpDirectionsService, "placeId"),
  );
  router.use(
    "/gear-up",
    createGearUpMemberRouter(
      container.gearUpService,
      container.gearUpProductService,
      container.gearUpProductMediaService,
      container.gearUpSettingsService,
    ),
  );
  router.use(
    "/communities",
    createCommunityMemberRouter(
      container.communityService,
      container.communityIdentityMediaService,
    ),
  );
  router.use(
    "/athletes",
    createAthletesMemberRouter(
      container.athletesService,
      container.athletesPhotoService,
      container.athletesCalendarService,
      container.athletesIdentityMediaService,
    ),
  );
  // Match Whistle shares the account-wide Whistle read/write burst buckets with /whistles.
  router.use(
    "/teams/games/:gameId/match-whistle",
    createApiRateLimitMiddleware(container.apiRateLimiter, {
      bucket: "whistle-read",
      identity: "authenticated-user",
      methods: ["GET"],
      limit: config.API_RATE_LIMIT_WHISTLE_READ_MAX_REQUESTS,
    }),
    createApiRateLimitMiddleware(container.apiRateLimiter, {
      bucket: "whistle-write",
      identity: "authenticated-user",
      methods: ["POST"],
      limit: config.API_RATE_LIMIT_WHISTLE_WRITE_MAX_REQUESTS,
    }),
  );
  if (container.teamGameOfficiating) {
    router.use("/teams", createTeamGameOfficiatingRouter(container.teamGameOfficiating.teams));
    router.use(
      "/teams",
      createRefereeBoardRouter(container.teamGameOfficiating.service, "TEAM_GAME"),
    );
  }
  router.use("/teams", createTeamGameTacticsRouter(container.teamGameTacticsService));
  router.use("/teams", createTeamGameMatchWhistleRouter(container.teamGameMatchWhistleService));
  router.use("/teams", createTeamGameScheduleRouter(container.teamGameScheduleService));
  router.use("/teams", createTeamDisciplineRouter(container.teamDisciplineService));
  router.use("/teams", createTeamGameSquadRouter(container.teamGameSquadService));
  router.use("/teams", createTeamGameGuestRouter(container.teamGameGuestService));
  router.use("/teams", createTeamJoinRequestRouter(container.teamJoinRequestService));
  router.use("/teams", createTeamGameLifecycleRouter(container.teamGameLifecycleService));
  router.use("/teams", createTeamGameCheckInRouter(container.teamGameCheckInService));
  router.use("/teams", createTeamGameListRouter(container.teamGameListService));
  router.use(
    "/teams",
    createTeamMemberRouter(container.teamService, container.teamIdentityMediaService),
  );
  router.use("/events", createRefereeInviteOrganizerRouter(container.refereeInvites));
  router.use("/referee-invites", createRefereeInviteClaimRouter(container.refereeInvites));
  router.use("/events", createRefereeBoardRouter(container.playOfficiating, "PLAY"));
  router.use("/events", createEventShareMemberRouter(container.eventShareService));
  router.use(
    "/events",
    createEventMemberRouter(
      container.eventService,
      container.watchCulturalPosterService,
      container.watchMatchLogoService,
      container.identityService,
      container.playOfficiating,
    ),
  );
  router.use(
    "/gamers",
    createGamerMemberRouter(container.gamerService, container.gamerMatchService),
  );
  router.use("/tournaments", createTournamentMemberRouter(container.tournamentService));
  router.get(
    "/officiating/records/games/:gameId",
    asyncHandler(async (req, res) => {
      res.setHeader("Cache-Control", "private, no-store");
      res.json(
        await container.sportingRecords.teamGameScore(
          String(req.params.gameId),
          getAuth(req).userId,
        ),
      );
    }),
  );
  router.get(
    "/officiating/records/teams/:teamId",
    asyncHandler(async (req, res) => {
      const records = await container.sportingRecords.teamMatchRecords(
        String(req.params.teamId),
        getAuth(req).userId,
      );
      res.setHeader("Cache-Control", "private, no-store");
      if (!records) {
        res.status(404).json({
          error: {
            code: "TEAM_NOT_FOUND",
            message: "Team records unavailable",
          },
        });
        return;
      }
      res.json(records);
    }),
  );
  router.get(
    "/officiating/records/me",
    asyncHandler(async (req, res) => {
      res.setHeader("Cache-Control", "private, no-store");
      res.json(await container.sportingRecords.playerMatchRecords(getAuth(req).userId));
    }),
  );
  router.use("/tournaments", createRefereeBoardRouter(container.refereeBoardService));
  router.use("/officiating", createRefereeCenterRouter(container.refereeCenter));
  router.use(
    "/officiating",
    createRefereeHireRouter(
      container.privateOfficiating.hire,
      process.env.OFFICIATING_CONFIRMATION_ENABLED === "true",
    ),
  );
  router.use(
    "/officiating",
    createPrivateRefereeFixtureRouter(container.privateOfficiating.fixtures),
  );
  router.use(
    "/officiating",
    createRefereeBoardRouter(container.privateOfficiating.service, "PRIVATE"),
  );
  router.use(
    "/training",
    createApiRateLimitMiddleware(container.apiRateLimiter, {
      bucket: "training-write",
      identity: "authenticated-user",
      methods: ["POST", "PUT", "DELETE"],
      limit: 30,
    }),
    createTrainingRouter(container.trainingService),
  );
  router.use(
    "/arena",
    createArenaEnrollmentRouter(container.arenaEnrollmentService, container.arenaChallengeService),
  );
  router.use("/discovery", createDiscoveryMemberRouter(container.discoveryService));
  router.use("/play", createPlayMemberRouter(container.playService));
  router.use(
    "/requests",
    createRequestMemberRouter(container.requestService, container.requestMediaService),
  );
  router.use(
    "/donations",
    createDonationMemberRouter(container.donationService, container.donationMediaService),
  );
  router.use(
    "/fundraising",
    createFundraisingMemberRouter(container.fundraisingService, container.fundraisingMediaService),
  );
  // Address lookups from every surface wait in one provider queue, so each member has one shared allowance.
  router.use(
    ["/geolocation", "/rides/locations"],
    createApiRateLimitMiddleware(container.apiRateLimiter, {
      bucket: "location-lookup",
      identity: "authenticated-user",
      methods: ["POST"],
      limit: config.API_RATE_LIMIT_LOCATION_MAX_REQUESTS,
    }),
  );
  router.use("/geolocation", createLocationMemberRouter(container.locationProvider));
  router.use("/me/phone", createPhoneMemberRouter(container.phoneVerificationService));
  const driverPhoneGate = createRideDriverPhoneGate(
    container.rideContactService,
    () => container.phoneVerificationService.available,
  );
  router.post("/rides/offers", driverPhoneGate);
  router.post("/rides/requests/:requestId/responses", driverPhoneGate);
  router.use("/rides", createRideContactRouter(container.rideContactService));
  router.use(
    "/rides",
    createRideMemberRouter({
      offers: container.rideOfferService,
      requests: container.rideRequestService,
      vehiclePhotos: container.rideVehiclePhotoService,
      locations: container.rideLocationService,
      participations: container.rideParticipationService,
      mine: container.rideMineService,
    }),
  );
  router.use("/rides", createRideDirectionsMemberRouter(container.rideDirectionsService));
  router.use("/rides", createRidePickupDirectionsRouter(container.ridePickupDirectionsService));
  router.use(
    "/rides",
    createRideMeetingPointDirectionsRouter(container.rideMeetingPointDirectionsService),
  );
  router.use("/rides", createRidePlannedRouteRouter(container.ridePlannedRouteService));
  router.use("/rides", createRideDriverProfileMemberRouter(container.rideDriverProfileService));
  router.use("/rides", createRideDriverCardMemberRouter(container.rideDriverCardService));
  router.use("/rides", createRideRequestResponseRouter(container.rideRequestResponseService));
  router.use(
    "/rides",
    createRideCommunityInteractionRouter(container.rideCommunityInteractionService),
  );
  router.use(
    "/admin/notification-delivery",
    createNotificationDeliveryRouter(
      container.platformAdminService,
      container.notificationDeliveryRepository,
    ),
  );
  router.use(
    "/notifications",
    createUserNotificationRouter(container.userNotificationService, container.whistleService),
  );
  router.use(
    "/whistles",
    createApiRateLimitMiddleware(container.apiRateLimiter, {
      bucket: "whistle-read",
      identity: "authenticated-user",
      methods: ["GET"],
      limit: config.API_RATE_LIMIT_WHISTLE_READ_MAX_REQUESTS,
    }),
  );
  router.use(
    "/whistles",
    createApiRateLimitMiddleware(container.apiRateLimiter, {
      bucket: "whistle-write",
      identity: "authenticated-user",
      methods: ["POST"],
      limit: config.API_RATE_LIMIT_WHISTLE_WRITE_MAX_REQUESTS,
    }),
  );
  router.use(
    "/whistles",
    createWhistleRouter(container.whistleService, (userId, notificationId) =>
      container.userNotificationService.requireWhistleNotice(userId, notificationId),
    ),
  );
  return router;
}
