export type PitchAvailabilityWatchErrorCode =
  | "INVALID_PITCH_AVAILABILITY_WATCH"
  | "PITCH_RESOURCE_NOT_FOUND"
  | "PITCH_SLOT_NOT_BOOKABLE"
  | "PITCH_SLOT_NOT_OCCUPIED"
  | "PITCH_AVAILABILITY_WATCH_NOT_FOUND"
  | "PITCH_AVAILABILITY_WATCH_CLOSED";

export class PitchAvailabilityWatchError extends Error {
  override readonly name = "PitchAvailabilityWatchError";

  constructor(
    readonly statusCode: number,
    readonly code: PitchAvailabilityWatchErrorCode,
    message: string,
  ) {
    super(message);
  }
}
