/**
 * Frontend-authored Ride input validation. The error carries a Ride catalog key and
 * its variables; pages translate it with `useRideText` instead of showing the raw
 * message. Server-authored errors are not represented here.
 */
export const RIDE_INPUT_MESSAGE_KEYS = [
  "rideAmountInvalid",
  "rideAmountDecimals",
  "rideAmountNotPositive",
  "rideAmountTooLarge",
  "rideAudienceReplaceRequired",
] as const;

export type RideInputMessageKey = (typeof RIDE_INPUT_MESSAGE_KEYS)[number];

export class RideInputError extends Error {
  readonly messageKey: RideInputMessageKey;
  readonly variables: Readonly<Record<string, string | number>> | undefined;

  constructor(
    messageKey: RideInputMessageKey,
    variables?: Readonly<Record<string, string | number>>,
  ) {
    super(messageKey);
    this.name = "RideInputError";
    this.messageKey = messageKey;
    this.variables = variables;
  }
}
