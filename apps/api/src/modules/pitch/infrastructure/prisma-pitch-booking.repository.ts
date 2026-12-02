import type {
  PitchBookingCreateInput,
  PitchBookingHistoryQuery,
  PitchBookingReadItem,
  PitchBookingReadPage,
  PitchRentalCurrency,
  PitchBookingSummary,
  PitchRateRule,
  PitchResourceScheduleEntry,
} from "@hooma/contracts/pitch";
import { pitchRentalCurrencySchema } from "@hooma/contracts/pitch";
import { PITCH_BOOKING_PAYMENT_CONFIRMED_TOPIC } from "@hooma/contracts/pitch";
import { Prisma, type PrismaClient } from "@hooma/database";
import { isPitchCashBookingExpired } from "@hooma/domain";
import { canFindPlayersFromPitchBooking } from "../application/pitch-play-handoff.policy.js";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import type {
  PitchBookingCreateOutcome,
  PitchBookingEvaluation,
  PitchBookingRepository,
  PitchBookingReadPageOutcome,
  PitchPaymentConfirmationOutcome,
} from "../application/pitch-booking.repository.js";
import type {
  PitchRentalConflict,
  PitchRentalQuoteFacts,
} from "../application/pitch-rental-quote.policy.js";

const bookingSelect = Prisma.validator<Prisma.PitchBookingSelect>()({
  id: true,
  resourceId: true,
  startsAt: true,
  endsAt: true,
  durationMinutes: true,
  quotedPriceMinor: true,
  quotedCurrency: true,
  paymentMethod: true,
  paymentStatus: true,
  status: true,
  createdAt: true,
  resource: { select: { pitchCapability: { select: { placeId: true } } } },
});

const bookingReadSelect = Prisma.validator<Prisma.PitchBookingSelect>()({
  id: true,
  bookedByUserId: true,
  startsAt: true,
  endsAt: true,
  durationMinutes: true,
  quotedPriceMinor: true,
  quotedCurrency: true,
  paymentMethod: true,
  paymentStatus: true,
  status: true,
  createdAt: true,
  bookedByUser: {
    select: {
      presentation: { select: { username: true, displayName: true, photoUrl: true } },
    },
  },
  resource: {
    select: {
      id: true,
      name: true,
      format: true,
      surfaceType: true,
      environment: true,
      floodlit: true,
      pitchCapability: {
        select: {
          place: {
            select: {
              id: true,
              slug: true,
              name: true,
              address: true,
              city: true,
              houma: true,
              countryCode: true,
              timezone: true,
              latitude: true,
              longitude: true,
              phone: true,
              websiteUrl: true,
              email: true,
              ownerships: { where: { revokedAt: null }, select: { userId: true } },
            },
          },
        },
      },
    },
  },
});

type PitchBookingReadRow = Prisma.PitchBookingGetPayload<{ select: typeof bookingReadSelect }>;

function toReadItem(
  row: PitchBookingReadRow,
  viewerRole: "CUSTOMER" | "OWNER",
): PitchBookingReadItem {
  const place = row.resource.pitchCapability.place;
  const presentation = row.bookedByUser.presentation;
  const now = new Date();
  const allowedActions: PitchBookingReadItem["allowedActions"] = [];
  if (
    viewerRole === "OWNER" &&
    row.status === "ACTIVE" &&
    row.quotedPriceMinor > 0 &&
    row.paymentStatus === "UNPAID" &&
    row.paymentMethod !== null &&
    !isPitchCashBookingExpired(row.paymentMethod, row.paymentStatus, row.status, row.startsAt, now)
  ) {
    allowedActions.push("MARK_PAID");
  }
  if (canFindPlayersFromPitchBooking(row, viewerRole, now)) allowedActions.push("FIND_PLAYERS");
  const common = {
    id: row.id,
    status: row.status,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    durationMinutes: row.durationMinutes,
    quotedPriceMinor: row.quotedPriceMinor,
    quotedCurrency: pitchRentalCurrencySchema.parse(row.quotedCurrency) as PitchRentalCurrency,
    paymentMethod: row.paymentMethod,
    paymentStatus: row.paymentStatus,
    createdAt: row.createdAt.toISOString(),
    resource: {
      id: row.resource.id,
      name: row.resource.name,
      format: row.resource.format,
      surfaceType: row.resource.surfaceType,
      environment: row.resource.environment,
      floodlit: row.resource.floodlit,
    },
    place: {
      id: place.id,
      slug: place.slug,
      name: place.name,
      address: place.address,
      city: place.city,
      houma: place.houma,
      countryCode: place.countryCode,
      timeZone: place.timezone,
      latitude: place.latitude === null ? null : Number(place.latitude),
      longitude: place.longitude === null ? null : Number(place.longitude),
      phone: place.phone,
      websiteUrl: place.websiteUrl,
      email: place.email,
    },
    allowedActions,
  };
  return viewerRole === "OWNER"
    ? { ...common, viewerRole, customer: presentation }
    : { ...common, viewerRole, customer: null };
}

function ownerWhere(placeId: string, userId: string): Prisma.PitchBookingWhereInput {
  return {
    resource: {
      pitchCapability: {
        placeId,
        place: { ownerships: { some: { userId, revokedAt: null } } },
      },
    },
  };
}

function ownerWhereForViewer(userId: string): Prisma.PitchBookingWhereInput {
  return {
    resource: {
      pitchCapability: {
        place: { ownerships: { some: { userId, revokedAt: null } } },
      },
    },
  };
}

function pageResult(
  rows: readonly PitchBookingReadRow[],
  limit: number,
  viewerRole: "CUSTOMER" | "OWNER",
): PitchBookingReadPage {
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit).map((row) => toReadItem(row, viewerRole));
  return { items, nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null };
}

export class PrismaPitchBookingRepository implements PitchBookingRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly auditWriter: AuditWriter,
  ) {}

  async getQuoteFacts(placeId: string, resourceId: string): Promise<PitchRentalQuoteFacts | null> {
    const row = await this.db.pitchResource.findFirst({
      where: {
        id: resourceId,
        archivedAt: null,
        pitchCapability: {
          placeId,
          kind: "PITCH",
          status: "APPROVED",
          place: { moderationStatus: "APPROVED", archivedAt: null },
        },
      },
      select: quoteFactsSelect,
    });
    return row ? toQuoteFacts(row) : null;
  }

  async listConflicts(
    resourceId: string,
    startsAt: Date,
    endsAt: Date,
  ): Promise<readonly PitchRentalConflict[]> {
    const [blocks, bookings] = await Promise.all([
      this.db.pitchScheduleBlock.findMany({
        where: {
          resourceId,
          cancelledAt: null,
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
        select: { startsAt: true, endsAt: true },
      }),
      this.db.pitchBooking.findMany({
        where: { resourceId, status: "ACTIVE", startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
        select: { startsAt: true, endsAt: true },
      }),
    ]);
    return [...blocks, ...bookings];
  }

  async createBooking(
    userId: string,
    placeId: string,
    resourceId: string,
    input: PitchBookingCreateInput,
    evaluate: PitchBookingEvaluation,
  ): Promise<PitchBookingCreateOutcome> {
    try {
      return await this.db.$transaction(
        async (tx): Promise<PitchBookingCreateOutcome> => {
          const locked = await tx.$queryRaw<
            Array<{ id: string; archivedAt: Date | null }>
          >(Prisma.sql`
          SELECT "id", "archivedAt"
          FROM "PitchResource"
          WHERE "id" = ${resourceId}
          FOR UPDATE
        `);
          if (!locked.length || locked[0]!.archivedAt) return { kind: "RESOURCE_NOT_FOUND" };

          const existing = await tx.pitchBooking.findUnique({
            where: {
              bookedByUserId_idempotencyKey: {
                bookedByUserId: userId,
                idempotencyKey: input.idempotencyKey,
              },
            },
            select: bookingSelect,
          });
          if (existing) {
            return sameRequest(existing, placeId, resourceId, input)
              ? { kind: "IDEMPOTENT", booking: toSummary(existing) }
              : { kind: "IDEMPOTENCY_KEY_REUSED" };
          }

          const row = await tx.pitchResource.findFirst({
            where: {
              id: resourceId,
              pitchCapability: {
                placeId,
                kind: "PITCH",
                status: "APPROVED",
                place: { moderationStatus: "APPROVED", archivedAt: null },
              },
            },
            select: quoteFactsSelect,
          });
          if (!row) return { kind: "RESOURCE_NOT_FOUND" };
          const facts = toQuoteFacts(row);
          const tentative = evaluate(facts, []);
          if (tentative.kind !== "QUOTED") return { kind: "REJECTED", outcome: tentative };
          const [blocks, bookings] = await Promise.all([
            tx.pitchScheduleBlock.findMany({
              where: {
                resourceId,
                cancelledAt: null,
                startsAt: { lt: new Date(tentative.quote.endsAt) },
                endsAt: { gt: new Date(tentative.quote.startsAt) },
              },
              select: { startsAt: true, endsAt: true },
            }),
            tx.pitchBooking.findMany({
              where: {
                resourceId,
                status: "ACTIVE",
                startsAt: { lt: new Date(tentative.quote.endsAt) },
                endsAt: { gt: new Date(tentative.quote.startsAt) },
              },
              select: { startsAt: true, endsAt: true },
            }),
          ]);
          const outcome = evaluate(facts, [...blocks, ...bookings]);
          if (outcome.kind !== "QUOTED") return { kind: "REJECTED", outcome };
          if (input.expectedAmountMinor === undefined || input.expectedCurrency === undefined) {
            return { kind: "QUOTE_REQUIRED" };
          }
          if (
            outcome.quote.amountMinor !== input.expectedAmountMinor ||
            outcome.quote.currency !== input.expectedCurrency
          ) {
            return { kind: "PRICE_CHANGED" };
          }
          if (outcome.quote.amountMinor > 0 && !input.paymentMethod) {
            return { kind: "PAYMENT_METHOD_REQUIRED" };
          }
          if (outcome.quote.amountMinor === 0 && input.paymentMethod) {
            return { kind: "PAYMENT_METHOD_NOT_APPLICABLE" };
          }
          const booking = await tx.pitchBooking.create({
            data: {
              resourceId,
              bookedByUserId: userId,
              startsAt: new Date(outcome.quote.startsAt),
              endsAt: new Date(outcome.quote.endsAt),
              durationMinutes: outcome.quote.durationMinutes,
              quotedPriceMinor: outcome.quote.amountMinor,
              quotedCurrency: outcome.quote.currency,
              paymentMethod: input.paymentMethod ?? null,
              paymentStatus: outcome.quote.amountMinor > 0 ? "UNPAID" : "NOT_REQUIRED",
              idempotencyKey: input.idempotencyKey,
              status: "ACTIVE",
            },
            select: bookingSelect,
          });
          await this.auditWriter.writeInTransaction(
            {
              actorUserId: userId,
              action: "PITCH_BOOKING_CREATED",
              entityType: "PitchBooking",
              entityId: booking.id,
              metadata: {
                placeId,
                resourceId,
                startsAt: outcome.quote.startsAt,
                endsAt: outcome.quote.endsAt,
                durationMinutes: outcome.quote.durationMinutes,
                quotedPriceMinor: outcome.quote.amountMinor,
                quotedCurrency: outcome.quote.currency,
                paymentMethod: booking.paymentMethod,
                paymentStatus: booking.paymentStatus,
              },
            },
            tx,
          );
          return { kind: "CREATED", booking: toSummary(booking) };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        const existing = await this.db.pitchBooking.findUnique({
          where: {
            bookedByUserId_idempotencyKey: {
              bookedByUserId: userId,
              idempotencyKey: input.idempotencyKey,
            },
          },
          select: bookingSelect,
        });
        if (existing) {
          return sameRequest(existing, placeId, resourceId, input)
            ? { kind: "IDEMPOTENT", booking: toSummary(existing) }
            : { kind: "IDEMPOTENCY_KEY_REUSED" };
        }
      }
      throw error;
    }
  }

  async findReadableBooking(
    userId: string,
    bookingId: string,
  ): Promise<PitchBookingReadItem | null> {
    const row = await this.db.pitchBooking.findFirst({
      where: {
        id: bookingId,
        OR: [{ bookedByUserId: userId }, ownerWhereForViewer(userId)],
      },
      select: bookingReadSelect,
    });
    if (!row) return null;
    const isOwner = row.resource.pitchCapability.place.ownerships.some(
      (ownership) => ownership.userId === userId,
    );
    return toReadItem(row, isOwner ? "OWNER" : "CUSTOMER");
  }

  async listForCustomer(
    userId: string,
    query: PitchBookingHistoryQuery,
  ): Promise<PitchBookingReadPageOutcome> {
    const where: Prisma.PitchBookingWhereInput = { bookedByUserId: userId };
    if (query.cursor) {
      const cursor = await this.db.pitchBooking.findFirst({
        where: { id: query.cursor, bookedByUserId: userId },
        select: { id: true, startsAt: true },
      });
      if (!cursor) return { kind: "INVALID_CURSOR" };
      where.AND = [
        { bookedByUserId: userId },
        {
          OR: [
            { startsAt: { lt: cursor.startsAt } },
            { startsAt: cursor.startsAt, id: { lt: cursor.id } },
          ],
        },
      ];
    }
    const rows = await this.db.pitchBooking.findMany({
      where,
      select: bookingReadSelect,
      orderBy: [{ startsAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
    });
    return { kind: "PAGE", page: pageResult(rows, query.limit, "CUSTOMER") };
  }

  async listForPlaceOwner(
    userId: string,
    placeId: string,
    query: PitchBookingHistoryQuery,
  ): Promise<PitchBookingReadPageOutcome> {
    const ownership = await this.db.placeOwnership.findFirst({
      where: { placeId, userId, revokedAt: null },
      select: { id: true },
    });
    if (!ownership) return { kind: "ACCESS_DENIED" };
    const ownerScope = ownerWhere(placeId, userId);
    const where: Prisma.PitchBookingWhereInput = ownerScope;
    if (query.cursor) {
      const cursor = await this.db.pitchBooking.findFirst({
        where: { AND: [{ id: query.cursor }, ownerScope] },
        select: { id: true, startsAt: true },
      });
      if (!cursor) return { kind: "INVALID_CURSOR" };
      where.AND = [
        ownerScope,
        {
          OR: [
            { startsAt: { lt: cursor.startsAt } },
            { startsAt: cursor.startsAt, id: { lt: cursor.id } },
          ],
        },
      ];
    }
    const rows = await this.db.pitchBooking.findMany({
      where,
      select: bookingReadSelect,
      orderBy: [{ startsAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
    });
    return { kind: "PAGE", page: pageResult(rows, query.limit, "OWNER") };
  }

  async confirmPaymentReceipt(
    ownerUserId: string,
    bookingId: string,
    now: Date,
  ): Promise<PitchPaymentConfirmationOutcome> {
    return this.db.$transaction(async (tx) => {
      const initial = await tx.pitchBooking.findUnique({
        where: { id: bookingId },
        select: { resourceId: true },
      });
      if (!initial) return { kind: "NOT_FOUND" };
      const locked = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT "id" FROM "PitchResource" WHERE "id" = ${initial.resourceId} FOR UPDATE
      `);
      if (!locked.length) return { kind: "NOT_FOUND" };

      const booking = await tx.pitchBooking.findUnique({
        where: { id: bookingId },
        select: {
          id: true,
          resourceId: true,
          bookedByUserId: true,
          startsAt: true,
          endsAt: true,
          quotedPriceMinor: true,
          quotedCurrency: true,
          paymentMethod: true,
          paymentStatus: true,
          status: true,
          resource: {
            select: {
              pitchCapability: {
                select: {
                  placeId: true,
                  place: {
                    select: {
                      ownerships: {
                        where: { userId: ownerUserId, revokedAt: null },
                        select: { id: true },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });
      if (!booking) return { kind: "NOT_FOUND" };
      if (booking.resource.pitchCapability.place.ownerships.length === 0) {
        return { kind: "NOT_OWNER" };
      }
      if (booking.paymentStatus === "PAID") return { kind: "ALREADY_PAID" };
      if (
        booking.status !== "ACTIVE" ||
        booking.quotedPriceMinor <= 0 ||
        booking.paymentStatus !== "UNPAID" ||
        booking.paymentMethod === null
      ) {
        return { kind: "NOT_CONFIRMABLE" };
      }
      if (
        isPitchCashBookingExpired(
          booking.paymentMethod,
          booking.paymentStatus,
          booking.status,
          booking.startsAt,
          now,
        )
      ) {
        return { kind: "CASH_DEADLINE_PASSED" };
      }

      const update = await tx.pitchBooking.updateMany({
        where: { id: booking.id, status: "ACTIVE", paymentStatus: "UNPAID" },
        data: { paymentStatus: "PAID" },
      });
      if (update.count !== 1) return { kind: "NOT_CONFIRMABLE" };

      await this.auditWriter.writeInTransaction(
        {
          actorUserId: ownerUserId,
          action: "PITCH_BOOKING_PAYMENT_CONFIRMED",
          entityType: "PitchBooking",
          entityId: booking.id,
          metadata: {
            placeId: booking.resource.pitchCapability.placeId,
            resourceId: booking.resourceId,
            paymentMethod: booking.paymentMethod,
            previousPaymentStatus: "UNPAID",
            paymentStatus: "PAID",
          },
        },
        tx,
      );
      if (booking.bookedByUserId !== ownerUserId) {
        await tx.outboxEvent.create({
          data: {
            topic: PITCH_BOOKING_PAYMENT_CONFIRMED_TOPIC,
            aggregateType: "PitchBooking",
            aggregateId: booking.id,
            payload: {
              recipientUserId: booking.bookedByUserId,
              actorUserId: ownerUserId,
              bookingId: booking.id,
              confirmedAt: now.toISOString(),
            },
          },
        });
      }
      return { kind: "CONFIRMED" };
    });
  }
}

const quoteFactsSelect = Prisma.validator<Prisma.PitchResourceSelect>()({
  id: true,
  slotDurationMinutes: true,
  baseRateMinor: true,
  currency: true,
  schedules: {
    select: { weekday: true, startMinute: true, endMinute: true },
    orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
  },
  rateRules: {
    select: { weekday: true, startMinute: true, endMinute: true, priceMinor: true },
    orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
  },
  pitchCapability: {
    select: { place: { select: { id: true, countryCode: true, timezone: true } } },
  },
});

function toQuoteFacts(
  row: Prisma.PitchResourceGetPayload<{ select: typeof quoteFactsSelect }>,
): PitchRentalQuoteFacts {
  const currency =
    row.currency === "TND" || row.currency === "EUR" || row.currency === "USD"
      ? row.currency
      : null;
  return {
    place: {
      id: row.pitchCapability.place.id,
      countryCode: row.pitchCapability.place.countryCode,
      timeZone: row.pitchCapability.place.timezone,
    },
    resource: {
      id: row.id,
      slotDurationMinutes: row.slotDurationMinutes,
      baseRateMinor: row.baseRateMinor,
      currency,
    },
    schedules: row.schedules as readonly PitchResourceScheduleEntry[],
    rateRules: row.rateRules as readonly PitchRateRule[],
  };
}

type SelectedBooking = Prisma.PitchBookingGetPayload<{ select: typeof bookingSelect }>;
function toSummary(row: SelectedBooking): PitchBookingSummary {
  return {
    id: row.id,
    resourceId: row.resourceId,
    placeId: row.resource.pitchCapability.placeId,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    durationMinutes: row.durationMinutes,
    quotedPriceMinor: row.quotedPriceMinor,
    quotedCurrency: row.quotedCurrency as PitchBookingSummary["quotedCurrency"],
    paymentMethod: row.paymentMethod,
    paymentStatus: row.paymentStatus,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  };
}

function sameRequest(
  row: SelectedBooking,
  placeId: string,
  resourceId: string,
  input: PitchBookingCreateInput,
): boolean {
  return (
    row.resourceId === resourceId &&
    row.resource.pitchCapability.placeId === placeId &&
    row.startsAt.toISOString() === new Date(input.startsAt).toISOString() &&
    row.durationMinutes === input.durationMinutes &&
    row.paymentMethod === (input.paymentMethod ?? null)
  );
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}
