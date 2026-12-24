import type {
  PitchBookingCreateInput,
  PitchBookingHistoryQuery,
  PitchPlaceBookingQuery,
  PitchBookingReadItem,
} from "@hooma/contracts/pitch";
import type { PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import type {
  PitchBookingCreateOutcome,
  PitchBookingEvaluation,
  PitchBookingRepository,
  PitchBookingReadPageOutcome,
  PitchPaymentConfirmationOutcome,
  PitchLifecycleOutcome,
  PitchNoShowOutcome,
} from "../application/pitch-booking.repository.js";
import type { PitchRentalConflict, PitchRentalQuoteFacts } from "@hooma/domain/pitch";
import { PrismaPitchBookingCreateRepository } from "./prisma-pitch-booking-create.repository.js";
import { PrismaPitchBookingQuoteRepository } from "./prisma-pitch-booking-quote.repository.js";
import type { PitchPlayLinkReader } from "../application/pitch-play-link.reader.js";
import { PrismaPitchBookingReadRepository } from "./prisma-pitch-booking-read.repository.js";
import { PrismaPitchBookingLifecycleRepository } from "./prisma-pitch-booking-lifecycle.repository.js";
import { PrismaPitchBookingReceiptRepository } from "./prisma-pitch-booking-receipt.repository.js";

export class PrismaPitchBookingRepository implements PitchBookingRepository {
  private readonly quote: PrismaPitchBookingQuoteRepository;
  private readonly create: PrismaPitchBookingCreateRepository;
  private readonly reads: PrismaPitchBookingReadRepository;
  private readonly receipt: PrismaPitchBookingReceiptRepository;
  private readonly lifecycle: PrismaPitchBookingLifecycleRepository;

  constructor(db: PrismaClient, auditWriter: AuditWriter, playLinks: PitchPlayLinkReader) {
    this.quote = new PrismaPitchBookingQuoteRepository(db);
    this.create = new PrismaPitchBookingCreateRepository(db, auditWriter);
    this.reads = new PrismaPitchBookingReadRepository(db, playLinks);
    this.receipt = new PrismaPitchBookingReceiptRepository(db, auditWriter);
    this.lifecycle = new PrismaPitchBookingLifecycleRepository(db, auditWriter);
    this.db = db;
  }

  private readonly db: PrismaClient;

  async getQuoteFacts(placeId: string, resourceId: string): Promise<PitchRentalQuoteFacts | null> {
    return this.quote.getQuoteFacts(placeId, resourceId);
  }

  async listConflicts(
    resourceId: string,
    startsAt: Date,
    endsAt: Date,
  ): Promise<readonly PitchRentalConflict[]> {
    return this.quote.listConflicts(resourceId, startsAt, endsAt);
  }

  async createBooking(
    userId: string,
    placeId: string,
    resourceId: string,
    input: PitchBookingCreateInput,
    evaluate: PitchBookingEvaluation,
  ): Promise<PitchBookingCreateOutcome> {
    return this.create.createBooking(userId, placeId, resourceId, input, evaluate);
  }

  async findReadableBooking(
    userId: string,
    bookingId: string,
  ): Promise<PitchBookingReadItem | null> {
    return this.reads.findReadableBooking(userId, bookingId);
  }

  async listForCustomer(
    userId: string,
    query: PitchBookingHistoryQuery,
  ): Promise<PitchBookingReadPageOutcome> {
    return this.reads.listForCustomer(userId, query);
  }

  async listForPlaceOwner(
    userId: string,
    placeId: string,
    query: PitchPlaceBookingQuery,
  ): Promise<PitchBookingReadPageOutcome> {
    return this.reads.listForPlaceOwner(userId, placeId, query);
  }

  async countAwaitingForPlaceOwner(userId: string, placeId: string): Promise<number | null> {
    return this.reads.countAwaitingForPlaceOwner(userId, placeId);
  }

  async confirmPaymentReceipt(
    ownerUserId: string,
    bookingId: string,
    now: Date,
  ): Promise<PitchPaymentConfirmationOutcome> {
    return this.receipt.confirmPaymentReceipt(ownerUserId, bookingId, now);
  }

  async confirmBooking(
    ownerUserId: string,
    bookingId: string,
    now: Date,
  ): Promise<PitchLifecycleOutcome> {
    return this.lifecycle.confirm(ownerUserId, bookingId, now);
  }

  async cancelBooking(
    userId: string,
    bookingId: string,
    now: Date,
    reason: string | undefined,
  ): Promise<PitchLifecycleOutcome> {
    return this.lifecycle.cancel(userId, bookingId, now, reason);
  }

  async markNoShow(ownerUserId: string, bookingId: string, now: Date): Promise<PitchNoShowOutcome> {
    return this.lifecycle.markNoShow(ownerUserId, bookingId, now);
  }

  async withdrawNoShow(ownerUserId: string, bookingId: string, now: Date) {
    return this.lifecycle.withdrawNoShow(ownerUserId, bookingId, now);
  }

  async findActiveNoShowWarning(userId: string, now: Date) {
    const latest = await this.db.pitchNoShowWarning.findFirst({
      where: { userId, withdrawnAt: null, expiresAt: { gt: now } },
      orderBy: { issuedAt: "desc" },
      select: { issuedAt: true, expiresAt: true },
    });
    return latest;
  }

  async activeNoShowWarningUserIds(userIds: string[], now: Date) {
    if (!userIds.length) return new Set<string>();
    const rows = await this.db.pitchNoShowWarning.findMany({
      where: { userId: { in: userIds }, withdrawnAt: null, expiresAt: { gt: now } },
      distinct: ["userId"],
      select: { userId: true },
    });
    return new Set(rows.map((row) => row.userId));
  }
}
