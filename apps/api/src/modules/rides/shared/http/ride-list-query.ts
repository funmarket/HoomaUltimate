import { rideContextSchema } from "@hooma/contracts/rides";

function numberQuery(value: unknown, fallback: number): number {
  const parsed = Number(value ?? fallback);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function stringQuery(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function dateQuery(value: unknown): Date | undefined {
  return typeof value === "string" && value.trim() ? new Date(value) : undefined;
}

export interface RideListQueryInput {
  readonly limit: number;
  readonly cursor?: string;
  readonly context?: "MATCHDAY" | "GENERAL";
  readonly eventId?: string;
  readonly destinationPlaceId?: string;
  readonly from?: Date;
}

/** The filters and cursor shared by the public Offer and Request lists. */
export function rideListQuery(query: {
  readonly limit?: unknown;
  readonly cursor?: unknown;
  readonly context?: unknown;
  readonly eventId?: unknown;
  readonly destinationPlaceId?: unknown;
  readonly from?: unknown;
}): RideListQueryInput {
  const input: RideListQueryInput = { limit: numberQuery(query.limit, 20) };
  const cursor = stringQuery(query.cursor);
  const context = stringQuery(query.context);
  const eventId = stringQuery(query.eventId);
  const destinationPlaceId = stringQuery(query.destinationPlaceId);
  const from = dateQuery(query.from);

  return {
    ...input,
    ...(cursor !== undefined ? { cursor } : {}),
    ...(context !== undefined ? { context: rideContextSchema.parse(context) } : {}),
    ...(eventId !== undefined ? { eventId } : {}),
    ...(destinationPlaceId !== undefined ? { destinationPlaceId } : {}),
    ...(from !== undefined ? { from } : {}),
  };
}
