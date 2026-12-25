import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { asyncHandler } from "../../../../http/middleware/async-handler.js";
import { getAuth } from "../../../identity/http/auth-request.js";
import type { RideContactService } from "../application/ride-contact.service.js";

const choiceSchema = z.object({ share: z.boolean() }).strict();

/**
 * Publishing an Offer and answering a Request are the two ways to become a driver. Both need a
 * finished Driver Card, and its confirmed number once phone verification is set up.
 */
export function createRideDriverGate(
  cards: { requireDriverCard(driverUserId: string): Promise<void> },
  contacts: Pick<RideContactService, "requireDriverPhone">,
  phoneEnabled: () => boolean,
): RequestHandler {
  return asyncHandler(async (request, _response, next) => {
    const { userId } = getAuth(request);
    await cards.requireDriverCard(userId);
    if (phoneEnabled()) await contacts.requireDriverPhone(userId);
    next();
  });
}

export function createRideDriverPhoneRequirement(
  contacts: Pick<RideContactService, "requireDriverPhone">,
  phoneEnabled: () => boolean,
): RequestHandler {
  return asyncHandler(async (request, _response, next) => {
    if (phoneEnabled()) await contacts.requireDriverPhone(getAuth(request).userId);
    next();
  });
}

export function createRideContactRouter(contacts: RideContactService): Router {
  const router = Router();
  const read = (load: (viewer: string, rideId: string) => Promise<unknown>) =>
    asyncHandler(async (request, response) => {
      response.set("Cache-Control", "private, no-store");
      response.json(await load(getAuth(request).userId, String(request.params.rideId)));
    });
  const write = (save: (actor: string, rideId: string, share: boolean) => Promise<void>) =>
    asyncHandler(async (request, response) => {
      const { share } = choiceSchema.parse(request.body);
      await save(getAuth(request).userId, String(request.params.rideId), share);
      response.sendStatus(204);
    });

  router.get(
    "/offers/:rideId/contacts",
    read((viewer, id) => contacts.forOffer(viewer, id)),
  );
  router.get(
    "/requests/:rideId/contacts",
    read((viewer, id) => contacts.forRequest(viewer, id)),
  );
  router.put(
    "/offers/:rideId/phone-share",
    write((actor, id, share) => contacts.shareOnOffer(actor, id, share)),
  );
  router.put(
    "/requests/:rideId/phone-share",
    write((actor, id, share) => contacts.shareOnRequest(actor, id, share)),
  );
  return router;
}
