/** A confirmed transaction refusal, never an ambiguous commit failure. */
export class WhistleSendExpiredError extends Error {
  readonly code = "WHISTLE_SEND_EXPIRED";

  constructor() {
    super("Whistle expired before it could be sent. Please try again.");
    this.name = "WhistleSendExpiredError";
  }
}
