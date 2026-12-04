import {
  rideDestinationCatalogueQuerySchema,
  rideV2ListQuerySchema,
  rideV2OfferCreateSchema,
  rideV2OfferUpdateSchema,
  rideV2RequestCreateSchema,
  rideV2RequestUpdateSchema,
} from "@hooma/contracts/ride-products";

import type { Router } from "express";
import { createHash } from "node:crypto";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { getAuth } from "../../identity/http/auth-request.js";
import type { RideService } from "../application/ride.service.js";
import { RideError } from "../domain/ride-error.js";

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
      const userId = getAuth(request).userId;
      const input = rideV2OfferCreateSchema.parse(request.body);
      const item = await service.products.createProductOffer(userId, input, {
        operationId: creationOperationId(request.get("idempotency-key")),
        payloadHash: creationPayloadHash(input),
      });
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
      const userId = getAuth(request).userId;
      const input = rideV2RequestCreateSchema.parse(request.body);
      const item = await service.products.createProductRequest(userId, input, {
        operationId: creationOperationId(request.get("idempotency-key")),
        payloadHash: creationPayloadHash(input),
      });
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

function creationOperationId(value: string | undefined): string {
  if (
    !value ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  ) {
    throw new RideError(
      "RIDE_CREATION_OPERATION_REQUIRED",
      "A valid Idempotency-Key header is required",
    );
  }
  return value.toLowerCase();
}

function creationPayloadHash(input: unknown): string {
  return createHash("sha256").update(stableJson(input)).digest("hex");
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}
