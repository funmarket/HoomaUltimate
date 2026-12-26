import { Buffer } from "node:buffer";
import { Router, raw } from "express";
import {
  rideCommunityTargetsSchema,
  rideNearQuerySchema,
  rideOfferCompleteSchema,
  rideOfferCreateSchema,
  rideOfferUpdateSchema,
} from "@hooma/contracts/rides";
import { asyncHandler } from "../../../../http/middleware/async-handler.js";
import { getAuth } from "../../../identity/http/auth-request.js";
import { rideListQuery } from "../../shared/http/ride-list-query.js";
import type { RideOfferService } from "../application/ride-offer.service.js";
import type { RideVehiclePhotoService } from "../application/ride-vehicle-photo.service.js";

/** Offers: posting, reading and running a Ride a driver shares. */
export interface RideOfferPublicRouterServices {
  readonly offers: RideOfferService;
  readonly vehiclePhotos: RideVehiclePhotoService;
}

export function createRideOfferPublicRouter({
  offers,
  vehiclePhotos,
}: RideOfferPublicRouterServices): Router {
  const router = Router();

  router.get(
    "/offers",
    asyncHandler(async (request, response) => {
      response.json(
        await offers.listPublicOffers({
          ...rideListQuery(request.query),
          ...(request.query.near === undefined
            ? {}
            : { near: rideNearQuerySchema.parse(request.query.near) }),
        }),
      );
    }),
  );

  router.get(
    "/offers/:offerId/photo",
    asyncHandler(async (request, response) => {
      const photo = await vehiclePhotos.getPublicOfferVehiclePhoto(String(request.params.offerId));
      response
        .type(photo.contentType)
        .set("content-length", String(photo.sizeBytes))
        .send(Buffer.from(photo.body));
    }),
  );

  router.get(
    "/offers/:offerId",
    asyncHandler(async (request, response) => {
      response.json(await offers.getPublicOffer(String(request.params.offerId)));
    }),
  );

  return router;
}

export interface RideOfferMemberRouterServices {
  readonly offers: RideOfferService;
  readonly vehiclePhotos: RideVehiclePhotoService;
}

export function createRideOfferMemberRouter({
  offers,
  vehiclePhotos,
}: RideOfferMemberRouterServices): Router {
  const router = Router();

  router.post(
    "/offers",
    asyncHandler(async (request, response) => {
      response
        .status(201)
        .json(
          await offers.createOffer(
            getAuth(request).userId,
            rideOfferCreateSchema.parse(request.body),
          ),
        );
    }),
  );

  router.get(
    "/offers/:offerId/communities",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await offers.getOfferCommunityTargets(
          getAuth(request).userId,
          String(request.params.offerId),
        ),
      );
    }),
  );

  router.put(
    "/offers/:offerId/communities",
    asyncHandler(async (request, response) => {
      const targets = rideCommunityTargetsSchema.parse(request.body);
      response.json(
        await offers.setOfferCommunityTargets(
          getAuth(request).userId,
          String(request.params.offerId),
          targets,
        ),
      );
    }),
  );

  router.get(
    "/offers/:offerId/manage",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(
        await offers.getMyOffer(getAuth(request).userId, String(request.params.offerId)),
      );
    }),
  );

  router.get(
    "/offers/:offerId/origin",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(
          await offers.getPrivateOfferOrigin(
            getAuth(request).userId,
            String(request.params.offerId),
          ),
        );
    }),
  );

  router.get(
    "/offers/:offerId/history",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(
          await offers.getAuthorizedOfferHistory(
            getAuth(request).userId,
            String(request.params.offerId),
          ),
        );
    }),
  );

  router.get(
    "/offers/:offerId/photo",
    asyncHandler(async (request, response) => {
      const photo = await vehiclePhotos.getAuthorizedOfferVehiclePhoto(
        getAuth(request).userId,
        String(request.params.offerId),
      );
      response
        .type(photo.contentType)
        .set("cache-control", "private, no-store")
        .set("content-length", String(photo.sizeBytes))
        .send(Buffer.from(photo.body));
    }),
  );

  router.patch(
    "/offers/:offerId",
    asyncHandler(async (request, response) => {
      response.json(
        await offers.updateOffer(
          getAuth(request).userId,
          String(request.params.offerId),
          rideOfferUpdateSchema.parse(request.body),
        ),
      );
    }),
  );

  router.post(
    "/offers/:offerId/cancel",
    asyncHandler(async (request, response) => {
      response.json(
        await offers.cancelOffer(getAuth(request).userId, String(request.params.offerId)),
      );
    }),
  );

  router.post(
    "/offers/:offerId/depart",
    asyncHandler(async (request, response) => {
      response.json(
        await offers.departOffer(getAuth(request).userId, String(request.params.offerId)),
      );
    }),
  );

  router.post(
    "/offers/:offerId/complete",
    asyncHandler(async (request, response) => {
      response.json(
        await offers.completeOffer(
          getAuth(request).userId,
          String(request.params.offerId),
          rideOfferCompleteSchema.parse(request.body ?? {}).early === true,
        ),
      );
    }),
  );

  router.put(
    "/offers/:offerId/photo",
    raw({ type: "*/*", limit: "5mb" }),
    asyncHandler(async (request, response) => {
      const body = Buffer.isBuffer(request.body) ? new Uint8Array(request.body) : new Uint8Array();
      response.json(
        await vehiclePhotos.replaceOfferVehiclePhoto(
          getAuth(request).userId,
          String(request.params.offerId),
          {
            contentType: request.header("content-type") ?? "application/octet-stream",
            body,
          },
        ),
      );
    }),
  );

  router.delete(
    "/offers/:offerId/photo",
    asyncHandler(async (request, response) => {
      await vehiclePhotos.deleteOfferVehiclePhoto(
        getAuth(request).userId,
        String(request.params.offerId),
      );
      response.status(204).end();
    }),
  );

  router.get(
    "/offers/:offerId/stops",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(await offers.getOfferStops(getAuth(request).userId, String(request.params.offerId)));
    }),
  );

  return router;
}
