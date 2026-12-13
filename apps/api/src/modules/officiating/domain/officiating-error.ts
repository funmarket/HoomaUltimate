export type OfficiatingErrorCode =
  | "OFFICIATING_FIXTURE_NOT_FOUND"
  | "OFFICIATING_FORBIDDEN"
  | "OFFICIATING_NOT_ENABLED"
  | "OFFICIATING_NOT_READY"
  | "OFFICIATING_REVISION_CONFLICT"
  | "OFFICIATING_INVALID_TRANSITION"
  | "OFFICIATING_STOPPAGE_CONFLICT"
  | "OFFICIATING_EVENT_NOT_ALLOWED"
  | "OFFICIATING_PARTICIPANT_INVALID"
  | "OFFICIATING_ASSIGNMENT_CONFLICT"
  | "OFFICIATING_REPLACEMENT_UNAVAILABLE_LIVE"
  | "OFFICIATING_OFFICIAL_NOT_FOUND";

export class OfficiatingError extends Error {
  constructor(
    readonly code: OfficiatingErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "OfficiatingError";
  }
}
