import type {
  PitchBookingCreateInput,
  PitchBookingReadItem,
  PitchBookingReadPage,
  PitchBookingSummary,
  PitchRentalCurrency,
} from "@hooma/contracts/pitch";
import { pitchRentalCurrencySchema } from "@hooma/contracts/pitch";
import { Prisma } from "@hooma/database";
import {
  canCancelPitchBooking,
  canConfirmPitchBooking,
  canMarkPitchBookingNoShow,
} from "@hooma/domain/pitch";
import { canFindPlayersFromPitchBooking } from "../application/pitch-play-handoff.policy.js";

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
  confirmedAt: true,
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
  callbackPhone: true,
  confirmedAt: true,
  cancelReason: true,
  cancelledByUserId: true,
  noShowAt: true,
  noShowWarning: { select: { withdrawnAt: true } },
  bookedByUser: {
    select: {
      presentation: { select: { username: true, displayName: true, photoUrl: true } },
      pitchNoShowWarnings: {
        where: { withdrawnAt: null },
        orderBy: { expiresAt: "desc" },
        take: 1,
        select: { expiresAt: true },
      },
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
              imageUrl: true,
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
  playEventId: string | null = null,
): PitchBookingReadItem {
  const place = row.resource.pitchCapability.place;
  const presentation = row.bookedByUser.presentation;
  const now = new Date();
  const latestWarning = row.bookedByUser.pitchNoShowWarnings[0];
  const activeWarning =
    latestWarning && latestWarning.expiresAt.getTime() > now.getTime() ? latestWarning : null;
  const allowedActions: PitchBookingReadItem["allowedActions"] = [];
  if (viewerRole === "OWNER" && canConfirmPitchBooking(row, now))
    allowedActions.push("CONFIRM_BOOKING");
  if (
    viewerRole === "OWNER" &&
    row.status === "ACTIVE" &&
    row.quotedPriceMinor > 0 &&
    row.paymentStatus === "UNPAID" &&
    row.paymentMethod !== null
  ) {
    allowedActions.push("MARK_PAID");
  }
  if (canCancelPitchBooking(row, viewerRole, now)) allowedActions.push("CANCEL_BOOKING");
  if (viewerRole === "OWNER" && canMarkPitchBookingNoShow(row, now))
    allowedActions.push("MARK_NO_SHOW");
  if (viewerRole === "OWNER" && row.noShowAt !== null && row.noShowWarning?.withdrawnAt === null)
    allowedActions.push("WITHDRAW_NO_SHOW");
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
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    cancelReason: row.cancelReason,
    cancelledByRole:
      row.cancelledByUserId === null
        ? null
        : row.cancelledByUserId === row.bookedByUserId
          ? ("CUSTOMER" as const)
          : ("OWNER" as const),
    noShowAt: row.noShowAt?.toISOString() ?? null,
    playEventId,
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
      imageUrl: place.imageUrl,
    },
    allowedActions,
  };
  return viewerRole === "OWNER"
    ? {
        ...common,
        viewerRole,
        callbackPhone: row.callbackPhone,
        customer: presentation,
        customerNoShowWarning: activeWarning
          ? { expiresAt: activeWarning.expiresAt.toISOString() }
          : null,
      }
    : { ...common, viewerRole, callbackPhone: row.callbackPhone, customer: null };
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
  playLinks: ReadonlyMap<string, { eventId: string }> = new Map(),
): PitchBookingReadPage {
  const hasMore = rows.length > limit;
  const items = rows
    .slice(0, limit)
    .map((row) => toReadItem(row, viewerRole, playLinks.get(row.id)?.eventId ?? null));
  return { items, nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null };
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
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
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
