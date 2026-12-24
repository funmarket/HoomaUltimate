import type { PitchSuggestionService } from "../application/pitch-suggestion.service.js";
import type { PitchOwnerService } from "../application/pitch-owner.service.js";
import type { PitchResourceService } from "../application/pitch-resource.service.js";
import type { PitchScheduleService } from "../application/pitch-schedule.service.js";
import type { PitchRateService } from "../application/pitch-rate.service.js";
import type { PitchBookingService } from "../application/pitch-booking.service.js";
import type { PitchCalendarService } from "../application/pitch-calendar.service.js";
import type { PitchAvailabilityWatchService } from "../application/pitch-availability-watch.service.js";
import type { PitchBookingShareService } from "../application/pitch-booking-share.service.js";
export interface PitchMemberRouteDependencies {
  readonly suggestions: PitchSuggestionService;
  readonly owner: PitchOwnerService;
  readonly resources: PitchResourceService;
  readonly schedules: PitchScheduleService;
  readonly rates: PitchRateService;
  readonly bookings: PitchBookingService;
  readonly shares: PitchBookingShareService;
  readonly calendar: PitchCalendarService;
  readonly availabilityWatches: PitchAvailabilityWatchService;
}
