import { createHash, randomBytes } from "node:crypto";
import type { PitchBookingShareCreated, PitchSharedBooking } from "@hooma/contracts/pitch";
import { PitchBookingError } from "./pitch-booking.error.js";
import type { PitchBookingShareRepository } from "./pitch-booking-share.repository.js";

export function hashPitchShareToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export class PitchBookingShareService {
  constructor(
    private readonly repository: PitchBookingShareRepository,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async createShare(userId: string, bookingId: string): Promise<PitchBookingShareCreated> {
    const token = randomBytes(32).toString("base64url");
    const outcome = await this.repository.createShare({
      bookingId,
      userId,
      tokenHash: hashPitchShareToken(token),
    });
    if (outcome.kind === "NOT_FOUND")
      throw new PitchBookingError(404, "PITCH_BOOKING_NOT_FOUND", "Booking not found");
    if (outcome.kind === "NOT_SHAREABLE")
      throw new PitchBookingError(
        409,
        "PITCH_BOOKING_NOT_SHAREABLE",
        "Only a live reservation can be shared",
      );
    return { token, path: `/pitch/shared/${token}` };
  }

  async revokeShare(userId: string, bookingId: string): Promise<void> {
    const outcome = await this.repository.revokeShares(bookingId, userId);
    if (outcome.kind === "NOT_FOUND")
      throw new PitchBookingError(404, "PITCH_BOOKING_NOT_FOUND", "Booking not found");
  }

  async getShareStatus(userId: string, bookingId: string): Promise<{ active: boolean }> {
    const active = await this.repository.hasActiveShare(bookingId, userId);
    if (active === null)
      throw new PitchBookingError(404, "PITCH_BOOKING_NOT_FOUND", "Booking not found");
    return { active };
  }

  async getSharedBooking(token: string): Promise<PitchSharedBooking> {
    const shared = await this.repository.findSharedBooking(
      hashPitchShareToken(token),
      this.clock(),
    );
    if (!shared)
      throw new PitchBookingError(404, "PITCH_SHARE_NOT_FOUND", "Shared booking not found");
    return shared;
  }
}
