import type {
  PitchBoardBookingCards,
  PitchBoardTargetType,
  PitchBookingShareTargets,
  PitchGroupBookingCards,
  PitchProposalPromoted,
  PitchProposalRsvpStatus,
  PitchShareTarget,
  PitchShareTargetType,
} from "@hooma/contracts/pitch";
import { canCreatePitchBookingShare } from "@hooma/domain/pitch";
import { PitchBookingError } from "./pitch-booking.error.js";
import type {
  PitchAthletesCalendar,
  PitchShareTargetMembership,
  PitchShareTargetRepository,
} from "./pitch-share-target.repository.js";

const CARD_LIMIT = 50;
const PIN_LIMIT = 3;

export class PitchShareTargetService {
  constructor(
    private readonly repository: PitchShareTargetRepository,
    private readonly membership: PitchShareTargetMembership,
    private readonly calendar: PitchAthletesCalendar,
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
      items: await this.repository.listCards(
        targetType,
        targetId,
        this.clock(),
        CARD_LIMIT,
        userId,
        targetType === "ATHLETES" && (await this.membership.canPromote(userId, targetId)),
      ),
      canPin: await this.membership.canPin(userId, targetType, targetId),
    };
  }

  async listBoardCards(
    userId: string,
    targetType: PitchBoardTargetType,
    targetId: string,
  ): Promise<PitchBoardBookingCards> {
    const rows = await this.listBoardCardEntries(userId, targetType, targetId);
    return { items: rows.map(({ card }) => card) };
  }

  /** Server-only booking identity lets Home deduplicate multiple community shares. */
  async listBoardCardEntries(userId: string, targetType: PitchBoardTargetType, targetId: string) {
    await this.requireMember(userId, { targetType, targetId });
    return this.repository.listBoardCards(
      targetType,
      targetId,
      this.clock(),
      CARD_LIMIT,
      userId,
      targetType === "ATHLETES" && (await this.membership.canPromote(userId, targetId)),
    );
  }

  async answerProposal(
    userId: string,
    athletesId: string,
    cardId: string,
    status: PitchProposalRsvpStatus,
  ): Promise<void> {
    await this.requireMember(userId, { targetType: "ATHLETES", targetId: athletesId });
    const outcome = await this.repository.setProposalRsvp({
      cardId,
      athletesId,
      userId,
      status,
      now: this.clock(),
    });
    if (outcome === "NOT_FOUND") {
      throw new PitchBookingError(404, "PITCH_CARD_NOT_FOUND", "Booked game not found");
    }
    if (outcome === "PROMOTED") {
      throw new PitchBookingError(
        409,
        "PITCH_PROPOSAL_PROMOTED",
        "This game is on the Calendar now; answer there",
      );
    }
  }

  async promoteProposal(
    userId: string,
    athletesId: string,
    cardId: string,
  ): Promise<PitchProposalPromoted> {
    if (!(await this.membership.canPromote(userId, athletesId))) {
      throw new PitchBookingError(
        403,
        "PITCH_PROMOTE_NOT_ALLOWED",
        "Only the Athletes Founder can add a game to the Calendar",
      );
    }
    const result = await this.repository.promoteProposal({
      cardId,
      athletesId,
      now: this.clock(),
      createEntry: async (facts) =>
        (await this.calendar.createEntry(userId, athletesId, facts)).entryId,
    });
    if (!result) throw new PitchBookingError(404, "PITCH_CARD_NOT_FOUND", "Booked game not found");
    return { entryId: result.entryId };
  }

  async pinCard(
    userId: string,
    targetType: PitchShareTargetType,
    targetId: string,
    cardId: string,
  ): Promise<void> {
    await this.requirePinner(userId, targetType, targetId);
    const outcome = await this.repository.pinCard({
      cardId,
      targetType,
      targetId,
      now: this.clock(),
      limit: PIN_LIMIT,
    });
    if (outcome === "NOT_FOUND") {
      throw new PitchBookingError(404, "PITCH_CARD_NOT_FOUND", "Booked game not found");
    }
    if (outcome === "LIMIT") {
      throw new PitchBookingError(
        409,
        "PITCH_PIN_LIMIT",
        `A team can pin at most ${PIN_LIMIT} games; unpin one first`,
      );
    }
  }

  async unpinCard(
    userId: string,
    targetType: PitchShareTargetType,
    targetId: string,
    cardId: string,
  ): Promise<void> {
    await this.requirePinner(userId, targetType, targetId);
    await this.repository.unpinCard(cardId, targetType, targetId);
  }

  private async requirePinner(
    userId: string,
    targetType: PitchShareTargetType,
    targetId: string,
  ): Promise<void> {
    if (!(await this.membership.canPin(userId, targetType, targetId))) {
      throw new PitchBookingError(
        403,
        "PITCH_PIN_NOT_ALLOWED",
        "Only a team coach can pin games on the Team page",
      );
    }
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
