import type {
  PitchBookingCreateInput,
  PitchBookingReadItem,
  PitchBookingReadPage,
  PitchBookingSummary,
  PitchRentalCurrency,
  PitchRateRule,
  PitchResourceScheduleEntry,
} from "@hooma/contracts/pitch";
import { pitchRentalCurrencySchema } from "@hooma/contracts/pitch";
import { isCashCurrency } from "@hooma/contracts/money";
import { Prisma } from "@hooma/database";
import { isPitchCashBookingExpired } from "@hooma/domain/pitch";
import { canFindPlayersFromPitchBooking } from "../application/pitch-play-handoff.policy.js";
import type { PitchRentalQuoteFacts } from "@hooma/domain/pitch";

export const bookingSelect = Prisma.validator<Prisma.PitchBookingSelect>()({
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

export const bookingReadSelect = Prisma.validator<Prisma.PitchBookingSelect>()({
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

export type PitchBookingReadRow = Prisma.PitchBookingGetPayload<{
  select: typeof bookingReadSelect;
}>;

export function toReadItem(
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

export function ownerWhere(placeId: string, userId: string): Prisma.PitchBookingWhereInput {
  return {
    resource: {
      pitchCapability: {
        placeId,
        place: { ownerships: { some: { userId, revokedAt: null } } },
      },
    },
  };
}

export function ownerWhereForViewer(userId: string): Prisma.PitchBookingWhereInput {
  return {
    resource: {
      pitchCapability: {
        place: { ownerships: { some: { userId, revokedAt: null } } },
      },
    },
  };
}

export function pageResult(
  rows: readonly PitchBookingReadRow[],
  limit: number,
  viewerRole: "CUSTOMER" | "OWNER",
): PitchBookingReadPage {
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit).map((row) => toReadItem(row, viewerRole));
  return { items, nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null };
}

export const quoteFactsSelect = Prisma.validator<Prisma.PitchResourceSelect>()({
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

export function toQuoteFacts(
  row: Prisma.PitchResourceGetPayload<{ select: typeof quoteFactsSelect }>,
): PitchRentalQuoteFacts {
  const currency = isCashCurrency(row.currency) ? row.currency : null;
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

export type SelectedBooking = Prisma.PitchBookingGetPayload<{ select: typeof bookingSelect }>;

export function toSummary(row: SelectedBooking): PitchBookingSummary {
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

export function sameRequest(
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
