import { z } from "zod";
import {
  publicRideRequestSchema,
  ridePassengerPresentationSchema,
  rideEndpointPolicySchema,
  rideMatchDayLegSchema,
  rideTeamsSchema,
} from "./rides.js";

const idSchema = z.string().trim().min(1);

/** A driver's response to a Ride Request. OFFERED is shown to users as Pending. */
export const rideRequestResponseStatusSchema = z.enum(["OFFERED", "ACCEPTED", "REJECTED"]);

/** The responding driver's own response. It carries no pickup or coordinates. */
export const rideRequestResponseSchema = z.object({
  id: idSchema,
  rideRequestId: idSchema,
  status: rideRequestResponseStatusSchema,
  createdAt: z.string().datetime(),
  respondedAt: z.string().datetime().nullable(),
  /**
   * Whether the Request owner has explicitly shared the saved private pickup with this driver. A flag
   * only: never the pickup. Accepting a driver never sets it; the owner shares and revokes separately.
   */
  meetingPointShared: z.boolean(),
  /** Pickup confirmations of the selected pair; each party owns one. Either means the passenger is on board. */
  driverConfirmedPickupAt: z.string().datetime().nullable(),
  passengerConfirmedPickupAt: z.string().datetime().nullable(),
});

/**
 * The owner's saved private pickup as the selected driver may see it, only while the owner's explicit
 * share is live. Never part of a public projection, list, notification or the owner/Community reads.
 */
export const rideRequestSharedPickupSchema = z.object({
  label: z.string().min(1),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

/**
 * The signed-in viewer's own response to a Request and whether they may respond now. The server
 * decides eligibility (audience, ownership, journey type, OPEN state). Journey identity is not
 * exposed to a driver who has only seen an open Request, only to the selected driver of a live
 * selection (see `matchDayLeg` / `endpointPolicy`).
 */
export const rideRequestResponseStateSchema = z.object({
  response: rideRequestResponseSchema.nullable(),
  canRespond: z.boolean(),
  /**
   * The viewer is the selected driver of a live selection (their response is ACCEPTED and the Request
   * is still MATCHED), so the private coordination card is open to them. Server-derived.
   */
  selectionLive: z.boolean(),
  /**
   * The Request's saved desired departure, only while `selectionLive`: the selected driver already saw
   * it when responding. No pickup or coordinates. Null whenever the selection is not live.
   */
  requestedDepartureAt: z.string().datetime().nullable(),
  /**
   * The Request's saved journey direction enums, only while `selectionLive`, so the selected driver's
   * card can name the canonical Request type (`rideDirectionLabel`). Enums only: no pickup place,
   * event id or coordinates. Null when not live or when the Request has none; absent from an older API,
   * where the card keeps its generic label.
   */
  matchDayLeg: rideMatchDayLegSchema.nullable().optional(),
  endpointPolicy: rideEndpointPolicySchema.nullable().optional(),
  /** The two teams of a stadium ride, only while `selectionLive`; null when the passenger added none. */
  teams: rideTeamsSchema.nullable().optional(),
  /**
   * The owner's saved pickup, only while the selection is live AND the owner has shared it. Null in
   * every other state, so a revoked or closed share clears on the next read.
   */
  sharedPickup: rideRequestSharedPickupSchema.nullable().optional(),
});

/** A response as the Request owner reads it: the same facts plus the responding driver. */
export const rideRequestResponseForOwnerSchema = rideRequestResponseSchema.extend({
  driver: ridePassengerPresentationSchema.nullable(),
});

export const rideRequestResponseListForOwnerSchema = z.object({
  items: z.array(rideRequestResponseForOwnerSchema),
  nextCursor: z.string().min(1).nullable(),
});

export const rideRequestResponseOwnerQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: idSchema.optional(),
});

/** A driver's own response with the Request's public summary, whose status is the current one. */
export const rideMineResponseSchema = rideRequestResponseSchema.extend({
  request: publicRideRequestSchema,
  /**
   * Where the Request detail can currently be opened for this driver, or null. Server-decided: a
   * Community Request is linked only with a Community the driver and requester are both active in.
   */
  detailHref: z.string().min(1).nullable(),
});

export const rideMineResponseListSchema = z.object({
  items: z.array(rideMineResponseSchema),
  nextCursor: z.string().min(1).nullable(),
});

export const rideMineResponseQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  responseCursor: idSchema.optional(),
  /**
   * `active` narrows the list to live accepted Rides (a driver-selection Request that is MATCHED), so
   * a participant's open Rides are found directly rather than by paging through history.
   */
  selection: z.literal("active").optional(),
});

export type RideRequestResponseStatus = z.infer<typeof rideRequestResponseStatusSchema>;
export type RideRequestResponse = z.infer<typeof rideRequestResponseSchema>;
export type RideRequestResponseState = z.infer<typeof rideRequestResponseStateSchema>;
export type RideRequestResponseForOwner = z.infer<typeof rideRequestResponseForOwnerSchema>;
export type RideRequestResponseOwnerQuery = z.input<typeof rideRequestResponseOwnerQuerySchema>;
export type RideRequestResponseOwnerListQuery = z.infer<typeof rideRequestResponseOwnerQuerySchema>;
export type RideRequestResponseListForOwner = z.infer<typeof rideRequestResponseListForOwnerSchema>;
export type RideMineResponse = z.infer<typeof rideMineResponseSchema>;
export type RideMineResponseList = z.infer<typeof rideMineResponseListSchema>;
export type RideMineResponseQuery = z.input<typeof rideMineResponseQuerySchema>;
export type RideMineResponseListQuery = z.infer<typeof rideMineResponseQuerySchema>;
