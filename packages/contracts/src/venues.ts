import { VENUE_SALE_UNITS, type VenueSaleUnit as SaleUnit } from "./venues-catalog.js";
import { z } from "zod";
import { contactPhoneSchema } from "./contact-phone.js";
export { contactPhoneSchema } from "./contact-phone.js";
import { countryCodeSchema } from "./countries.js";
import type { PublicPlaceSummary } from "./places.js";
import { supportedCashCurrencies } from "./money.js";
import { isIanaTimeZone } from "./time/iana-time-zone.js";

export * from "./venues-catalog.js";
export * from "./venue-guest-questions.js";
export * from "./venue-open-match-policy.js";
export * from "./venue-credit-policy.js";
export * from "./venue-booking-lifecycle.js";
import type { VenueCreditSummary } from "./venue-credit-policy.js";
import type {
  VenueGuestAnswer,
  VenueGuestQuestion,
  VenueGuestPolicy,
} from "./venue-guest-questions.js";

const id = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_-]+$/);
const shortText = z.string().trim().min(1).max(160);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(value + "T00:00:00Z");
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  });
export const venueCurrencies: readonly string[] =
  typeof Intl.supportedValuesOf === "function"
    ? Intl.supportedValuesOf("currency")
    : supportedCashCurrencies;
const venueCurrencySchema = z.string().refine((value) => venueCurrencies.includes(value));
const money = z.number().int().min(0).max(10_000_000);
const time = z.string().datetime();
export const venueKindSchema = z.enum(["RENTAL", "GYM", "CLASS"]);
export const venuePaymentMethodSchema = z.enum(["CASH", "PAY_BY_PHONE", "PAY_ON_SITE"]);
/** EXPIRED is a request nobody decided in time; it is derived from its deadline, never written. */
export const venueBookingStatusSchema = z.enum([
  "PENDING",
  "CONFIRMED",
  "DECLINED",
  "CANCELLED",
  "EXPIRED",
]);
export const venueHostApprovalSchema = z.enum(["PENDING", "APPROVED", "REFUSED"]);
const quantity = z.coerce.number().int().min(1).max(500);
const units = z.coerce.number().int().min(1).max(30);

export const venueResourceSchema = z
  .object({
    id,
    name: shortText,
    capacity: z.number().int().min(1).max(500),
    exclusive: z.boolean(),
  })
  .strict();

export const venueOptionSchema = z
  .object({
    id,
    resourceId: id,
    name: shortText,
    unit: z.enum(["SESSION", "DAY_PASS", "VISIT_PACK", "MEMBERSHIP", "NIGHT", "CAMP"]),
    catalogueUnit: id.optional(),
    durationMinutes: z.number().int().min(1).max(527040),
    maxUnits: z.number().int().min(1).max(30),
    minQuantity: z.number().int().min(1).max(500),
    maxQuantity: z.number().int().min(1).max(500),
    priceMinor: money,
    rateBasis: z.enum(["BOOKING", "PERSON"]),
    includedVisits: z.number().int().min(1).max(1000).optional(),
  })
  .strict();

export const venueScheduleSchema = z
  .object({
    resourceId: id,
    weekday: z.number().int().min(0).max(6),
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
    cadenceMinutes: z.number().int().min(1).max(1440).optional(),
    fromDate: date.optional(),
    throughDate: date.optional(),
  })
  .strict()
  .refine((row) => row.endMinute > row.startMinute)
  .refine(({ fromDate, throughDate }) => !fromDate || !throughDate || fromDate <= throughDate);

export const venueExtraSchema = z
  .object({
    id,
    name: shortText,
    priceMinor: money,
    rateBasis: z.enum(["BOOKING", "PERSON", "UNIT"]),
    requiresSizing: z.boolean().optional(),
  })
  .strict();

export const venueListingInputSchema = z
  .object({
    kind: venueKindSchema,
    placeId: id.nullable(),
    title: shortText,
    description: z.string().trim().max(3000),
    activityId: id,
    customActivity: shortText.optional(),
    customCategory: id.optional(),
    attributes: z
      .record(
        z.string(),
        z.union([shortText, z.number().finite(), z.boolean(), z.array(shortText).max(30)]),
      )
      .default({}),
    amenities: z.array(shortText).max(40).default([]),
    safety: z
      .object({
        flags: z.array(z.enum(["lessons", "gear", "camera", "women", "license"])).max(5),
        minimumAge: z.number().int().min(0).max(99).optional(),
        instructions: z.string().trim().max(2000).optional(),
      })
      .strict()
      .optional(),
    resources: z.array(venueResourceSchema).min(1).max(24),
    options: z.array(venueOptionSchema).min(1).max(48),
    schedules: z.array(venueScheduleSchema).min(1).max(120),
    blackoutDates: z.array(date).max(120).default([]),
    extras: z.array(venueExtraSchema).max(30).default([]),
    currency: venueCurrencySchema,
    paymentMethods: z.array(venuePaymentMethodSchema).min(1).max(3),
    instructions: z.string().trim().max(2000).default(""),
    published: z.boolean().default(true),
    delivery: z.enum(["ONLINE", "CLIENT_LOCATION", "ARRANGED"]).optional(),
    standaloneLocation: z
      .object({
        city: shortText.optional(),
        countryCode: countryCodeSchema.optional(),
        timezone: z.string().min(1).max(100).refine(isIanaTimeZone),
      })
      .strict()
      .optional(),
  })
  .strict();

/** The key lets a repeated submit of one new listing return the listing it already created. */
export const venueListingCreateSchema = venueListingInputSchema.extend({
  creationKey: id.optional(),
});
export const venueHostDecisionSchema = z
  .object({
    revision: z.number().int().positive(),
    status: venueHostApprovalSchema.exclude(["PENDING"]),
  })
  .strict();

export const venueListingUpdateSchema = z
  .object({
    revision: z.number().int().positive(),
    listing: venueListingInputSchema,
  })
  .strict();

export const venueBrowseQuerySchema = z
  .object({
    kind: venueKindSchema.optional(),
    category: id.optional(),
    q: shortText.optional(),
    city: shortText.optional(),
    countryCode: countryCodeSchema.optional(),
    activityId: id.optional(),
    localizedMatches: z
      .string()
      .max(3800)
      .transform((value) => value.split(","))
      .pipe(z.array(id).max(100))
      .optional(),
    after: id.optional(),
  })
  .strict();

export const venueManagementQuerySchema = z.object({ after: id.optional() }).strict();
export const venuePlaceResourcesQuerySchema = z
  .object({ kind: venueKindSchema, editingListingId: id.optional() })
  .strict();
export const venueBookingQuerySchema = venueManagementQuerySchema.extend({
  scope: z.enum(["customer", "owner"]).default("customer"),
});

export const venueAvailabilityQuerySchema = z
  .object({
    optionId: id,
    date,
    quantity: quantity.default(1),
    units: units.default(1),
  })
  .strict();

export const venueAvailabilityDaysQuerySchema = venueAvailabilityQuerySchema.extend({
  days: z.coerce.number().int().min(1).max(14).default(7),
});
export type VenueAvailabilityDaysQuery = z.infer<typeof venueAvailabilityDaysQuerySchema>;
export interface VenueAvailabilityDaysResult {
  dates: string[];
}

export const venueQuoteInputSchema = z
  .object({
    optionId: id,
    startsAt: time,
    quantity,
    units,
    extraIds: z.array(id).max(30).default([]),
    openSpots: z.number().int().min(1).max(499).optional(),
    bundle: z.boolean().optional(),
    creditSourceId: id.optional(),
  })
  .strict();

export const venueBookingInputSchema = z
  .object({
    quoteId: id,
    idempotencyKey: id,
    paymentMethod: venuePaymentMethodSchema,
    notes: z.string().trim().max(2000).default(""),
    guestAnswers: z
      .record(id, z.union([z.string().trim().min(1).max(160), z.number().finite()]))
      .refine((value) => Object.keys(value).length <= 20)
      .optional(),
    contactPhone: contactPhoneSchema.optional(),
  })
  .strict();

export const venueBookingUpdateSchema = z
  .object({
    revision: z.number().int().positive(),
    status: venueBookingStatusSchema.exclude(["PENDING", "EXPIRED"]),
  })
  .strict();

export type VenueKind = z.infer<typeof venueKindSchema>;
export type VenueResource = z.infer<typeof venueResourceSchema>;
export type VenueOption = z.infer<typeof venueOptionSchema>;
export type VenueSchedule = z.infer<typeof venueScheduleSchema>;
export type VenueExtra = z.infer<typeof venueExtraSchema>;
export type VenueListingInput = z.infer<typeof venueListingInputSchema>;
export type VenueListingCreate = z.infer<typeof venueListingCreateSchema>;
export type VenueHostApproval = z.infer<typeof venueHostApprovalSchema>;
export type VenueHostDecision = z.infer<typeof venueHostDecisionSchema>;
export type VenueListingUpdate = z.infer<typeof venueListingUpdateSchema>;
export type VenueBrowseQuery = z.infer<typeof venueBrowseQuerySchema>;
export type VenueAvailabilityQuery = z.infer<typeof venueAvailabilityQuerySchema>;
export type VenueQuoteInput = z.infer<typeof venueQuoteInputSchema>;
export type VenueBookingInput = z.infer<typeof venueBookingInputSchema>;
export type VenueBookingQuery = z.infer<typeof venueBookingQuerySchema>;
export type VenueBookingUpdate = z.infer<typeof venueBookingUpdateSchema>;
export type VenueBookingStatus = z.infer<typeof venueBookingStatusSchema>;
export type VenuePaymentMethod = z.infer<typeof venuePaymentMethodSchema>;
export type VenuePlace = Pick<
  PublicPlaceSummary,
  | "id"
  | "name"
  | "address"
  | "city"
  | "countryCode"
  | "timezone"
  | "latitude"
  | "longitude"
  | "imageUrl"
  | "images"
> & { phone?: PublicPlaceSummary["phone"] };

export interface VenueListing extends VenueListingInput {
  id: string;
  revision: number;
  place: VenuePlace | null;
  timezone: string | null;
  /** The Place owner's answer for a class held at their Place; null when none is needed. */
  hostApproval: VenueHostApproval | null;
}

export interface VenuePlaceResourcesResult {
  resources: VenueResource[];
  /** The Place owner may rename or resize a shared space; an instructor uses it as it is. */
  canEdit: boolean;
}

/** A class another member wants to hold at a Place the viewer owns. */
export interface VenueHostRequest {
  listing: VenueListing;
  publisher: { displayName: string; username: string; photoUrl: string | null } | null;
}
export interface VenueHostRequestsResult {
  requests: VenueHostRequest[];
  nextCursor: string | null;
}
export interface VenueHostRequestResult {
  request: VenueHostRequest;
}

export interface VenueSlot {
  startsAt: string;
  endsAt: string;
  available: boolean;
}

export type VenueQuoteLine = {
  label: string;
  quantity: number;
  amountMinor: number;
};

export interface VenueQuote {
  id: string;
  expiresAt: string;
  startsAt: string;
  endsAt: string;
  currency: string;
  totalMinor: number;
  lines: VenueQuoteLine[];
  includedSessions?: number;
}

export interface VenueBooking {
  id: string;
  listingId: string;
  listingTitle: string;
  optionName: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  quantity: number;
  units: number;
  currency: string;
  totalMinor: number;
  lines: VenueQuoteLine[];
  paymentMethod: VenuePaymentMethod;
  instructions: string;
  notes: string;
  contactPhone: string | null;
  /** Who this viewer can Whistle about the booking; present on booking reads only. */
  counterpart?: { username: string; displayName: string } | null;
  guestAnswers?: VenueGuestAnswer[];
  openMatch?: { spotLimit: number; joined: number; open: boolean; remaining: number } | null;
  canOpenMatch?: boolean;
  credit?: VenueCreditSummary | null;
  creditSourceId?: string | null;
  requests: VenueBookingRequest[];
  status: VenueBookingStatus;
  revision: number;
}

export interface VenueBrowseResult {
  listings: VenueListing[];
  nextCursor: string | null;
}
export interface VenueListingResult {
  listing: VenueListing;
}
export interface VenuePlacesResult {
  places: VenuePlace[];
  nextCursor: string | null;
}
export interface VenueAvailabilityResult {
  slots: VenueSlot[];
}
export interface VenueQuoteResult {
  quote: VenueQuote;
}
export interface VenueBookingResult {
  booking: VenueBooking;
}
export interface VenueBookingDetailResult extends VenueBookingResult {
  viewerRole: "OWNER" | "CUSTOMER";
}
export interface VenueBookingsResult {
  bookings: VenueBooking[];
  nextCursor: string | null;
}

export const venueBookingRequestInputSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("EXTENSION"),
      revision: z.number().int().positive(),
      additionalUnits: z.number().int().min(1).max(29),
      expectedTotalMinor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
      expectedEndsAt: time.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("CUSTOM"),
      revision: z.number().int().positive(),
      message: z.string().trim().min(1).max(2000),
    })
    .strict(),
]);

export const venueExtensionPreviewSchema = z
  .object({
    revision: z.coerce.number().int().positive(),
    additionalUnits: z.coerce.number().int().min(1).max(29),
  })
  .strict();
export type VenueExtensionPreviewInput = z.infer<typeof venueExtensionPreviewSchema>;
export interface VenueExtensionPreview {
  additionalUnits: number;
  maxAdditionalUnits: number;
  endsAt: string;
  addedMinor: number;
  totalMinor: number;
}
export const venueBookingRequestUpdateSchema = z
  .object({
    revision: z.number().int().positive(),
    status: z.enum(["APPROVED", "REFUSED", "FOLLOW_UP"]),
  })
  .strict();

export type VenueBookingRequestInput = z.infer<typeof venueBookingRequestInputSchema>;
export type VenueBookingRequestUpdate = z.infer<typeof venueBookingRequestUpdateSchema>;

export interface VenueBookingRequest {
  id: string;
  kind: VenueBookingRequestInput["kind"];
  status: VenueBookingRequestUpdate["status"] | "PENDING" | "CANCELLED";
  message: string | null;
  additionalUnits: number | null;
  endsAt: string | null;
  addedMinor: number | null;
  totalMinor: number | null;
}

const longUnits: Partial<Record<SaleUnit, { unit: VenueOption["unit"]; days: number }>> = {
  DAY_PASS: { unit: "DAY_PASS", days: 1 },
  MULTI_ENTRY_PACK: { unit: "VISIT_PACK", days: 30 },
  MONTHLY_30_DAYS: { unit: "MEMBERSHIP", days: 30 },
  QUARTERLY: { unit: "MEMBERSHIP", days: 90 },
  ANNUAL: { unit: "MEMBERSHIP", days: 365 },
  PER_NIGHT: { unit: "NIGHT", days: 1 },
  MULTI_DAY: { unit: "CAMP", days: 1 },
};

export function saleSettings(
  key: SaleUnit,
): Pick<VenueOption, "unit" | "durationMinutes" | "catalogueUnit"> {
  const long = longUnits[key];
  return {
    catalogueUnit: key,
    unit: long?.unit ?? "SESSION",
    durationMinutes: long ? long.days * 1440 : (VENUE_SALE_UNITS[key].minutes ?? 60),
  };
}

/** Only the public facts of a confirmed open match, never the organizer's contact or answers. */
export interface VenueOpenMatchCard {
  bookingId: string;
  listingId: string;
  title: string;
  optionName: string;
  startsAt: string;
  endsAt: string;
  currency: string;
  totalMinor: number;
  reservedQuantity: number;
  coverUrl?: string | null;
  placeName?: string | null;
  timezone: string;
  remaining: number;
  status: VenueBookingStatus;
  open: boolean;
  participantQuestions: VenueGuestQuestion[];
  safety?: VenueGuestPolicy | null;
}
export const venueOpenMatchUpdateSchema = z
  .object({
    revision: z.number().int().positive(),
    spots: z.number().int().min(1).max(499),
    open: z.boolean(),
  })
  .strict();
export type VenueOpenMatchUpdate = z.infer<typeof venueOpenMatchUpdateSchema>;
export const venueOpenMatchJoinSchema = z
  .object({
    answers: z
      .record(id, z.union([z.string().trim().min(1).max(160), z.number().finite()]))
      .refine((value) => Object.keys(value).length <= 20)
      .optional(),
  })
  .strict();
export type VenueOpenMatchJoin = z.infer<typeof venueOpenMatchJoinSchema>;
export const venueOpenMatchInviteSchema = z
  .object({ username: z.string().trim().min(1).max(65) })
  .strict();
export interface VenueOpenMatchInviteResult {
  invited: { displayName: string; username: string; photoUrl: string | null };
}
export interface VenueOpenMatchResult {
  match: VenueOpenMatchCard;
  joined: boolean;
}
export const venueOpenMatchShareSchema = z
  .object({
    targetType: z.enum(["COMMUNITY", "ATHLETES"]),
    targetId: id,
    shared: z.boolean(),
  })
  .strict();
export type VenueOpenMatchShare = z.infer<typeof venueOpenMatchShareSchema>;
export const venueOpenMatchGroupQuerySchema = venueOpenMatchShareSchema.pick({
  targetType: true,
  targetId: true,
});
export type VenueOpenMatchGroupQuery = z.infer<typeof venueOpenMatchGroupQuerySchema>;

export const venueCreditDateSchema = z.object({ date }).strict();
export const venueCreditReserveSchema = z.object({ startsAt: time, idempotencyKey: id }).strict();
export type VenueCreditReserveInput = z.infer<typeof venueCreditReserveSchema>;
export const venueGymVisitSchema = z
  .object({
    revision: z.number().int().positive(),
    idempotencyKey: id,
  })
  .strict();
export type VenueGymVisitInput = z.infer<typeof venueGymVisitSchema>;
