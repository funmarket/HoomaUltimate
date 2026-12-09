import { Router } from "express";
import type { PitchOwnerService } from "../application/pitch-owner.service.js";
import type { PitchResourceService } from "../application/pitch-resource.service.js";
import type { PitchScheduleService } from "../application/pitch-schedule.service.js";
import type { PitchRateService } from "../application/pitch-rate.service.js";
import type { PitchBookingService } from "../application/pitch-booking.service.js";
import type { PitchCalendarService } from "../application/pitch-calendar.service.js";
import type { PitchAvailabilityWatchService } from "../application/pitch-availability-watch.service.js";
import type { PitchSuggestionService } from "../application/pitch-suggestion.service.js";
import { registerPitchWatchesRoutes } from "./pitch-member-watches.routes.js";
import { registerPitchCalendarRoutes } from "./pitch-member-calendar.routes.js";
import type { PitchBookingShareService } from "../application/pitch-booking-share.service.js";
import { registerPitchSharesRoutes } from "./pitch-member-shares.routes.js";
import { registerPitchShareTargetRoutes } from "./pitch-member-share-targets.routes.js";
import type { PitchShareTargetService } from "../application/pitch-share-target.service.js";
import { registerPitchBookingsRoutes } from "./pitch-member-bookings.routes.js";
import {
  registerPitchApplicationRoutes,
  registerPitchProfileRoutes,
} from "./pitch-member-profile.routes.js";
import { registerPitchResourcesRoutes } from "./pitch-member-resources.routes.js";
import { registerPitchPricingRoutes } from "./pitch-member-pricing.routes.js";
import { registerPitchSchedulesRoutes } from "./pitch-member-schedules.routes.js";
export { createPitchSharePublicRouter } from "./pitch-public-shares.routes.js";
export { createPitchPublicRouter } from "./pitch-public.routes.js";
export function createPitchMemberRouter(
  suggestions: PitchSuggestionService,
  owner: PitchOwnerService,
  resources: PitchResourceService,
  schedules: PitchScheduleService,
  rates: PitchRateService,
  bookings: PitchBookingService,
  calendar: PitchCalendarService,
  availabilityWatches: PitchAvailabilityWatchService,
  shares: PitchBookingShareService,
  shareTargets: PitchShareTargetService,
): Router {
  const router = Router();
  registerPitchWatchesRoutes(router, { availabilityWatches });
  registerPitchCalendarRoutes(router, { calendar });
  registerPitchSharesRoutes(router, { shares });
  registerPitchShareTargetRoutes(router, shareTargets);
  registerPitchBookingsRoutes(router, { bookings });
  registerPitchProfileRoutes(router, { suggestions, owner });
  registerPitchResourcesRoutes(router, { resources });
  registerPitchPricingRoutes(router, { rates });
  registerPitchSchedulesRoutes(router, { schedules });
  registerPitchApplicationRoutes(router, { owner });
  return router;
}
