import {
  rideDestinationCatalogueQuerySchema,
  rideV2ListQuerySchema,
  rideV2OfferCreateSchema,
  rideV2OfferUpdateSchema,
  rideV2RequestCreateSchema,
  rideV2RequestUpdateSchema,
} from "@hooma/contracts/ride-products";

import type { Router } from "express";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { RideService } from "../application/ride.service.js";

export function registerRideProductPublicRoutes(router: Router, service: RideService) {
  router.get(
    "/v2/offers",
    asyncHandler(async (request, response) => {
      response.json(
        await service.products.listPublicProductOffers(rideV2ListQuerySchema.parse(request.query)),
      );
    }),
  );
  router.get(
    "/v2/requests",
    asyncHandler(async (request, response) => {
      response.json(
        await service.products.listPublicProductRequests(
          rideV2ListQuerySchema.parse(request.query),
        ),
      );
    }),
  );
  router.get(
    "/v2/offers/:offerId",
    asyncHandler(async (request, response) => {
      response.json(await service.products.getPublicProductOffer(String(request.params.offerId)));
    }),
  );
  router.get(
    "/v2/requests/:requestId",
    asyncHandler(async (request, response) => {
      response.json(
        await service.products.getPublicProductRequest(String(request.params.requestId)),
      );
    }),
  );
}

export function registerRideProductMemberRoutes(router: Router, service: RideService) {
  router.get(
    "/v2/mine/offers",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(
          await service.products.listOwnerProductOffers(
            getAuth(request).userId,
            rideV2ListQuerySchema.parse(request.query),
          ),
        );
    }),
  );
  router.get(
    "/v2/mine/requests",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(
          await service.products.listOwnerProductRequests(
            getAuth(request).userId,
            rideV2ListQuerySchema.parse(request.query),
          ),
        );
    }),
  );
  router.get(
    "/v2/mine/participating",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(
          await service.products.listParticipatingProductOffers(
            getAuth(request).userId,
            rideV2ListQuerySchema.parse(request.query),
          ),
        );
    }),
  );
  router.get(
    "/v2/offers/:offerId/history",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(
          await service.products.getProductOfferHistory(
            getAuth(request).userId,
            String(request.params.offerId),
          ),
        );
    }),
  );
  router.get(
    "/v2/offers/:offerId/manage",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(
          await service.products.getOwnerProductOffer(
            getAuth(request).userId,
            String(request.params.offerId),
          ),
        );
    }),
  );
  router.get(
    "/v2/requests/:requestId/manage",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(
          await service.products.getOwnerProductRequest(
            getAuth(request).userId,
            String(request.params.requestId),
          ),
        );
    }),
  );
  router.get(
    "/v2/communities/:communityId/requests",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(
          await service.products.listCommunityProductRequests(
            getAuth(request).userId,
            String(request.params.communityId),
            rideV2ListQuerySchema.parse(request.query),
          ),
        );
    }),
  );
  router.get(
    "/v2/communities/:communityId/requests/:requestId",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(
          await service.products.getCommunityProductRequest(
            getAuth(request).userId,
            String(request.params.communityId),
            String(request.params.requestId),
          ),
        );
    }),
  );

  router.post(
    "/v2/offers",
    asyncHandler(async (request, response) => {
      const item = await service.products.createProductOffer(
        getAuth(request).userId,
        rideV2OfferCreateSchema.parse(request.body),
      );
      response.status(201).set("cache-control", "private, no-store").json(item);
    }),
  );
  router.patch(
    "/v2/offers/:offerId",
    asyncHandler(async (request, response) => {
      const item = await service.products.updateProductOffer(
        getAuth(request).userId,
        String(request.params.offerId),
        rideV2OfferUpdateSchema.parse(request.body),
      );
      response.set("cache-control", "private, no-store").json(item);
    }),
  );
  router.post(
    "/v2/requests",
    asyncHandler(async (request, response) => {
      const item = await service.products.createProductRequest(
        getAuth(request).userId,
        rideV2RequestCreateSchema.parse(request.body),
      );
      response.status(201).set("cache-control", "private, no-store").json(item);
    }),
  );
  router.patch(
    "/v2/requests/:requestId",
    asyncHandler(async (request, response) => {
      const item = await service.products.updateProductRequest(
        getAuth(request).userId,
        String(request.params.requestId),
        rideV2RequestUpdateSchema.parse(request.body),
      );
      response.set("cache-control", "private, no-store").json(item);
    }),
  );

  for (const [action, status] of [
    ["cancel", "CANCELLED"],
    ["depart", "DEPARTED"],
    ["complete", "COMPLETED"],
  ] as const) {
    router.post(
      `/v2/offers/:offerId/${action}`,
      asyncHandler(async (request, response) => {
        response
          .set("cache-control", "private, no-store")
          .json(
            await service.products.setProductOfferStatus(
              getAuth(request).userId,
              String(request.params.offerId),
              status,
            ),
          );
      }),
    );
  }
  router.post(
    "/v2/requests/:requestId/cancel",
    asyncHandler(async (request, response) => {
      response
        .set("cache-control", "private, no-store")
        .json(
          await service.products.cancelProductRequest(
            getAuth(request).userId,
            String(request.params.requestId),
          ),
        );
    }),
  );

  router.get(
    "/destinations",
    asyncHandler(async (request, response) => {
      getAuth(request);
      response
        .set("cache-control", "private, no-store")
        .json(
          await service.products.listDestinations(
            rideDestinationCatalogueQuerySchema.parse(request.query),
          ),
        );
    }),
  );
}
