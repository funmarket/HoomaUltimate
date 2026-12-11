import type {
  PitchBookingCreateInput,
  PitchBookingHistoryQuery,
  PitchPlaceBookingQuery,
  PitchBookingReadItem,
  PitchBookingReadPage,
  PitchBookingSummary,
} from "@hooma/contracts/pitch";
import type {
  PitchRentalConflict,
  PitchRentalQuoteFacts,
  PitchRentalQuoteOutcome,
} from "@hooma/domain/pitch";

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
  | { readonly kind: "UNCONFIRMED_LIMIT_REACHED" }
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
  | { readonly kind: "NOT_CONFIRMABLE" };

export type PitchLifecycleOutcome =
  { readonly kind: "DONE" } | { readonly kind: "NOT_FOUND" } | { readonly kind: "NOT_ALLOWED" };

export type PitchNoShowOutcome =
  | { readonly kind: "DONE"; readonly recipientUserId: string; readonly expiresAt: Date }
  | { readonly kind: "NOT_FOUND" }
  | { readonly kind: "NOT_ALLOWED" };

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
    query: PitchPlaceBookingQuery,
  ): Promise<PitchBookingReadPageOutcome>;
  /** The number of reservations awaiting the owner's confirmation, or null without owner access. */
  countAwaitingForPlaceOwner(userId: string, placeId: string): Promise<number | null>;
  confirmPaymentReceipt(
    ownerUserId: string,
    bookingId: string,
    now: Date,
  ): Promise<PitchPaymentConfirmationOutcome>;
  confirmBooking(ownerUserId: string, bookingId: string, now: Date): Promise<PitchLifecycleOutcome>;
  cancelBooking(
    userId: string,
    bookingId: string,
    now: Date,
    reason: string | undefined,
  ): Promise<PitchLifecycleOutcome>;
  markNoShow(ownerUserId: string, bookingId: string, now: Date): Promise<PitchNoShowOutcome>;
  withdrawNoShow(ownerUserId: string, bookingId: string, now: Date): Promise<PitchLifecycleOutcome>;
  findActiveNoShowWarning(
    userId: string,
    now: Date,
  ): Promise<{ readonly issuedAt: Date; readonly expiresAt: Date } | null>;
  /** Users, among `userIds`, who currently hold an active (unexpired, not withdrawn) warning. */
  activeNoShowWarningUserIds(userIds: string[], now: Date): Promise<ReadonlySet<string>>;
}
