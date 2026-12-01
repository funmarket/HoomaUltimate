import { AppError } from "../../../http/errors/app-error.js";
import { PitchResourceError } from "../application/pitch-resource.error.js";
import { PitchScheduleError } from "../application/pitch-schedule.error.js";
import { PitchRateError } from "../application/pitch-rate.error.js";
import { PitchBookingError } from "../application/pitch-booking.error.js";
import { PitchCalendarError } from "../application/pitch-calendar.error.js";
import { PitchAvailabilityWatchError } from "../application/pitch-availability-watch.error.js";
export async function mapPitchResourceError<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (
      error instanceof PitchResourceError ||
      error instanceof PitchScheduleError ||
      error instanceof PitchRateError ||
      error instanceof PitchBookingError ||
      error instanceof PitchCalendarError ||
      error instanceof PitchAvailabilityWatchError
    )
      throw new AppError(error.statusCode, error.code, error.message);
    throw error;
  }
}
