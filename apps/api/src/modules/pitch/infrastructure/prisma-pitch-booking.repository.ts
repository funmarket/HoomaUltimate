import type {
  PitchBookingCreateInput,
  PitchBookingHistoryQuery,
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
} from "../application/pitch-booking.repository.js";
import type { PitchRentalConflict, PitchRentalQuoteFacts } from "@hooma/domain/pitch";
import { PrismaPitchBookingCreateRepository } from "./prisma-pitch-booking-create.repository.js";
import { PrismaPitchBookingQuoteRepository } from "./prisma-pitch-booking-quote.repository.js";
import { PrismaPitchBookingReadRepository } from "./prisma-pitch-booking-read.repository.js";
import { PrismaPitchBookingReceiptRepository } from "./prisma-pitch-booking-receipt.repository.js";

export class PrismaPitchBookingRepository implements PitchBookingRepository {
  private readonly quote: PrismaPitchBookingQuoteRepository;
  private readonly create: PrismaPitchBookingCreateRepository;
  private readonly reads: PrismaPitchBookingReadRepository;
  private readonly receipt: PrismaPitchBookingReceiptRepository;

  constructor(db: PrismaClient, auditWriter: AuditWriter) {
    this.quote = new PrismaPitchBookingQuoteRepository(db);
    this.create = new PrismaPitchBookingCreateRepository(db, auditWriter);
    this.reads = new PrismaPitchBookingReadRepository(db);
    this.receipt = new PrismaPitchBookingReceiptRepository(db, auditWriter);
  }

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
    query: PitchBookingHistoryQuery,
  ): Promise<PitchBookingReadPageOutcome> {
    return this.reads.listForPlaceOwner(userId, placeId, query);
  }

  async confirmPaymentReceipt(
    ownerUserId: string,
    bookingId: string,
    now: Date,
  ): Promise<PitchPaymentConfirmationOutcome> {
    return this.receipt.confirmPaymentReceipt(ownerUserId, bookingId, now);
  }
}
