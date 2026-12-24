import { Router } from "express";
import {
  locationReverseInputSchema,
  locationSearchInputSchema,
} from "@hooma/contracts/geolocation";
import { AppError } from "../../../http/errors/app-error.js";
import { asyncHandler } from "../../../http/middleware/async-handler.js";
import { LocationProviderError } from "../application/location-provider-error.js";
import type { LocationProvider } from "../application/location-provider.js";
import { acceptedLanguages } from "./accept-language.js";

export function createLocationMemberRouter(provider: LocationProvider): Router {
  const router = Router();
  router.post(
    "/search",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      const { query } = locationSearchInputSchema.parse(request.body);
      try {
        response.json(
          await provider.searchLocations(query, {
            languages: acceptedLanguages(request.header("accept-language")),
          }),
        );
      } catch (error) {
        if (error instanceof LocationProviderError) {
          console.warn("Location provider failure", error.diagnostic);
        }
        throw new AppError(
          503,
          "GEOLOCATION_UNAVAILABLE",
          "Location search is temporarily unavailable",
        );
      }
    }),
  );
  router.post(
    "/reverse",
    asyncHandler(async (request, response) => {
      response.set("cache-control", "private, no-store");
      const coordinates = locationReverseInputSchema.parse(request.body);
      try {
        response.json(
          await provider.reverseLocation(coordinates, {
            bypassCache: true,
            languages: acceptedLanguages(request.header("accept-language")),
          }),
        );
      } catch (error) {
        if (error instanceof LocationProviderError) {
          console.warn("Location provider failure", error.diagnostic);
        }
        throw new AppError(
          503,
          "GEOLOCATION_UNAVAILABLE",
          "Address lookup is temporarily unavailable",
        );
      }
    }),
  );
  return router;
}
