import {
  PITCH_BOOKING_PRICE_CHANGED_CODE,
  PITCH_BOOKING_QUOTE_REQUIRED_CODE,
  pitchBookingCancelSchema,
  pitchBookingCreateSchema,
  pitchBookingHistoryQuerySchema,
  pitchPlaceBookingQuerySchema,
  type PitchBookingCancelInput,
  type PitchBookingCreateInput,
  type PitchBookingHistoryQuery,
  type PitchPlaceBookingQuery,
  type PitchBookingSummary,
  type PitchRentalQuote,
  type PitchRentalQuoteRequest,
} from "@hooma/contracts/pitch";
import { calculatePitchRentalQuote } from "@hooma/domain/pitch";
import { PitchBookingError } from "./pitch-booking.error.js";
import type { PitchBookingRepository } from "./pitch-booking.repository.js";

export type PitchBookingCreateResult = {
  readonly kind: "CREATED" | "IDEMPOTENT";
  readonly booking: PitchBookingSummary;
};

export class PitchBookingService {
  constructor(
    private readonly repository: PitchBookingRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getQuote(
    placeId: string,
    resourceId: string,
    request: PitchRentalQuoteRequest,
  ): Promise<PitchRentalQuote> {
    const facts = await this.repository.getQuoteFacts(placeId, resourceId);
    if (!facts) {
      throw new PitchBookingError(404, "PITCH_RESOURCE_NOT_FOUND", "Pitch resource not found");
    }
    const firstPass = calculatePitchRentalQuote(facts, request, [], this.now());
    if (firstPass.kind !== "QUOTED") this.throwQuoteError(firstPass.kind);
    const conflicts = await this.repository.listConflicts(
      resourceId,
      new Date(firstPass.quote.startsAt),
      new Date(firstPass.quote.endsAt),
    );
    const outcome = calculatePitchRentalQuote(facts, request, conflicts, this.now());
    if (outcome.kind !== "QUOTED") this.throwQuoteError(outcome.kind);
    return outcome.quote;
  }

  async createBooking(
    userId: string,
    placeId: string,
    resourceId: string,
    input: PitchBookingCreateInput,
  ): Promise<PitchBookingCreateResult> {
    const parsed = pitchBookingCreateSchema.safeParse(input);
    if (!parsed.success) {
      throw new PitchBookingError(
        400,
        "INVALID_PITCH_BOOKING",
        parsed.error.issues[0]?.message ?? "Invalid Pitch booking request",
      );
    }
    const outcome = await this.repository.createBooking(
      userId,
      placeId,
      resourceId,
      parsed.data,
      (facts, conflicts) => calculatePitchRentalQuote(facts, parsed.data, conflicts, this.now()),
    );
    switch (outcome.kind) {
      case "CREATED":
      case "IDEMPOTENT":
        return outcome;
      case "PRICE_CHANGED":
        throw new PitchBookingError(
          409,
          PITCH_BOOKING_PRICE_CHANGED_CODE,
          "The current price or currency changed. Review the updated quote before confirming.",
        );
      case "QUOTE_REQUIRED":
        throw new PitchBookingError(
          409,
          PITCH_BOOKING_QUOTE_REQUIRED_CODE,
          "A current server quote must be reviewed before this reservation can be created.",
        );
      case "PAYMENT_METHOD_REQUIRED":
        throw new PitchBookingError(
          400,
          "PITCH_PAYMENT_METHOD_REQUIRED",
          "Choose Cash or payment by phone for this paid reservation",
        );
      case "PAYMENT_METHOD_NOT_APPLICABLE":
        throw new PitchBookingError(
          400,
          "PITCH_PAYMENT_METHOD_NOT_APPLICABLE",
          "A payment method cannot be selected for a free reservation",
        );
      case "RESOURCE_NOT_FOUND":
        throw new PitchBookingError(404, "PITCH_RESOURCE_NOT_FOUND", "Pitch resource not found");
      case "UNCONFIRMED_LIMIT_REACHED":
        throw new PitchBookingError(
          409,
          "PITCH_UNCONFIRMED_LIMIT_REACHED",
          "You already have the maximum number of reservations waiting for venue confirmation",
        );
      case "IDEMPOTENCY_KEY_REUSED":
        throw new PitchBookingError(
          409,
          "PITCH_IDEMPOTENCY_KEY_REUSED",
          "This idempotency key was already used for a different booking request",
        );
      case "REJECTED":
        this.throwQuoteError(outcome.outcome.kind);
    }
  }

  async getBookingForViewer(userId: string, bookingId: string) {
    const booking = await this.repository.findReadableBooking(userId, bookingId);
    if (!booking) {
      throw new PitchBookingError(404, "PITCH_BOOKING_NOT_FOUND", "Pitch booking not found");
    }
    return booking;
  }

  async listMyBookings(userId: string, input: PitchBookingHistoryQuery) {
    const query = pitchBookingHistoryQuerySchema.parse(input);
    const result = await this.repository.listForCustomer(userId, query);
    if (result.kind === "INVALID_CURSOR") this.throwInvalidCursor();
    if (result.kind === "ACCESS_DENIED") {
      throw new PitchBookingError(404, "PITCH_BOOKING_NOT_FOUND", "Pitch booking page not found");
    }
    return result.page;
  }

  async countAwaitingPlaceBookings(userId: string, placeId: string) {
    const awaitingCount = await this.repository.countAwaitingForPlaceOwner(userId, placeId);
    if (awaitingCount === null) {
      throw new PitchBookingError(404, "PITCH_BOOKING_NOT_FOUND", "Pitch booking page not found");
    }
    return { awaitingCount };
  }

  async listPlaceBookings(userId: string, placeId: string, input: PitchPlaceBookingQuery) {
    const query = pitchPlaceBookingQuerySchema.parse(input);
    const result = await this.repository.listForPlaceOwner(userId, placeId, query);
    if (result.kind === "INVALID_CURSOR") this.throwInvalidCursor();
    if (result.kind === "ACCESS_DENIED") {
      throw new PitchBookingError(404, "PITCH_BOOKING_NOT_FOUND", "Pitch booking page not found");
    }
    return result.page;
  }

  async confirmPaymentReceipt(userId: string, bookingId: string) {
    const result = await this.repository.confirmPaymentReceipt(userId, bookingId, this.now());
    if (result.kind === "NOT_FOUND" || result.kind === "NOT_OWNER") {
      throw new PitchBookingError(404, "PITCH_BOOKING_NOT_FOUND", "Pitch booking not found");
    }
    if (result.kind === "NOT_CONFIRMABLE") {
      throw new PitchBookingError(
        409,
        "PITCH_BOOKING_NOT_CONFIRMABLE",
        "This booking cannot be marked paid",
      );
    }
    return { kind: result.kind } as const;
  }

  async confirmBooking(userId: string, bookingId: string) {
    const result = await this.repository.confirmBooking(userId, bookingId, this.now());
    this.assertLifecycleDone(
      result,
      "PITCH_BOOKING_NOT_CONFIRMABLE",
      "This booking cannot be confirmed",
    );
    return { kind: "CONFIRMED" } as const;
  }

  async cancelBooking(userId: string, bookingId: string, input: PitchBookingCancelInput) {
    const parsed = pitchBookingCancelSchema.parse(input ?? {});
    const result = await this.repository.cancelBooking(
      userId,
      bookingId,
      this.now(),
      parsed.reason,
    );
    this.assertLifecycleDone(
      result,
      "PITCH_BOOKING_NOT_CANCELLABLE",
      "This booking can no longer be cancelled",
    );
    return { kind: "CANCELLED" } as const;
  }

  async markNoShow(userId: string, bookingId: string) {
    const result = await this.repository.markNoShow(userId, bookingId, this.now());
    this.assertLifecycleDone(
      result,
      "PITCH_BOOKING_NO_SHOW_NOT_ALLOWED",
      "A no-show cannot be recorded for this booking",
    );
    return { kind: "NO_SHOW_RECORDED" } as const;
  }

  async withdrawNoShow(userId: string, bookingId: string) {
    const result = await this.repository.withdrawNoShow(userId, bookingId, this.now());
    this.assertLifecycleDone(
      result,
      "PITCH_BOOKING_NO_SHOW_NOT_ALLOWED",
      "This no-show warning cannot be withdrawn",
    );
    return { kind: "NO_SHOW_WITHDRAWN" } as const;
  }

  async getCustomerStanding(userId: string) {
    const warning = await this.repository.findActiveNoShowWarning(userId, this.now());
    return {
      noShowWarning: warning
        ? {
            reason: "PREVIOUS_NO_SHOW" as const,
            issuedAt: warning.issuedAt.toISOString(),
            expiresAt: warning.expiresAt.toISOString(),
          }
        : null,
    };
  }

  /** Narrow reader for Play's Player Card: only whether a warning is active, never its reservation. */
  playersWithActiveNoShowWarning(userIds: string[]) {
    return this.repository.activeNoShowWarningUserIds(userIds, this.now());
  }

  private assertLifecycleDone(
    result: { readonly kind: "DONE" | "NOT_FOUND" | "NOT_ALLOWED" },
    code: string,
    message: string,
  ): void {
    if (result.kind === "NOT_FOUND") {
      throw new PitchBookingError(404, "PITCH_BOOKING_NOT_FOUND", "Pitch booking not found");
    }
    if (result.kind === "NOT_ALLOWED") throw new PitchBookingError(409, code, message);
  }

  private throwInvalidCursor(): never {
    throw new PitchBookingError(
      400,
      "PITCH_BOOKING_CURSOR_INVALID",
      "Pitch booking cursor is invalid",
    );
  }

  private throwQuoteError(
    kind: Exclude<ReturnType<typeof calculatePitchRentalQuote>["kind"], "QUOTED">,
  ): never {
    switch (kind) {
      case "VENUE_SETUP_REQUIRED":
        throw new PitchBookingError(
          409,
          "PITCH_VENUE_SETUP_REQUIRED",
          "Pitch venue country and timezone must be configured before booking",
        );
      case "INVALID_START_TIME":
        throw new PitchBookingError(
          400,
          "INVALID_PITCH_START_TIME",
          "Invalid Pitch rental start time",
        );
      case "INVALID_DURATION":
        throw new PitchBookingError(400, "INVALID_PITCH_DURATION", "Invalid Pitch rental duration");
      case "OUTSIDE_SCHEDULE":
        throw new PitchBookingError(
          409,
          "PITCH_SLOT_OUTSIDE_SCHEDULE",
          "The requested rental is outside the resource schedule",
        );
      case "TIME_PASSED":
        throw new PitchBookingError(
          409,
          "PITCH_SLOT_IN_PAST",
          "The requested rental time has passed",
        );
      case "PRICE_NOT_CONFIGURED":
        throw new PitchBookingError(
          409,
          "PITCH_PRICE_NOT_CONFIGURED",
          "The Pitch resource has no complete operational price for this time",
        );
      case "SLOT_BLOCKED":
        throw new PitchBookingError(409, "PITCH_SLOT_UNAVAILABLE", "The Pitch slot is unavailable");
    }
  }
}
