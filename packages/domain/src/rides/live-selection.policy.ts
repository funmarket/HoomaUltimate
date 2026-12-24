/**
 * The selected driver of a Request is live from acceptance until the owner fulfils or cancels it:
 * the response is ACCEPTED and the Request is still MATCHED. No clock term applies. Only this state
 * keeps a Request past its original expiry; it never reopens discovery or further acceptance.
 * The single Ride lifecycle predicate; every runtime (API, Worker) imports it from here.
 */
export function isSelectedResponseLive(input: {
  readonly responseStatus: string;
  readonly requestStatus: string;
}): boolean {
  return input.responseStatus === "ACCEPTED" && input.requestStatus === "MATCHED";
}
