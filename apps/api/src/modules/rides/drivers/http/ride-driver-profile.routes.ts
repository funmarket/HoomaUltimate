import { Buffer } from "node:buffer";
import { Router, raw } from "express";
import {
  rideDriverVehicleInputSchema,
  rideDriverRegistrationDraftSchema,
  rideDriverRegistrationCompleteSchema,
  rideDriverRegistrationSlotSchema,
  rideDriverDisplayPolicyConsentSchema,
} from "@hooma/contracts/rides";
import { asyncHandler } from "../../../../http/middleware/async-handler.js";
import { getAuth } from "../../../identity/http/auth-request.js";
import type { RideDriverProfileService } from "../application/ride-driver-profile.service.js";

export function createRideDriverProfileMemberRouter(service: RideDriverProfileService): Router {
  const router = Router();
  router.get(
    "/driver-profile",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      response.json(await service.getMine(getAuth(request).userId));
    }),
  );
  router.put(
    "/driver-profile",
    asyncHandler(async (request, response) => {
      const input = rideDriverVehicleInputSchema.parse(request.body);
      response.set("cache-control", "private, no-store").json(
        await service.saveMine(getAuth(request).userId, {
          make: input.make,
          model: input.model,
          year: input.year ?? null,
          color: input.color ?? null,
        }),
      );
    }),
  );
  router.delete(
    "/driver-profile",
    asyncHandler(async (request, response) => {
      await service.deleteMine(getAuth(request).userId);
      response.status(204).end();
    }),
  );
  router.get(
    "/driver-profile/photo",
    asyncHandler(async (request, response) => {
      const photo = await service.privatePhoto(getAuth(request).userId);
      response
        .type(photo.contentType)
        .set("cache-control", "private, no-store")
        .set("content-length", String(photo.sizeBytes))
        .send(Buffer.from(photo.body));
    }),
  );
  router.post(
    "/driver-profile/photo",
    raw({ type: "*/*", limit: "5mb" }),
    asyncHandler(async (request, response) => {
      const body = Buffer.isBuffer(request.body) ? new Uint8Array(request.body) : new Uint8Array();
      response
        .status(201)
        .set("cache-control", "private, no-store")
        .json(
          await service.uploadPhoto(getAuth(request).userId, {
            contentType: request.header("content-type") ?? "",
            body,
          }),
        );
    }),
  );
  router.delete(
    "/driver-profile/photo",
    asyncHandler(async (request, response) => {
      await service.deletePhoto(getAuth(request).userId);
      response.set("cache-control", "private, no-store").status(204).end();
    }),
  );
  router.get(
    "/driver-profile/registration",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(await service.getRegistration(getAuth(request).userId));
    }),
  );
  router.put(
    "/driver-profile/registration/draft",
    asyncHandler(async (request, response) => {
      const input = rideDriverRegistrationDraftSchema.parse(request.body);
      response
        .set("cache-control", "private, no-store")
        .json(await service.saveRegistrationDraft(getAuth(request).userId, input));
    }),
  );
  router.post(
    "/driver-profile/registration/complete",
    asyncHandler(async (request, response) => {
      const input = rideDriverRegistrationCompleteSchema.parse(request.body);
      response
        .set("cache-control", "private, no-store")
        .json(await service.completeRegistration(getAuth(request).userId, input));
    }),
  );
  router.put(
    "/driver-profile/registration/display-policy",
    asyncHandler(async (request, response) => {
      const input = rideDriverDisplayPolicyConsentSchema.parse(request.body);
      response
        .set("cache-control", "private, no-store")
        .json(await service.setDisplayPolicyConsent(getAuth(request).userId, input.version));
    }),
  );
  router.delete(
    "/driver-profile/registration/display-policy",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(await service.setDisplayPolicyConsent(getAuth(request).userId, null));
    }),
  );
  router.get(
    "/driver-profile/registration/photos/:slot",
    asyncHandler(async (request, response) => {
      const slot = rideDriverRegistrationSlotSchema.parse(request.params.slot);
      const photo = await service.privateRegistrationPhoto(getAuth(request).userId, slot);
      response
        .type(photo.contentType)
        .set("cache-control", "private, no-store")
        .set("x-content-type-options", "nosniff")
        .set("content-length", String(photo.sizeBytes))
        .send(Buffer.from(photo.body));
    }),
  );
  router.post(
    "/driver-profile/registration/photos/:slot",
    raw({ type: "*/*", limit: "5mb" }),
    asyncHandler(async (request, response) => {
      const slot = rideDriverRegistrationSlotSchema.parse(request.params.slot);
      const body = Buffer.isBuffer(request.body) ? new Uint8Array(request.body) : new Uint8Array();
      response
        .status(201)
        .set("cache-control", "private, no-store")
        .json(
          await service.uploadRegistrationPhoto(getAuth(request).userId, slot, {
            contentType: request.header("content-type") ?? "",
            body,
          }),
        );
    }),
  );
  router.post(
    "/offers/:offerId/photo/from-default-vehicle",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(
          await service.copyPhotoToOffer(getAuth(request).userId, String(request.params.offerId)),
        );
    }),
  );
  return router;
}

export function createRideDriverProfilePublicRouter(service: RideDriverProfileService): Router {
  const router = Router();
  router.get(
    "/driver-profile/:username",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(await service.publicProfile(String(request.params.username)));
    }),
  );
  router.get(
    "/driver-profile/:username/photo",
    asyncHandler(async (request, response) => {
      const photo = await service.publicPhoto(String(request.params.username));
      response
        .type(photo.contentType)
        .set("cache-control", "private, no-store")
        .set("content-length", String(photo.sizeBytes))
        .set("x-content-type-options", "nosniff")
        .send(Buffer.from(photo.body));
    }),
  );
  return router;
}
