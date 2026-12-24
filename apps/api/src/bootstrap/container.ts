import {
  readLiveMatchFacts,
  readViewerMatchStats,
} from "../modules/officiating/application/player-match-records.js";
import { PhoneVerificationService } from "../modules/identity/application/phone-verification.service.js";
import { PrismaPhoneRepository } from "../modules/identity/infrastructure/prisma-phone.repository.js";
import { RideContactService } from "../modules/rides/application/ride-contact.service.js";
import { PrismaRideContactRepository } from "../modules/rides/infrastructure/prisma-ride-contact.repository.js";
import { createSportingRecords } from "./sporting-records.js";
import { createPlayerSportingRead, createPlayHoomaScoreReader } from "./play-hooma-score.js";
import { teamGameRefereeBoard } from "./team-game-referee-board.js";
import { appointRefereeOnPlayCreation } from "../modules/officiating/infrastructure/prisma-referee-board.store.js";
import { playRefereeBoard, playRefereeInvites } from "./play-referee-board.js";
import { PrismaRefereeCenter } from "../modules/officiating/infrastructure/prisma-referee-center.js";
import { privateRefereeBoard } from "./private-referee-board.js";
import { PrismaVerifiedOwnedPlacesReader } from "../modules/places/infrastructure/prisma-verified-owned-places.reader.js";
import { PrismaPublicPitchVisibilityReader } from "../modules/identity/infrastructure/prisma-public-pitch-visibility.reader.js";
import { PitchOwnerProfileService } from "../modules/pitch/application/pitch-owner-profile.service.js";
import { createRideEligibility } from "@hooma/database";
import { createTeamRoomWhistleAccess } from "../modules/teams/http/team-room-whistle.access.js";
import { requestDeviceTimeZone } from "../http/time/device-timezone.js";
import { MediaProcessingAthletesPhotoOptimizer } from "../modules/athletes/infrastructure/media-processing-athletes-photo-optimizer.js";
import { MediaProcessingAthletesCalendarMediaProcessor } from "../modules/athletes/infrastructure/media-processing-athletes-calendar-media-processor.js";
import type { ApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import {
  S3ObjectStorage,
  type ObjectStorage,
  type ObjectStorageReadinessProbe,
} from "@hooma/storage";
import { RedisClient } from "../infrastructure/redis/redis-client.js";
import { RedisApiRateLimiter } from "../http/rate-limit/redis-api-rate-limiter.js";
import { IdentityAdminService } from "../modules/identity/application/identity-admin.service.js";
import { IdentityService } from "../modules/identity/application/identity.service.js";
import { AvatarService } from "../modules/identity/application/avatar.service.js";
import { PrismaAvatarRepository } from "../modules/identity/infrastructure/prisma-avatar.repository.js";
import { PasswordRecoveryService } from "../modules/identity/application/password-recovery.service.js";
import { PrismaIdentityAdminRepository } from "../modules/identity/infrastructure/prisma-identity-admin.repository.js";
import { PrismaIdentityRepository } from "../modules/identity/infrastructure/prisma-identity.repository.js";
import { PrismaPasswordRecoveryRepository } from "../modules/identity/infrastructure/prisma-password-recovery.repository.js";
import { PrismaCanonicalUserReader } from "../modules/identity/infrastructure/prisma-canonical-user.reader.js";
import { PrismaUserPresentationReader } from "../modules/identity/infrastructure/prisma-user-presentation.reader.js";
import { PrismaUserLastSeenReader } from "../modules/identity/infrastructure/prisma-user-last-seen.reader.js";
import { PrismaWebSessionActivity } from "../modules/identity/infrastructure/prisma-web-session-activity.js";
import { PrismaPlatformAdminRepository } from "../modules/platform-admin/infrastructure/prisma-platform-admin.repository.js";
import { PlatformAdminService } from "../modules/platform-admin/application/platform-admin.service.js";
import { PageBannerService } from "../modules/page-banner/application/page-banner.service.js";
import { PrismaPageBannerRepository } from "../modules/page-banner/infrastructure/prisma-page-banner.repository.js";
import { PlaceMediaService } from "../modules/places/application/place-media.service.js";
import { PlaceService } from "../modules/places/application/place.service.js";
import { HttpExternalPlaceImageResolver } from "../modules/places/infrastructure/http-external-place-image-resolver.js";
import { pitchPlaceReservationGuard } from "../modules/pitch/infrastructure/pitch-place-reservation-guard.persistence.js";
import { PrismaPlaceRepository } from "../modules/places/infrastructure/prisma-place.repository.js";
import { MediaProcessingPlaceImageProcessor } from "../modules/places/infrastructure/media-processing-place-image-processor.js";
import { ApprovedPitchReader } from "../modules/pitch/application/approved-pitch.reader.js";
import { PitchOwnerService } from "../modules/pitch/application/pitch-owner.service.js";
import { PitchResourceService } from "../modules/pitch/application/pitch-resource.service.js";
import { PitchModerationService } from "../modules/pitch/application/pitch-moderation.service.js";
import { PitchSuggestionService } from "../modules/pitch/application/pitch-suggestion.service.js";
import { PrismaPitchRepository } from "../modules/pitch/infrastructure/prisma-pitch.repository.js";
import { PrismaPitchResourceRepository } from "../modules/pitch/infrastructure/prisma-pitch-resource.repository.js";
import { PitchScheduleService } from "../modules/pitch/application/pitch-schedule.service.js";
import { PrismaPitchScheduleRepository } from "../modules/pitch/infrastructure/prisma-pitch-schedule.repository.js";
import { PitchRateService } from "../modules/pitch/application/pitch-rate.service.js";
import { PrismaPitchRateRepository } from "../modules/pitch/infrastructure/prisma-pitch-rate.repository.js";
import { PrismaEventPitchLinkReader } from "../modules/events/infrastructure/prisma-event-pitch-link.reader.js";
import { PrismaPitchBookingRepository } from "../modules/pitch/infrastructure/prisma-pitch-booking.repository.js";
import { PitchSearchService } from "../modules/pitch/application/pitch-search.service.js";
import { GearUpDirectionsService } from "../modules/gear-up/application/gear-up-directions.service.js";
import { PlaceDirectionsService } from "../modules/places/application/place-directions.service.js";
import { PitchDirectionsService } from "../modules/pitch/application/pitch-directions.service.js";
import { createOsrmGatewayClient } from "../modules/routing/infrastructure/osrm/osrm-gateway-client.js";
import { PitchBookingService } from "../modules/pitch/application/pitch-booking.service.js";
import { PitchBookingShareService } from "../modules/pitch/application/pitch-booking-share.service.js";
import { PrismaPitchBookingShareRepository } from "../modules/pitch/infrastructure/prisma-pitch-booking-share.repository.js";
import { PitchCalendarService } from "../modules/pitch/application/pitch-calendar.service.js";
import { PrismaPitchCalendarRepository } from "../modules/pitch/infrastructure/prisma-pitch-calendar.repository.js";
import { PrismaPitchSearchRepository } from "../modules/pitch/infrastructure/prisma-pitch-search.repository.js";
import { PitchAvailabilityWatchService } from "../modules/pitch/application/pitch-availability-watch.service.js";
import { PrismaPitchAvailabilityWatchRepository } from "../modules/pitch/infrastructure/prisma-pitch-availability-watch.repository.js";
import { CommunityIdentityMediaService } from "../modules/communities/application/community-identity-media.service.js";
import { CommunityIdentityImageProcessor } from "../modules/communities/infrastructure/community-identity-image-processor.js";
import { CommunityService } from "../modules/communities/application/community.service.js";
import { PrismaCommunityRepository } from "../modules/communities/infrastructure/prisma-community.repository.js";
import { AthletesCalendarService } from "../modules/athletes/application/athletes-calendar.service.js";
import { AthletesHeroService } from "../modules/athletes/application/athletes-hero.service.js";
import { AthletesPhotoService } from "../modules/athletes/application/athletes-photo.service.js";
import { AthletesIdentityMediaService } from "../modules/athletes/application/athletes-identity-media.service.js";
import { AthletesIdentityImageProcessor } from "../modules/athletes/infrastructure/athletes-identity-image-processor.js";
import { PrismaAthletesIdentityMediaRepository } from "../modules/athletes/infrastructure/prisma-athletes-identity-media.repository.js";
import { AthletesService } from "../modules/athletes/application/athletes.service.js";
import { PrismaAthletesCalendarRepository } from "../modules/athletes/infrastructure/prisma-athletes-calendar.repository.js";
import { PrismaAthletesPhotoRepository } from "../modules/athletes/infrastructure/prisma-athletes-photo.repository.js";
import { PrismaAthletesRepository } from "../modules/athletes/infrastructure/prisma-athletes.repository.js";
import { TeamGameTacticsService } from "../modules/teams/application/team-game-tactics.service.js";
import { TeamGameListService } from "../modules/teams/application/team-game-list.service.js";
import { PrismaTeamGameListRepository } from "../modules/teams/infrastructure/prisma-team-game-list.repository.js";
import { TeamGameCheckInService } from "../modules/teams/application/team-game-check-in.service.js";
import { PrismaTeamGameCheckInRepository } from "../modules/teams/infrastructure/prisma-team-game-check-in.repository.js";
import { TeamGameSquadService } from "../modules/teams/application/team-game-squad.service.js";
import { PrismaTeamGameSquadRepository } from "../modules/teams/infrastructure/prisma-team-game-squad.repository.js";
import { TeamGameLifecycleService } from "../modules/teams/application/team-game-lifecycle.service.js";
import { PrismaTeamGameLifecycleRepository } from "../modules/teams/infrastructure/prisma-team-game-lifecycle.repository.js";
import { TeamGameGuestService } from "../modules/teams/application/team-game-guest.service.js";
import { PrismaTeamGameGuestRepository } from "../modules/teams/infrastructure/prisma-team-game-guest.repository.js";
import { TeamJoinRequestService } from "../modules/teams/application/team-join-request.service.js";
import { PrismaTeamJoinRequestRepository } from "../modules/teams/infrastructure/prisma-team-join-request.repository.js";
import { TeamDisciplineService } from "../modules/teams/application/team-discipline.service.js";
import { PrismaTeamDisciplineRepository } from "../modules/teams/infrastructure/prisma-team-discipline.repository.js";
import { TeamGameScheduleService } from "../modules/teams/application/team-game-schedule.service.js";
import { PrismaTeamGameScheduleRepository } from "../modules/teams/infrastructure/prisma-team-game-schedule.repository.js";
import { TeamGameMatchWhistleService } from "../modules/teams/application/team-game-match-whistle.service.js";
import { PrismaTeamGameMatchWhistleRepository } from "../modules/teams/infrastructure/prisma-team-game-match-whistle.repository.js";
import { PrismaTeamGameTacticsRepository } from "../modules/teams/infrastructure/prisma-team-game-tactics.repository.js";
import { TeamService } from "../modules/teams/application/team.service.js";
import { TeamIdentityMediaService } from "../modules/teams/application/team-identity-media.service.js";
import { TeamIdentityImageProcessor } from "../modules/teams/infrastructure/team-identity-image-processor.js";
import { PrismaTeamIdentityMediaRepository } from "../modules/teams/infrastructure/prisma-team-identity-media.repository.js";
import { PrismaTeamLifecycleRepository } from "../modules/teams/infrastructure/prisma-team-lifecycle.repository.js";
import { TeamChallengeReadinessService } from "../modules/teams/application/team-challenge-readiness.service.js";
import { PrismaTeamChallengeAcceptanceRepository } from "../modules/teams/infrastructure/prisma-team-challenge-acceptance.repository.js";
import { PrismaTeamChallengeReadinessRepository } from "../modules/teams/infrastructure/prisma-team-challenge-readiness.repository.js";
import { PrismaTeamRepository } from "../modules/teams/infrastructure/prisma-team.repository.js";
import { publicTeamWhere } from "../modules/teams/infrastructure/public-team-visibility.js";
import { PitchBookingPlayReader } from "../modules/pitch/application/pitch-booking-play.reader.js";
import { PrismaPitchBookingPlayRepository } from "../modules/pitch/infrastructure/prisma-pitch-booking-play.repository.js";
import { PitchShareTargetService } from "../modules/pitch/application/pitch-share-target.service.js";
import { PrismaPitchShareTargetRepository } from "../modules/pitch/infrastructure/prisma-pitch-share-target.repository.js";
import { createPitchAthletesCalendar } from "./pitch-athletes-calendar.js";
import { createPitchShareTargetMembership } from "./pitch-share-target-membership.js";
import { EventShareService } from "../modules/events/application/event-share.service.js";
import { PrismaEventShareRepository } from "../modules/events/infrastructure/prisma-event-share.repository.js";
import { EventService } from "../modules/events/application/event.service.js";
import { WatchCulturalPosterService } from "../modules/events/application/watch-cultural-poster.service.js";
import {
  PrismaEventRepository,
  countPublicPlayOrganizerGames,
  playAttendanceTotals,
} from "../modules/events/infrastructure/prisma-event.repository.js";
import { PrismaWatchCulturalPosterRepository } from "../modules/events/infrastructure/prisma-watch-cultural-poster.repository.js";
import { WatchMatchLogoService } from "../modules/events/application/watch-match-logo.service.js";
import { PrismaWatchMatchLogoRepository } from "../modules/events/infrastructure/prisma-watch-match-logo.repository.js";
import { PrismaAuditWriter } from "../modules/audit/infrastructure/prisma-audit-writer.js";
import { PrismaAuditReader } from "../modules/audit/infrastructure/prisma-audit-reader.js";
import { GamerMatchService } from "../modules/gamers/application/gamer-match.service.js";
import { GamerService } from "../modules/gamers/application/gamer.service.js";
import { TournamentService } from "../modules/tournaments/application/tournament.service.js";
import { RefereeBoardService } from "../modules/officiating/application/referee-board.service.js";
import { createTournamentBoardStore } from "./tournament-board-store.js";
import {
  tournamentOfficialResultWriter,
  tournamentRefereeFixturePort,
  fixtureOfficiationGuard,
} from "./referee-board-ports.js";
import { tournamentTeamsPort } from "./tournament-teams.js";
import { PrismaTournamentRepository } from "../modules/tournaments/infrastructure/prisma-tournament.repository.js";
import { PrismaGamerChallengeRepository } from "../modules/gamers/infrastructure/prisma-gamer-challenge.repository.js";
import { PrismaGamerEligibilityRepository } from "../modules/gamers/infrastructure/prisma-gamer-eligibility.repository.js";
import { PrismaGamerGameRepository } from "../modules/gamers/infrastructure/prisma-gamer-game.repository.js";
import { PrismaGamerMatchRepository } from "../modules/gamers/infrastructure/prisma-gamer-match.repository.js";
import { PrismaGamerProfileRepository } from "../modules/gamers/infrastructure/prisma-gamer-profile.repository.js";
import { ArenaEnrollmentService } from "../modules/arena/application/arena-enrollment.service.js";
import { PrismaArenaEnrollmentRepository } from "../modules/arena/infrastructure/prisma-arena-enrollment.repository.js";
import { TrainingService } from "../modules/training/application/training.service.js";
import { PrismaTrainingRepository } from "../modules/training/infrastructure/prisma-training.repository.js";
import { ArenaChallengeService } from "../modules/arena/application/arena-challenge.service.js";
import { PrismaArenaChallengeRepository } from "../modules/arena/infrastructure/prisma-arena-challenge.repository.js";
import { PrismaArenaChallengeIdentityReader } from "../modules/identity/infrastructure/prisma-arena-challenge-identity.reader.js";
import { PlayService } from "../modules/play/application/play.service.js";
import { PrismaPlayPlayerListingRepository } from "../modules/play/infrastructure/prisma-play.repository.js";
import { RequestMediaService } from "../modules/requests/application/request-media.service.js";
import { RequestService } from "../modules/requests/application/request.service.js";
import { PrismaRequestImageRepository } from "../modules/requests/infrastructure/prisma-request-image.repository.js";
import { PrismaRequestRepository } from "../modules/requests/infrastructure/prisma-request.repository.js";
import { MediaProcessingRequestImageProcessor } from "../modules/requests/infrastructure/media-processing-request-image-processor.js";
import { HelpTaxonomyService } from "../modules/help-taxonomy/application/help-taxonomy.service.js";
import { PrismaHelpTaxonomyRepository } from "../modules/help-taxonomy/infrastructure/prisma-help-taxonomy.repository.js";
import { RideCommunityInteractionService } from "../modules/rides/application/ride-community-interaction.service.js";
import { RideRequestResponseService } from "../modules/rides/application/ride-request-response.service.js";
import { RideDirectionsService } from "../modules/rides/application/ride-directions.service.js";
import { RideMeetingPointDirectionsService } from "../modules/rides/application/ride-meeting-point-directions.service.js";
import { RidePlannedRouteService } from "../modules/rides/application/ride-planned-route.service.js";
import { RidePickupDirectionsService } from "../modules/rides/application/ride-pickup-directions.service.js";
import { RideLocationService } from "../modules/rides/application/ride-location.service.js";
import { RideMineService } from "../modules/rides/application/ride-mine.service.js";
import { RideVehiclePhotoService } from "../modules/rides/application/ride-vehicle-photo.service.js";
import { RideJourneyValidator } from "../modules/rides/application/ride-journey.validator.js";
import { RideOfferService } from "../modules/rides/application/ride-offer.service.js";
import { RideRequestService } from "../modules/rides/application/ride-request.service.js";
import { RideParticipationService } from "../modules/rides/application/ride-participation.service.js";
import { RideDriverProfileService } from "../modules/rides/application/ride-driver-profile.service.js";
import { PrismaRideCommunityInteractionRepository } from "../modules/rides/infrastructure/prisma-ride-community-interaction.repository.js";
import { PrismaRideOfferRepository } from "../modules/rides/infrastructure/prisma-ride.repository.js";
import { PrismaRideRequestRepository } from "../modules/rides/infrastructure/prisma-ride-request.repository.js";
import { PrismaRideParticipationRepository } from "../modules/rides/infrastructure/prisma-ride-participation.repository.js";
import { PrismaRideRequestResponseRepository } from "../modules/rides/infrastructure/prisma-ride-request-response.repository.js";
import { PrismaRideReferenceReader } from "../modules/rides/infrastructure/prisma-ride-reference.readers.js";
import { PrismaRideVehiclePhotoRepository } from "../modules/rides/infrastructure/prisma-ride-vehicle-photo.repository.js";
import { PrismaRideDriverProfileRepository } from "../modules/rides/infrastructure/prisma-ride-driver-profile.repository.js";
import { RideDriverCardService } from "../modules/rides/application/ride-driver-card.service.js";
import { PrismaRideDriverCardRepository } from "../modules/rides/infrastructure/prisma-ride-driver-card.repository.js";
import { PrismaPublicDriverVehicleVisibilityReader } from "../modules/identity/infrastructure/prisma-public-driver-vehicle-visibility.reader.js";
import { OpenStreetMapLocationProvider } from "../modules/geolocation/infrastructure/openstreetmap-location.provider.js";
import { WhistleService } from "../modules/whistle/application/whistle.service.js";
import { WhistleBoardService } from "../modules/whistle/application/whistle-board.service.js";
import { PrismaWhistleBoardRepository } from "../modules/whistle/infrastructure/prisma-whistle-board.repository.js";
import { createWhistleBoardCursor } from "../modules/whistle/infrastructure/whistle-board-cursor.js";
import { PrismaGamerWhistleBoardReader } from "../modules/gamers/infrastructure/prisma-gamer-whistle-board.reader.js";
import { PrismaRideWhistleBoardReader } from "../modules/rides/infrastructure/prisma-ride-whistle-board.reader.js";
import { PrismaNotificationDeliveryRepository } from "../modules/notifications/infrastructure/prisma-notification-delivery.repository.js";
import { PrismaWhistleRepository } from "../modules/whistle/infrastructure/prisma-whistle.repository.js";
import { RedisWhistleStore } from "../modules/whistle/infrastructure/redis-whistle-store.js";
import { UserNotificationService } from "../modules/notifications/application/user-notification.service.js";
import { PrismaUserNotificationRepository } from "../modules/notifications/infrastructure/prisma-user-notification.repository.js";
import { DiscoveryService } from "../modules/discovery/application/discovery.service.js";
import { createHomeNowSources } from "../modules/discovery/application/home-now-sources.js";
import { PrismaDiscoveryRepository } from "../modules/discovery/infrastructure/prisma-discovery.repository.js";
import { ReadinessService } from "../modules/system/application/readiness.service.js";
import { PrismaReadinessProbe } from "../modules/system/infrastructure/prisma-readiness.probe.js";
import { RedisReadinessProbe } from "../modules/system/infrastructure/redis-readiness.probe.js";
import { GearUpService } from "../modules/gear-up/application/gear-up.service.js";
import { GearUpProductService } from "../modules/gear-up/application/gear-up-product.service.js";
import { GearUpProductMediaService } from "../modules/gear-up/application/gear-up-product-media.service.js";
import { GearUpSettingsService } from "../modules/gear-up/application/gear-up-settings.service.js";
import { PrismaGearUpRepository } from "../modules/gear-up/infrastructure/prisma-gear-up.repository.js";
import { PrismaGearUpProductRepository } from "../modules/gear-up/infrastructure/prisma-gear-up-product.repository.js";
import { PrismaGearUpProductMediaRepository } from "../modules/gear-up/infrastructure/prisma-gear-up-product-media.repository.js";
import { MediaProcessingGearUpProductImageProcessor } from "../modules/gear-up/infrastructure/media-processing-gear-up-product-image-processor.js";
import { DonationService } from "../modules/donations/application/donation.service.js";
import { PrismaDonationRepository } from "../modules/donations/infrastructure/prisma-donation.repository.js";
import { DonationMediaService } from "../modules/donations/application/donation-media.service.js";
import { MediaProcessingDonationImageProcessor } from "../modules/donations/infrastructure/media-processing-donation-image-processor.js";
import { FundraisingService } from "../modules/fundraising/application/fundraising.service.js";
import { FundraisingMediaService } from "../modules/fundraising/application/fundraising-media.service.js";
import { PrismaFundraiserRepository } from "../modules/fundraising/infrastructure/prisma-fundraising.repository.js";
import { MediaProcessingFundraiserCoverProcessor } from "../modules/fundraising/infrastructure/media-processing-fundraiser-cover-processor.js";

interface ContainerOverrides {
  readonly objectStorage?: ObjectStorage | null;
}

function objectStorage(
  config: ApiConfig,
  overrides: ContainerOverrides = {},
): ObjectStorage | null {
  if ("objectStorage" in overrides) return overrides.objectStorage ?? null;
  if (
    !config.OBJECT_STORAGE_ENDPOINT ||
    !config.OBJECT_STORAGE_REGION ||
    !config.OBJECT_STORAGE_BUCKET ||
    !config.OBJECT_STORAGE_ACCESS_KEY_ID ||
    !config.OBJECT_STORAGE_SECRET_ACCESS_KEY
  ) {
    return null;
  }
  return new S3ObjectStorage({
    endpoint: config.OBJECT_STORAGE_ENDPOINT,
    region: config.OBJECT_STORAGE_REGION,
    bucket: config.OBJECT_STORAGE_BUCKET,
    accessKeyId: config.OBJECT_STORAGE_ACCESS_KEY_ID,
    secretAccessKey: config.OBJECT_STORAGE_SECRET_ACCESS_KEY,
    urlStyle: config.OBJECT_STORAGE_URL_STYLE,
  });
}

function objectStorageReadinessProbe(
  storage: ObjectStorage | null,
): ObjectStorageReadinessProbe | undefined {
  if (storage && "check" in storage && typeof storage.check === "function") {
    return storage as ObjectStorageReadinessProbe;
  }
  return undefined;
}

export function createContainer(config: ApiConfig, overrides: ContainerOverrides = {}) {
  const database = getDatabaseClient();
  const redis = new RedisClient(config.REDIS_URL ?? "redis://localhost:6379");
  const apiRateLimiter = new RedisApiRateLimiter(redis, {
    keyPrefix: "hooma:api-rate-limit:v1",
    limit: config.API_RATE_LIMIT_MAX_REQUESTS,
    windowSeconds: config.API_RATE_LIMIT_WINDOW_SECONDS,
  });
  const storage = objectStorage(config, overrides);
  const mediaStorageScope = storage ? config.MEDIA_STORAGE_SCOPE : undefined;
  if (storage && !mediaStorageScope) {
    throw new Error("MEDIA_STORAGE_SCOPE is required when object storage is configured");
  }
  const readinessService = new ReadinessService(
    new PrismaReadinessProbe(database),
    new RedisReadinessProbe(redis),
    objectStorageReadinessProbe(storage),
  );
  const platformAdminRepository = new PrismaPlatformAdminRepository(
    database,
    new PrismaAuditWriter(database),
    new PrismaAuditReader(database),
  );
  const platformAdminService = new PlatformAdminService(platformAdminRepository);
  const pageBannerService = new PageBannerService(
    new PrismaPageBannerRepository(database, new PrismaAuditWriter(database)),
    platformAdminService,
    storage,
    mediaStorageScope ?? null,
  );
  const tournamentRepository = new PrismaTournamentRepository(database, fixtureOfficiationGuard());
  const tournamentBoardStore = createTournamentBoardStore(database, tournamentRepository);
  const teamGameOfficiating = teamGameRefereeBoard(
    database,
    process.env.OFFICIATING_CONFIRMATION_ENABLED === "true",
  );
  const readPlayerSporting = createPlayerSportingRead(
    database,
    teamGameOfficiating.store,
    tournamentBoardStore,
  );
  const identityRepository = new PrismaIdentityRepository(
    database,
    publicTeamWhere(),
    (userId) => countPublicPlayOrganizerGames(database, userId),
    (userId) => playAttendanceTotals(database, userId),
    createPlayHoomaScoreReader(readPlayerSporting),
  );
  const webSessionActivity = new PrismaWebSessionActivity(database);
  const identityService = new IdentityService(
    identityRepository,
    config,
    platformAdminService,
    webSessionActivity,
  );
  const avatarService = new AvatarService(
    new PrismaAvatarRepository(database),
    storage,
    mediaStorageScope ?? null,
  );
  const canonicalUserReader = new PrismaCanonicalUserReader(database);
  const userPresentationReader = new PrismaUserPresentationReader(database);
  const userLastSeenReader = new PrismaUserLastSeenReader(database);
  const userNotificationRepository = new PrismaUserNotificationRepository(database);
  const userNotificationService = new UserNotificationService(userNotificationRepository);
  const passwordRecoveryRepository = new PrismaPasswordRecoveryRepository(database);
  const passwordRecoveryService = new PasswordRecoveryService(passwordRecoveryRepository, {
    notify: ({ userId, createdAt, expiresAt }) =>
      userNotificationService.notifyPasswordRecovery({
        recipientUserId: userId,
        createdAt,
        expiresAt,
      }),
    requireActive: ({ userId, notificationId, now }) =>
      userNotificationService.requireActivePasswordRecoveryNotification(
        userId,
        notificationId,
        now,
      ),
    markRead: async (userId, notificationId) => {
      await userNotificationService.markRead(userId, notificationId);
    },
  });
  const identityAdminService = new IdentityAdminService(
    new PrismaIdentityAdminRepository(database, new PrismaAuditWriter(database)),
    platformAdminService,
  );

  const placeRepository = new PrismaPlaceRepository(
    database,
    new PrismaAuditWriter(database),
    pitchPlaceReservationGuard,
  );
  const placeImageResolver = new HttpExternalPlaceImageResolver();
  const placeService = new PlaceService(placeRepository, platformAdminService, placeImageResolver);
  const placeMediaService = new PlaceMediaService(
    placeRepository,
    platformAdminService,
    placeImageResolver,
    storage,
    new MediaProcessingPlaceImageProcessor(),
    mediaStorageScope ?? null,
  );
  const pitchRepository = new PrismaPitchRepository(database, new PrismaAuditWriter(database));
  const approvedPitchReader = new ApprovedPitchReader(pitchRepository);
  const pitchSuggestionService = new PitchSuggestionService(pitchRepository, placeImageResolver);
  const pitchOwnerProfileService = new PitchOwnerProfileService(
    new PrismaVerifiedOwnedPlacesReader(database),
    new PrismaPublicPitchVisibilityReader(database),
  );
  const pitchOwnerService = new PitchOwnerService(
    pitchRepository,
    placeService,
    platformAdminService,
  );
  const pitchResourceService = new PitchResourceService(
    new PrismaPitchResourceRepository(database, new PrismaAuditWriter(database)),
    placeService,
    platformAdminService,
  );
  const pitchScheduleService = new PitchScheduleService(
    new PrismaPitchScheduleRepository(database, new PrismaAuditWriter(database)),
    placeService,
    platformAdminService,
  );
  const pitchRateService = new PitchRateService(
    new PrismaPitchRateRepository(database, new PrismaAuditWriter(database)),
    placeService,
    platformAdminService,
  );
  const pitchSearchService = new PitchSearchService(new PrismaPitchSearchRepository(database));
  // One local authenticated GM52 adapter is shared by the existing eligible directions
  // consumers. Hosted routing remains disabled until separately approved.
  const drivingRoutingProvider =
    config.HOOMA_OSRM_GATEWAY_URL && config.HOOMA_OSRM_TOKEN
      ? createOsrmGatewayClient(config.HOOMA_OSRM_GATEWAY_URL, config.HOOMA_OSRM_TOKEN)
      : undefined;
  const placeDirectionsService = new PlaceDirectionsService(placeService, drivingRoutingProvider);
  const pitchDirectionsService = new PitchDirectionsService(
    approvedPitchReader,
    drivingRoutingProvider,
  );
  // Events owns the Event.pitchBookingId link; Pitch reads it only through this narrow port.
  const pitchPlayLinks = new PrismaEventPitchLinkReader(database);
  const pitchBookingService = new PitchBookingService(
    new PrismaPitchBookingRepository(database, new PrismaAuditWriter(database), pitchPlayLinks),
  );
  const pitchBookingShareService = new PitchBookingShareService(
    new PrismaPitchBookingShareRepository(
      database,
      new PrismaAuditWriter(database),
      pitchPlayLinks,
    ),
  );
  const pitchCalendarService = new PitchCalendarService(
    new PrismaPitchCalendarRepository(database),
  );
  const pitchAvailabilityWatchService = new PitchAvailabilityWatchService(
    new PrismaPitchAvailabilityWatchRepository(database),
  );
  const pitchModerationService = new PitchModerationService(pitchRepository, platformAdminService);

  const gearUpRepository = new PrismaGearUpRepository(database, new PrismaAuditWriter(database));
  const gearUpProductRepository = new PrismaGearUpProductRepository(database);
  const gearUpProductMediaRepository = new PrismaGearUpProductMediaRepository(database);
  const gearUpService = new GearUpService(
    gearUpRepository,
    placeService,
    platformAdminService,
    placeImageResolver,
  );
  const gearUpDirectionsService = new GearUpDirectionsService(
    gearUpService,
    drivingRoutingProvider,
  );
  const gearUpProductService = new GearUpProductService(
    gearUpProductRepository,
    placeService,
    platformAdminService,
  );
  const gearUpProductMediaService = new GearUpProductMediaService(
    gearUpProductMediaRepository,
    gearUpProductRepository,
    placeService,
    platformAdminService,
    storage,
    new MediaProcessingGearUpProductImageProcessor(),
    mediaStorageScope ?? null,
  );
  const gearUpSettingsService = new GearUpSettingsService(
    gearUpProductMediaRepository,
    platformAdminService,
  );

  const communityRepository = new PrismaCommunityRepository(database);
  const communityService = new CommunityService(communityRepository, platformAdminService);
  const communityIdentityMediaService = new CommunityIdentityMediaService(
    communityService,
    communityRepository,
    storage,
    mediaStorageScope ?? null,
    new CommunityIdentityImageProcessor(),
  );
  const athletesRepository = new PrismaAthletesRepository(database);
  const athletesService = new AthletesService(athletesRepository, userLastSeenReader);
  const athletesIdentityMediaService = new AthletesIdentityMediaService(
    athletesService,
    new PrismaAthletesIdentityMediaRepository(database),
    storage,
    mediaStorageScope ?? null,
    new AthletesIdentityImageProcessor(),
  );
  const athletesHeroService = new AthletesHeroService(storage);
  const athletesCalendarRepository = new PrismaAthletesCalendarRepository(database);
  const pitchShareTargetRepository = new PrismaPitchShareTargetRepository(database, pitchPlayLinks);
  const athletesCalendarService = new AthletesCalendarService(
    athletesService,
    athletesCalendarRepository,
    athletesCalendarRepository,
    storage,
    mediaStorageScope ?? null,
    new MediaProcessingAthletesCalendarMediaProcessor(),
    drivingRoutingProvider,
    {
      isReservationEntry: (entryId) => pitchShareTargetRepository.isPromotedEntry(entryId),
    },
  );
  const athletesPhotoRepository = new PrismaAthletesPhotoRepository(database);
  const athletesPhotoService = new AthletesPhotoService(
    athletesService,
    athletesPhotoRepository,
    athletesPhotoRepository,
    storage,
    mediaStorageScope ?? null,
    new MediaProcessingAthletesPhotoOptimizer(),
  );
  const teamRepository = new PrismaTeamRepository(database);
  const teamLifecycleRepository = new PrismaTeamLifecycleRepository(database);
  const teamService = new TeamService(
    teamRepository,
    communityService,
    teamLifecycleRepository,
    platformAdminService,
    new PrismaTeamChallengeAcceptanceRepository(database),
    new TeamChallengeReadinessService(new PrismaTeamChallengeReadinessRepository(database)),
    approvedPitchReader,
  );
  const teamGameListService = new TeamGameListService(new PrismaTeamGameListRepository(database), {
    canViewTeam: (userId, teamId) => teamService.canViewTeam(userId, teamId),
  });
  const teamGameCheckInService = new TeamGameCheckInService(
    new PrismaTeamGameCheckInRepository(database),
    teamService,
  );
  const teamGameLineupAccess = {
    canViewTeam: (userId: string, teamId: string) => teamService.canViewTeam(userId, teamId),
    requireManageLineup: (userId: string, teamId: string) =>
      teamService.requireCapability(userId, teamId, "MANAGE_LINEUP"),
  };
  const teamDisciplineService = new TeamDisciplineService(
    new PrismaTeamDisciplineRepository(database),
    {
      canViewTeam: (userId, teamId) => teamService.canViewTeam(userId, teamId),
      requireCoach: (userId, teamId) => teamService.requireDirectCoach(userId, teamId),
    },
  );
  const pitchShareTargetService = new PitchShareTargetService(
    pitchShareTargetRepository,
    createPitchShareTargetMembership({
      communities: communityService,
      athletes: athletesService,
      teams: teamService,
    }),
    createPitchAthletesCalendar(athletesCalendarService),
  );
  const teamGameTacticsService = new TeamGameTacticsService(
    new PrismaTeamGameTacticsRepository(database),
    teamGameLineupAccess,
  );
  const teamGameSquadService = new TeamGameSquadService(
    new PrismaTeamGameSquadRepository(database),
    teamGameLineupAccess,
  );
  const teamGameGuestService = new TeamGameGuestService(
    new PrismaTeamGameGuestRepository(database),
    teamGameLineupAccess,
  );
  const teamJoinRequestService = new TeamJoinRequestService(
    new PrismaTeamJoinRequestRepository(database),
    {
      canViewTeam: (userId, teamId) => teamService.canViewTeam(userId, teamId),
      requireManageRoster: (userId, teamId) =>
        teamService.requireCapability(userId, teamId, "MANAGE_ROSTER"),
    },
  );
  const teamGameLifecycleService = new TeamGameLifecycleService(
    new PrismaTeamGameLifecycleRepository(database),
    {
      canViewTeam: (userId, teamId) => teamService.canViewTeam(userId, teamId),
      requireCoach: (userId, teamId) => teamService.requireDirectCoach(userId, teamId),
    },
  );
  const teamIdentityMediaService = new TeamIdentityMediaService(
    teamService,
    new PrismaTeamIdentityMediaRepository(database),
    storage,
    mediaStorageScope ?? null,
    new TeamIdentityImageProcessor(),
  );
  const eventRepository = new PrismaEventRepository(database, appointRefereeOnPlayCreation);
  const eventService = new EventService(
    eventRepository,
    communityService,
    placeService,
    approvedPitchReader,
    drivingRoutingProvider,
    new PitchBookingPlayReader(new PrismaPitchBookingPlayRepository(database)),
  );
  const eventShareService = new EventShareService(
    new PrismaEventShareRepository(database),
    (userId, access) => eventService.canManageGame(userId, access),
  );
  const watchCulturalPosterService = new WatchCulturalPosterService(
    eventService,
    new PrismaWatchCulturalPosterRepository(database),
    storage,
    mediaStorageScope ?? null,
  );
  const watchMatchLogoService = new WatchMatchLogoService(
    eventService,
    new PrismaWatchMatchLogoRepository(database),
    storage,
    mediaStorageScope ?? null,
  );
  const gamerGameRepository = new PrismaGamerGameRepository(database);
  const gamerProfileRepository = new PrismaGamerProfileRepository(database);
  const gamerChallengeRepository = new PrismaGamerChallengeRepository(database);
  const gamerEligibilityRepository = new PrismaGamerEligibilityRepository(database);
  const gamerMatchRepository = new PrismaGamerMatchRepository(
    database,
    new PrismaAuditWriter(database),
  );
  const gamerService = new GamerService(
    gamerGameRepository,
    gamerProfileRepository,
    gamerChallengeRepository,
    gamerEligibilityRepository,
  );
  const arenaEnrollmentService = new ArenaEnrollmentService(
    new PrismaArenaEnrollmentRepository(database),
  );
  const trainingService = new TrainingService(new PrismaTrainingRepository(database));
  const arenaChallengeService = new ArenaChallengeService(
    new PrismaArenaChallengeRepository(database),
    new PrismaArenaChallengeIdentityReader(database),
  );
  const gamerMatchService = new GamerMatchService(
    gamerGameRepository,
    gamerChallengeRepository,
    gamerMatchRepository,
    storage,
    platformAdminService,
  );
  const tournamentService = new TournamentService(
    tournamentRepository,
    tournamentTeamsPort(teamService, database),
    async (matchId) => (await readLiveMatchFacts(tournamentBoardStore, matchId))?.facts ?? [],
    (matchId, entries) => readViewerMatchStats(tournamentBoardStore, matchId, entries),
    {
      pitchName: async (placeId) => (await approvedPitchReader.getApproved(placeId)).place.name,
      communityName: async (communityId) => (await communityService.getPublic(communityId)).name,
    },
  );
  // Official report confirmation is off until the Product Owner enables it for an environment.
  const refereeBoardService = new RefereeBoardService(
    tournamentBoardStore,
    tournamentRefereeFixturePort(tournamentService),
    undefined,
    {
      enabled: process.env.OFFICIATING_CONFIRMATION_ENABLED === "true",
      results: tournamentOfficialResultWriter(tournamentService),
    },
  );
  const playOfficiating = playRefereeBoard(database, eventService);
  const refereeInvites = playRefereeInvites(database);
  const privateOfficiating = privateRefereeBoard(database);
  const refereeCenter = new PrismaRefereeCenter(database, (ids) =>
    teamService.publicIdentities(ids),
  );
  const sportingRecords = createSportingRecords(
    database,
    teamService,
    teamGameOfficiating.store,
    readPlayerSporting,
  );
  const playRepository = new PrismaPlayPlayerListingRepository(database);
  const playService = new PlayService(
    playRepository,
    teamService,
    eventService,
    pitchBookingService,
  );
  const requestRepository = new PrismaRequestRepository(database);
  const donationRepository = new PrismaDonationRepository(database);
  const requestImageRepository = new PrismaRequestImageRepository(database);
  const helpTaxonomyRepository = new PrismaHelpTaxonomyRepository(database);
  const donationService = new DonationService(
    donationRepository,
    donationRepository,
    helpTaxonomyRepository,
    userPresentationReader,
  );
  const donationMediaService = new DonationMediaService(
    donationRepository,
    donationRepository,
    donationRepository,
    storage,
    new MediaProcessingDonationImageProcessor(),
    mediaStorageScope ?? null,
  );
  const fundraisingRepository = new PrismaFundraiserRepository(database);
  const fundraisingService = new FundraisingService(
    fundraisingRepository,
    fundraisingRepository,
    userPresentationReader,
  );
  const fundraisingMediaService = new FundraisingMediaService(
    fundraisingRepository,
    fundraisingRepository,
    storage,
    new MediaProcessingFundraiserCoverProcessor(),
    mediaStorageScope ?? null,
  );
  const requestService = new RequestService(
    requestRepository,
    requestRepository,
    helpTaxonomyRepository,
    userPresentationReader,
  );
  const requestMediaService = new RequestMediaService(
    requestRepository,
    requestRepository,
    requestImageRepository,
    storage,
    new MediaProcessingRequestImageProcessor(),
    mediaStorageScope ?? null,
  );
  const helpTaxonomyService = new HelpTaxonomyService(helpTaxonomyRepository);
  const rideOfferRepository = new PrismaRideOfferRepository(database);
  const rideParticipationRepository = new PrismaRideParticipationRepository(database);
  const rideRequestRepository = new PrismaRideRequestRepository(database);
  const rideReferenceReader = new PrismaRideReferenceReader(database);
  const rideVehiclePhotoRepository = new PrismaRideVehiclePhotoRepository(database);
  const publicDriverVehicleVisibilityReader = new PrismaPublicDriverVehicleVisibilityReader(
    database,
  );
  const rideCommunityInteractionRepository = new PrismaRideCommunityInteractionRepository(database);
  const locationProvider = new OpenStreetMapLocationProvider({
    baseUrl: config.RIDE_NOMINATIM_BASE_URL,
    userAgent: `HOOMA Ride (${config.WEB_ORIGIN})`,
    redis,
  });
  const rideJourneyValidator = new RideJourneyValidator(
    rideReferenceReader,
    rideReferenceReader,
    approvedPitchReader,
  );
  const rideOfferService = new RideOfferService(
    rideOfferRepository,
    rideJourneyValidator,
    userPresentationReader,
    rideReferenceReader,
  );
  const rideLocationService = new RideLocationService(
    rideOfferService,
    locationProvider,
    rideReferenceReader,
  );
  const rideVehiclePhotoService = new RideVehiclePhotoService(
    rideOfferRepository,
    rideOfferService,
    rideVehiclePhotoRepository,
    storage,
  );
  const rideMineService = new RideMineService(
    rideOfferRepository,
    rideRequestRepository,
    rideParticipationRepository,
  );
  const rideRequestService = new RideRequestService(
    rideRequestRepository,
    rideReferenceReader,
    rideJourneyValidator,
    rideOfferRepository,
  );
  const rideParticipationService = new RideParticipationService(
    rideOfferRepository,
    rideParticipationRepository,
    rideParticipationRepository,
  );
  const rideDirectionsService = new RideDirectionsService(
    {
      getPublicOfferMapLocation: (rideOfferId) =>
        rideLocationService.getPublicOfferMapLocation(rideOfferId),
      getPublicRequest: (rideRequestId) => rideRequestService.getPublicRequest(rideRequestId),
    },
    drivingRoutingProvider,
  );
  const rideMeetingPointDirectionsService = new RideMeetingPointDirectionsService(
    rideParticipationService,
    drivingRoutingProvider,
  );
  const ridePlannedRouteService = new RidePlannedRouteService(
    {
      getMyOffer: (driverUserId, rideOfferId) =>
        rideOfferService.getMyOffer(driverUserId, rideOfferId),
      getPublicOfferMapLocation: (rideOfferId) =>
        rideLocationService.getPublicOfferMapLocation(rideOfferId),
    },
    drivingRoutingProvider,
  );
  const rideDriverProfileService = new RideDriverProfileService(
    new PrismaRideDriverProfileRepository(database, new PrismaAuditWriter(database)),
    storage,
    mediaStorageScope ?? null,
    {
      forPublicUsername: (username) => publicDriverVehicleVisibilityReader.forUsername(username),
    },
    {
      copy: async (driverUserId, offerId, photo) => {
        await rideVehiclePhotoService.replaceOfferVehiclePhoto(driverUserId, offerId, {
          contentType: photo.contentType,
          body: photo.body,
        });
      },
    },
    platformAdminService,
  );
  const rideDriverCardService = new RideDriverCardService(
    new PrismaRideDriverCardRepository(database, new PrismaAuditWriter(database)),
    rideDriverProfileService,
    userPresentationReader,
    platformAdminService,
  );
  const rideRequestResponseRepository = new PrismaRideRequestResponseRepository(database);
  const ridePickupDirectionsService = new RidePickupDirectionsService(
    rideRequestResponseRepository,
    drivingRoutingProvider,
  );
  const phoneVerificationService = new PhoneVerificationService(
    new PrismaPhoneRepository(database),
    config.WHATSAPP_VERIFY_NUMBER &&
      config.WHATSAPP_APP_SECRET &&
      config.WHATSAPP_WEBHOOK_VERIFY_TOKEN
      ? {
          number: config.WHATSAPP_VERIFY_NUMBER,
          appSecret: config.WHATSAPP_APP_SECRET,
          verifyToken: config.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
        }
      : null,
  );
  const rideContactService = new RideContactService(new PrismaRideContactRepository(database), {
    phonesOf: (userIds) => phoneVerificationService.phonesOf(userIds),
    findByUserIds: (userIds) => userPresentationReader.findByUserIds(userIds),
  });
  const rideRequestResponseService = new RideRequestResponseService(
    rideRequestResponseRepository,
    rideRequestRepository,
    userPresentationReader,
  );
  const rideCommunityInteractionService = new RideCommunityInteractionService(
    rideCommunityInteractionRepository,
    rideReferenceReader,
    userPresentationReader,
  );
  const whistleRepository = new PrismaWhistleRepository(database);
  const whistleStore = new RedisWhistleStore(redis);
  const whistleBoard = new WhistleBoardService(
    new PrismaWhistleBoardRepository(database, {
      communities: communityRepository,
      athletes: athletesRepository,
      events: eventRepository,
      users: canonicalUserReader,
      notifications: userNotificationRepository,
      gamers: new PrismaGamerWhistleBoardReader(database),
      rides: new PrismaRideWhistleBoardReader(database),
    }),
    whistleStore,
    createWhistleBoardCursor(config.TELEGRAM_BOT_TOKEN),
  );
  const whistleService = new WhistleService(
    whistleRepository,
    whistleStore,
    communityService,
    eventService,
    gamerService,
    canonicalUserReader,
    athletesService,
    {
      requireWhistleRead: (viewerUserId, rideRequestId) =>
        rideRequestService.requireWhistleRead(viewerUserId, rideRequestId),
      requireWhistlePost: (actorUserId, rideRequestId) =>
        rideRequestService.requireWhistlePost(actorUserId, rideRequestId),
      requireParticipationWhistle: (viewerUserId, participationId) =>
        rideParticipationService.requireParticipationWhistle(viewerUserId, participationId),
    },
    whistleBoard,
    createRideEligibility(database),
    requestDeviceTimeZone,
    createTeamRoomWhistleAccess(teamDisciplineService),
  );
  const teamGameMatchWhistleService = new TeamGameMatchWhistleService(
    new PrismaTeamGameMatchWhistleRepository(database),
    {
      isSideManager: (userId, teamId) =>
        teamService.requireCapability(userId, teamId, "MANAGE_LINEUP").then(
          () => true,
          () => false,
        ),
    },
    whistleService,
  );
  const teamGameScheduleService = new TeamGameScheduleService(
    new PrismaTeamGameScheduleRepository(database),
    {
      canViewTeam: (userId, teamId) => teamService.canViewTeam(userId, teamId),
      requireManageSchedule: (userId, teamId) =>
        teamService.requireCapability(userId, teamId, "MANAGE_TEAM_EVENTS"),
    },
    () => new Date(),
    (gameId) =>
      teamGameMatchWhistleService.retainAfterScheduleChange(gameId).catch((error: unknown) => {
        console.error(
          "Match Whistle retention extension failed",
          error instanceof Error ? error.name : "error",
        );
      }),
  );
  const discoveryRepository = new PrismaDiscoveryRepository(database);
  const homeNowSources = createHomeNowSources(
    {
      requests: requestService,
      gearUp: gearUpProductService,
      donations: donationService,
      fundMe: fundraisingService,
      places: placeService,
      rideOffers: rideOfferService,
      rideRequests: rideRequestService,
    },
    {
      async groups(userId) {
        const [hoomas, athletes] = await Promise.all([
          rideReferenceReader.listActiveMembershipCommunities(userId),
          rideReferenceReader.listActiveMembershipAthletes(userId),
        ]);
        return [
          ...hoomas.map(({ id, name }) => ({ kind: "HOOMA" as const, targetId: id, name })),
          ...athletes.map(({ id, name }) => ({ kind: "ATHLETES" as const, targetId: id, name })),
        ];
      },
      events: eventService,
      pitch: pitchShareTargetService,
      rides: rideRequestService,
      arena: arenaChallengeService,
    },
  );
  const discoveryService = new DiscoveryService(discoveryRepository, homeNowSources);

  return {
    eventShareService,
    database,
    redis,
    apiRateLimiter,
    readinessService,
    identityService,
    avatarService,
    passwordRecoveryService,
    phoneVerificationService,
    rideContactService,
    identityAdminService,
    platformAdminService,
    pageBannerService,
    placeService,
    placeMediaService,
    approvedPitchReader,
    pitchSuggestionService,
    pitchOwnerService,
    pitchOwnerProfileService,
    pitchResourceService,
    pitchScheduleService,
    pitchRateService,
    pitchSearchService,
    placeDirectionsService,
    gearUpDirectionsService,
    pitchDirectionsService,
    rideDirectionsService,
    ridePickupDirectionsService,
    rideMeetingPointDirectionsService,
    ridePlannedRouteService,
    pitchBookingService,
    pitchBookingShareService,
    pitchShareTargetService,
    pitchCalendarService,
    pitchAvailabilityWatchService,
    pitchModerationService,
    gearUpService,
    gearUpProductService,
    gearUpProductMediaService,
    gearUpSettingsService,
    communityService,
    communityIdentityMediaService,
    athletesService,
    athletesHeroService,
    athletesIdentityMediaService,
    athletesCalendarService,
    athletesPhotoService,
    teamService,
    teamIdentityMediaService,
    teamGameTacticsService,
    teamGameMatchWhistleService,
    teamGameScheduleService,
    teamDisciplineService,
    teamGameSquadService,
    teamGameGuestService,
    teamJoinRequestService,
    teamGameLifecycleService,
    teamGameCheckInService,
    teamGameListService,
    eventService,
    watchCulturalPosterService,
    watchMatchLogoService,
    gamerService,
    gamerMatchService,
    tournamentService,
    refereeBoardService,
    sportingRecords,
    teamGameOfficiating,
    privateOfficiating,
    refereeCenter,
    playOfficiating,
    refereeInvites,
    arenaEnrollmentService,
    trainingService,
    arenaChallengeService,
    playService,
    requestService,
    requestMediaService,
    donationService,
    donationMediaService,
    fundraisingService,
    fundraisingMediaService,
    helpTaxonomyService,
    locationProvider,
    rideOfferService,
    rideLocationService,
    rideVehiclePhotoService,
    rideMineService,
    rideRequestService,
    rideParticipationService,
    rideDriverProfileService,
    rideDriverCardService,
    rideRequestResponseService,
    rideCommunityInteractionService,
    userNotificationService,
    notificationDeliveryRepository: new PrismaNotificationDeliveryRepository(
      database,
      new PrismaAuditWriter(database),
    ),
    whistleService,
    discoveryService,
  };
}

export type AppContainer = ReturnType<typeof createContainer>;
