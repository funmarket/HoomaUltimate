import type {
  PitchBookingShareTargets,
  PitchGroupBookingCards,
  PitchShareTarget,
  PitchShareTargetType,
} from "@hooma/contracts/pitch";
import { canCreatePitchBookingShare } from "@hooma/domain/pitch";
import { PitchBookingError } from "./pitch-booking.error.js";
import type {
  PitchShareTargetMembership,
  PitchShareTargetRepository,
} from "./pitch-share-target.repository.js";

const CARD_LIMIT = 50;

export class PitchShareTargetService {
  constructor(
    private readonly repository: PitchShareTargetRepository,
    private readonly membership: PitchShareTargetMembership,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async shareWithGroup(userId: string, bookingId: string, target: PitchShareTarget) {
    const booking = await this.requireOwnBooking(userId, bookingId);
    if (!canCreatePitchBookingShare(booking, userId)) {
      throw new PitchBookingError(
        409,
        "PITCH_BOOKING_NOT_SHAREABLE",
        "Only a live reservation can be shared",
      );
    }
    await this.requireMember(userId, target);
    await this.repository.addTarget({ bookingId, userId, target });
    return this.listBookingTargets(userId, bookingId);
  }

  async stopSharingWithGroup(userId: string, bookingId: string, target: PitchShareTarget) {
    await this.requireOwnBooking(userId, bookingId);
    await this.repository.removeTarget(bookingId, target);
    return this.listBookingTargets(userId, bookingId);
  }

  async listBookingTargets(userId: string, bookingId: string): Promise<PitchBookingShareTargets> {
    await this.requireOwnBooking(userId, bookingId);
    return { targets: await this.repository.listTargets(bookingId) };
  }

  async listGroupCards(
    userId: string,
    targetType: PitchShareTargetType,
    targetId: string,
  ): Promise<PitchGroupBookingCards> {
    await this.requireMember(userId, { targetType, targetId });
    return {
      items: await this.repository.listCards(targetType, targetId, this.clock(), CARD_LIMIT),
    };
  }

  private async requireOwnBooking(userId: string, bookingId: string) {
    const booking = await this.repository.findBooking(bookingId);
    if (!booking || booking.bookedByUserId !== userId) {
      throw new PitchBookingError(404, "PITCH_BOOKING_NOT_FOUND", "Booking not found");
    }
    return booking;
  }

  private async requireMember(userId: string, target: PitchShareTarget): Promise<void> {
    if (!(await this.membership.isMember(userId, target.targetType, target.targetId))) {
      throw new PitchBookingError(
        403,
        "PITCH_SHARE_TARGET_MEMBER_REQUIRED",
        "You must be a member of that group",
      );
    }
  }
}
