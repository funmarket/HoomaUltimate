import type { PitchSharedBooking } from "@hooma/contracts/pitch";

export type PitchShareCreateOutcome =
  | { readonly kind: "CREATED" }
  | { readonly kind: "NOT_FOUND" }
  | { readonly kind: "NOT_SHAREABLE" };

export interface PitchBookingShareRepository {
  /** Revokes any live share for the booking and stores the new token hash atomically. */
  createShare(input: {
    readonly bookingId: string;
    readonly userId: string;
    readonly tokenHash: string;
  }): Promise<PitchShareCreateOutcome>;
  /** Idempotent; only the booker may revoke. */
  revokeShares(bookingId: string, userId: string): Promise<{ readonly kind: "DONE" | "NOT_FOUND" }>;
  hasActiveShare(bookingId: string, userId: string): Promise<boolean | null>;
  findSharedBooking(tokenHash: string, now: Date): Promise<PitchSharedBooking | null>;
}
