import type {
  PitchBookingCreateInput,
  PitchBookingHistoryQuery,
  PitchBookingReadItem,
  PitchBookingReadPage,
  PitchBookingSummary,
} from "@hooma/contracts/pitch";
import type {
  PitchRentalConflict,
  PitchRentalQuoteFacts,
  PitchRentalQuoteOutcome,
} from "./pitch-rental-quote.policy.js";

export type PitchBookingEvaluation = (
  facts: PitchRentalQuoteFacts,
  conflicts: readonly PitchRentalConflict[],
) => PitchRentalQuoteOutcome;

export type PitchBookingCreateOutcome =
  | { readonly kind: "CREATED"; readonly booking: PitchBookingSummary }
  | { readonly kind: "IDEMPOTENT"; readonly booking: PitchBookingSummary }
  | { readonly kind: "PRICE_CHANGED" }
  | { readonly kind: "QUOTE_REQUIRED" }
  | { readonly kind: "PAYMENT_METHOD_REQUIRED" }
  | { readonly kind: "PAYMENT_METHOD_NOT_APPLICABLE" }
  | {
      readonly kind: "REJECTED";
      readonly outcome: Exclude<PitchRentalQuoteOutcome, { kind: "QUOTED" }>;
    }
  | { readonly kind: "RESOURCE_NOT_FOUND" }
  | { readonly kind: "IDEMPOTENCY_KEY_REUSED" };

export type PitchBookingReadPageOutcome =
  | { readonly kind: "PAGE"; readonly page: PitchBookingReadPage }
  | { readonly kind: "ACCESS_DENIED" }
  | { readonly kind: "INVALID_CURSOR" };

export type PitchPaymentConfirmationOutcome =
  | { readonly kind: "CONFIRMED" }
  | { readonly kind: "ALREADY_PAID" }
  | { readonly kind: "NOT_FOUND" }
  | { readonly kind: "NOT_OWNER" }
  | { readonly kind: "NOT_CONFIRMABLE" }
  | { readonly kind: "CASH_DEADLINE_PASSED" };

export interface PitchBookingRepository {
  getQuoteFacts(placeId: string, resourceId: string): Promise<PitchRentalQuoteFacts | null>;
  listConflicts(
    resourceId: string,
    startsAt: Date,
    endsAt: Date,
  ): Promise<readonly PitchRentalConflict[]>;
  createBooking(
    userId: string,
    placeId: string,
    resourceId: string,
    input: PitchBookingCreateInput,
    evaluate: PitchBookingEvaluation,
  ): Promise<PitchBookingCreateOutcome>;
  findReadableBooking(userId: string, bookingId: string): Promise<PitchBookingReadItem | null>;
  listForCustomer(
    userId: string,
    query: PitchBookingHistoryQuery,
  ): Promise<PitchBookingReadPageOutcome>;
  listForPlaceOwner(
    userId: string,
    placeId: string,
    query: PitchBookingHistoryQuery,
  ): Promise<PitchBookingReadPageOutcome>;
  confirmPaymentReceipt(
    ownerUserId: string,
    bookingId: string,
    now: Date,
  ): Promise<PitchPaymentConfirmationOutcome>;
}
