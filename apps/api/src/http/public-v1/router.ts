import { createVenuesPublicRouter } from "../../modules/venues/http/venues.routes.js";
import { createRidePublicRouter } from "../../modules/rides/ride-routers.js";
import { createPitchOwnerProfilePublicRouter } from "../../modules/pitch/http/pitch-owner-profile.routes.js";
import { Router } from "express";
import { asyncHandler } from "../middleware/async-handler.js";
import type { ApiConfig } from "@hooma/config";
import type { AppContainer } from "../../bootstrap/container.js";
import { createApiRateLimitMiddleware } from "../rate-limit/api-rate-limit.middleware.js";
import { createCommunityPublicRouter } from "../../modules/communities/http/community.routes.js";
import { createAthletesPublicRouter } from "../../modules/athletes/http/athletes.routes.js";
import { createDiscoveryPublicRouter } from "../../modules/discovery/http/discovery.routes.js";
import { createRefereeInvitePublicRouter } from "../../modules/officiating/http/referee-invite.routes.js";
import { createEventSharePublicRouter } from "../../modules/events/http/event-share.routes.js";
import { createEventPublicRouter } from "../../modules/events/http/event.routes.js";
import { createArenaLivePublicRouter } from "../../modules/arena/http/arena-live.routes.js";
import { createArenaOpenPublicRouter } from "../../modules/arena/http/arena-open.routes.js";
import { createArenaSoloPublicRouter } from "../../modules/arena/http/arena-solo.routes.js";
import { createArenaPublicRouter } from "../../modules/arena/http/arena-public.routes.js";
import {
  createIdentityProfilePublicRouter,
  createIdentityPublicRouter,
} from "../../modules/identity/http/identity.public.routes.js";
import { createPasswordRecoveryPublicRouter } from "../../modules/identity/http/password-recovery.public.routes.js";
import { createVenueDirectionsPublicRouter } from "../../modules/routing/http/venue-directions.routes.js";
import { createPlacesPublicRouter } from "../../modules/places/http/place.routes.js";
import {
  createPitchPublicRouter,
  createPitchSharePublicRouter,
} from "../../modules/pitch/http/pitch.routes.js";
import { createPlayPublicRouter } from "../../modules/play/http/play.routes.js";
import { createRefereeBoardPublicRouter } from "../../modules/officiating/http/referee-board.routes.js";
import { createTournamentPublicRouter } from "../../modules/tournaments/http/tournament.routes.js";
import { createRequestPublicRouter } from "../../modules/requests/http/request.routes.js";
import { createHelpTaxonomyPublicRouter } from "../../modules/help-taxonomy/http/help-taxonomy.routes.js";
import { createTeamPublicRouter } from "../../modules/teams/http/team.routes.js";
import { createGearUpPublicRouter } from "../../modules/gear-up/http/gear-up.routes.js";
import { createPageBannerPublicRouter } from "../../modules/page-banner/http/page-banner.routes.js";
import { createDonationPublicRouter } from "../../modules/donations/http/donation.routes.js";
import { createFundraisingPublicRouter } from "../../modules/fundraising/http/fundraising.routes.js";

export function createPublicV1Router(container: AppContainer, config: ApiConfig): Router {
  const router = Router();
  router.get(
    "/officiating/private/:fixtureId/share",
    asyncHandler(async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json(
        await container.privateOfficiating.service.privateFixtureShare(
          null,
          String(req.params.fixtureId),
        ),
      );
    }),
  );
  router.use(
    "/auth/password-recovery",
    createApiRateLimitMiddleware(container.apiRateLimiter, {
      bucket: "password-recovery",
      methods: ["POST"],
      limit: config.API_RATE_LIMIT_PASSWORD_RECOVERY_MAX_REQUESTS,
    }),
  );
  router.use(
    "/auth/password-recovery",
    createPasswordRecoveryPublicRouter(container.passwordRecoveryService),
  );
  router.use(
    "/auth",
    createApiRateLimitMiddleware(container.apiRateLimiter, {
      bucket: "auth-write",
      methods: ["POST"],
      limit: config.API_RATE_LIMIT_AUTH_MAX_REQUESTS,
    }),
  );
  router.use("/auth", createIdentityPublicRouter(container.identityService, config));
  router.use(
    "/profiles",
    createIdentityProfilePublicRouter(container.identityService, container.avatarService),
  );
  router.use(
    "/venues",
    createApiRateLimitMiddleware(container.apiRateLimiter, {
      bucket: "venue-quotes",
      methods: ["POST"],
      limit: config.API_RATE_LIMIT_DISCOVERY_MAX_REQUESTS,
    }),
  );
  router.use("/venues", createVenuesPublicRouter(container.venuesService));
  router.use(
    "/places",
    createPlacesPublicRouter(container.placeService, container.placeMediaService),
  );
  router.use(
    "/places",
    createVenueDirectionsPublicRouter(container.placeDirectionsService, "placeId"),
  );
  router.use("/pitch", createPitchSharePublicRouter(container.pitchBookingShareService));
  router.use(
    "/pitch",
    createPitchPublicRouter(
      container.approvedPitchReader,
      container.pitchSearchService,
      container.pitchBookingService,
      container.pitchCalendarService,
    ),
  );
  router.use(
    "/pitch",
    createVenueDirectionsPublicRouter(container.pitchDirectionsService, "placeId"),
  );
  router.use(createPageBannerPublicRouter(container.pageBannerService));
  router.use(
    "/gear-up",
    createGearUpPublicRouter(
      container.gearUpService,
      container.gearUpProductService,
      container.gearUpProductMediaService,
    ),
  );
  router.use(
    "/gear-up/shops",
    createVenueDirectionsPublicRouter(container.gearUpDirectionsService, "placeId"),
  );
  router.use(
    "/communities",
    createCommunityPublicRouter(
      container.communityService,
      container.communityIdentityMediaService,
    ),
  );
  router.use(
    "/athletes",
    createAthletesPublicRouter(
      container.athletesService,
      container.athletesHeroService,
      container.athletesIdentityMediaService,
    ),
  );
  router.use(
    "/teams",
    createTeamPublicRouter(
      container.teamService,
      container.teamIdentityMediaService,
      container.teamSeasonStatistics.forTeam,
    ),
  );
  router.use("/events", createEventSharePublicRouter(container.eventShareService));
  router.use("/referee-invites", createRefereeInvitePublicRouter(container.refereeInvites));
  router.use(
    "/events",
    createEventPublicRouter(
      container.eventService,
      container.watchCulturalPosterService,
      container.watchMatchLogoService,
      container.identityService,
      config,
    ),
  );
  router.use(
    "/arena",
    createArenaPublicRouter(
      container.arenaPublicService,
      container.arenaPassportService,
      container.teamSeasonStatistics.table,
      container.arenaPersonTable,
    ),
  );
  router.use("/arena", createArenaLivePublicRouter(container.arenaLiveService));
  router.use("/arena/open", createArenaOpenPublicRouter(container.arenaOpenService));
  router.use("/arena/solo", createArenaSoloPublicRouter(container.arenaSoloService));
  router.use("/play", createPlayPublicRouter(container.playService));
  router.use("/tournaments", createTournamentPublicRouter(container.tournamentService));
  router.use("/events", createRefereeBoardPublicRouter(container.playOfficiating, "PLAY"));
  router.use(
    "/tournaments",
    createRefereeBoardPublicRouter(container.refereeBoardService, "TOURNAMENT"),
  );
  router.use(
    "/requests",
    createRequestPublicRouter(container.requestService, container.requestMediaService),
  );
  router.use(
    "/donations",
    createDonationPublicRouter(container.donationService, container.donationMediaService),
  );
  router.use(
    "/fundraising",
    createFundraisingPublicRouter(container.fundraisingService, container.fundraisingMediaService),
  );
  router.use("/help/taxonomy", createHelpTaxonomyPublicRouter(container.helpTaxonomyService));
  router.use("/pitch", createPitchOwnerProfilePublicRouter(container.pitchOwnerProfileService));
  router.use("/rides", createRidePublicRouter(container));
  router.use(
    "/discovery",
    createApiRateLimitMiddleware(container.apiRateLimiter, {
      bucket: "public-discovery",
      methods: ["GET"],
      limit: config.API_RATE_LIMIT_DISCOVERY_MAX_REQUESTS,
    }),
  );
  router.use("/discovery", createDiscoveryPublicRouter(container.discoveryService));
  return router;
}
