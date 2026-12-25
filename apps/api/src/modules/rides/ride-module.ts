import type { PrismaClient } from "@hooma/database";
import type { ObjectStorage } from "@hooma/storage";
import { RideContactService } from "./trip/application/ride-contact.service.js";
import { PrismaRideContactRepository } from "./trip/infrastructure/prisma-ride-contact.repository.js";
import { RideCommunityInteractionService } from "./requests/application/ride-community-interaction.service.js";
import { RideRequestResponseService } from "./matching/application/ride-request-response.service.js";
import { RideDirectionsService } from "./trip/application/ride-directions.service.js";
import { RideMeetingPointDirectionsService } from "./trip/application/ride-meeting-point-directions.service.js";
import { RidePlannedRouteService } from "./trip/application/ride-planned-route.service.js";
import { RidePickupDirectionsService } from "./trip/application/ride-pickup-directions.service.js";
import { RideLocationService } from "./trip/application/ride-location.service.js";
import { RideMineService } from "./trip/application/ride-mine.service.js";
import { RideVehiclePhotoService } from "./offers/application/ride-vehicle-photo.service.js";
import { RideJourneyValidator } from "./shared/application/ride-journey.validator.js";
import { RideOfferService } from "./offers/application/ride-offer.service.js";
import { RideRequestService } from "./requests/application/ride-request.service.js";
import { RideParticipationService } from "./matching/application/ride-participation.service.js";
import { RideDriverPhotoStore } from "./drivers/application/ride-driver-photo.store.js";
import { RideDriverProfileService } from "./drivers/application/ride-driver-profile.service.js";
import { PrismaRideCommunityInteractionRepository } from "./requests/infrastructure/prisma-ride-community-interaction.repository.js";
import { PrismaRideReferenceReader } from "./shared/infrastructure/prisma-ride-reference.readers.js";
import { PrismaRideVehiclePhotoRepository } from "./offers/infrastructure/prisma-ride-vehicle-photo.repository.js";
import { PrismaRideDriverProfileRepository } from "./drivers/infrastructure/prisma-ride-driver-profile.repository.js";
import { RideDriverCardService } from "./drivers/application/ride-driver-card.service.js";
import { PrismaRideDriverCardRepository } from "./drivers/infrastructure/prisma-ride-driver-card.repository.js";
import { RideMeetingPointService } from "./trip/application/ride-meeting-point.service.js";
import { PrismaRideWhistleBoardReader } from "./trip/infrastructure/prisma-ride-whistle-board.reader.js";
import { createRideRepositories } from "./ride-repositories.js";

type Dependency<
  Service extends abstract new (...args: never[]) => unknown,
  Position extends number,
> = ConstructorParameters<Service>[Position];

export interface RideModuleDependencies {
  readonly database: PrismaClient;
  readonly audit: Dependency<typeof PrismaRideDriverCardRepository, 1>;
  readonly storage: ObjectStorage | null;
  readonly mediaStorageScope: Dependency<typeof RideDriverPhotoStore, 2>;
  readonly locationProvider: Dependency<typeof RideLocationService, 1>;
  readonly drivingRoutingProvider: Dependency<typeof RideDirectionsService, 1>;
  readonly approvedPitchReader: Dependency<typeof RideJourneyValidator, 2>;
  readonly userPresentationReader: Dependency<typeof RideDriverCardService, 2>;
  readonly platformAdminService: Dependency<typeof RideDriverCardService, 3>;
  readonly phoneVerificationService: Pick<Dependency<typeof RideContactService, 1>, "phonesOf">;
  readonly publicDriverVehicleVisibilityReader: {
    readonly forUsername: Dependency<typeof RideDriverProfileService, 2>["forPublicUsername"];
  };
}

/** Builds the Ride module from the capabilities other modules lend it. */
export function createRideModule({
  database,
  audit,
  storage,
  mediaStorageScope,
  locationProvider,
  drivingRoutingProvider,
  approvedPitchReader,
  userPresentationReader,
  platformAdminService,
  phoneVerificationService,
  publicDriverVehicleVisibilityReader,
}: RideModuleDependencies) {
  const repositories = createRideRepositories(database);
  const rideReferenceReader = new PrismaRideReferenceReader(database);
  const rideVehiclePhotoRepository = new PrismaRideVehiclePhotoRepository(database);
  const rideCommunityInteractionRepository = new PrismaRideCommunityInteractionRepository(database);
  const rideJourneyValidator = new RideJourneyValidator(
    rideReferenceReader,
    rideReferenceReader,
    approvedPitchReader,
  );
  const rideOfferService = new RideOfferService(
    repositories.offers,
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
    repositories.offers,
    rideOfferService,
    rideVehiclePhotoRepository,
    storage,
  );
  const rideMineService = new RideMineService(
    repositories.offers,
    repositories.requests,
    repositories.participations,
  );
  const rideRequestService = new RideRequestService(
    repositories.requests,
    rideReferenceReader,
    rideJourneyValidator,
    repositories.offers,
  );
  const rideParticipationService = new RideParticipationService(
    repositories.offers,
    repositories.participations,
  );
  const rideMeetingPointService = new RideMeetingPointService(
    repositories.offers,
    repositories.meetingPoints,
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
    rideMeetingPointService,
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
  const rideDriverProfileRepository = new PrismaRideDriverProfileRepository(database, audit);
  const rideDriverProfileService = new RideDriverProfileService(
    rideDriverProfileRepository,
    new RideDriverPhotoStore(rideDriverProfileRepository, storage, mediaStorageScope),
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
    new PrismaRideDriverCardRepository(database, audit),
    rideDriverProfileService,
    userPresentationReader,
    platformAdminService,
    { phonesOf: (userIds) => phoneVerificationService.phonesOf(userIds) },
  );
  const ridePickupDirectionsService = new RidePickupDirectionsService(
    repositories.responses,
    drivingRoutingProvider,
  );
  const rideContactService = new RideContactService(new PrismaRideContactRepository(database), {
    phonesOf: (userIds) => phoneVerificationService.phonesOf(userIds),
    findByUserIds: (userIds) => userPresentationReader.findByUserIds(userIds),
  });
  const rideRequestResponseService = new RideRequestResponseService(
    repositories.responses,
    repositories.requests,
    userPresentationReader,
  );
  const rideCommunityInteractionService = new RideCommunityInteractionService(
    rideCommunityInteractionRepository,
    rideReferenceReader,
    userPresentationReader,
  );

  return {
    rideWhistleBoardReader: new PrismaRideWhistleBoardReader(database),
    rideCommunityInteractionService,
    rideContactService,
    rideDirectionsService,
    rideDriverCardService,
    rideDriverProfileService,
    rideLocationService,
    rideMeetingPointDirectionsService,
    rideMeetingPointService,
    rideMineService,
    rideOfferService,
    rideParticipationService,
    ridePickupDirectionsService,
    ridePlannedRouteService,
    rideReferenceReader,
    rideRequestResponseService,
    rideRequestService,
    rideVehiclePhotoService,
  };
}

export type RideModule = ReturnType<typeof createRideModule>;
