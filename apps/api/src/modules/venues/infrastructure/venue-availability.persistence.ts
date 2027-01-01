import {
  venueQuoteInputSchema,
  venueGymAccess,
  canOpenVenueMatch,
  validOpenMatchSpots,
  type VenueListing,
  type VenueQuoteInput,
} from "@hooma/contracts/venues";
import { Prisma } from "@hooma/database";
import { pitchVenueDateTimeFromInstant } from "@hooma/domain/pitch";
import { VenueError } from "../domain/venue-error.js";
import type { VenueSlotCandidate } from "../domain/venue-availability.js";
import {
  candidateVenueSlots,
  venueOptionFacts,
  venueSlotAvailable,
} from "../domain/venue-availability.js";
import type { classCreditSource } from "./venue-credit-eligibility.persistence.js";
import { holdingVenueBooking } from "./venue-booking-holds.persistence.js";
import { venueEstimate } from "../domain/venue-pricing.js";

const quoteValidityMs = 5 * 60_000;

export async function listVenueConflicts(
  tx: Prisma.TransactionClient,
  resourceKey: string,
  candidates: VenueSlotCandidate[],
  now: Date,
  excludeBookingId?: string,
) {
  if (!candidates.length) return [];
  const min = new Date(Math.min(...candidates.map(({ startsAt }) => startsAt.getTime())));
  const max = new Date(Math.max(...candidates.map(({ endsAt }) => endsAt.getTime())));
  return tx.venueBooking.findMany({
    where: {
      resourceKey,
      AND: [holdingVenueBooking(now)],
      startsAt: { lt: max },
      endsAt: { gt: min },
      ...(excludeBookingId ? { id: { not: excludeBookingId } } : {}),
    },
    select: { listingId: true, startsAt: true, endsAt: true, quantity: true, details: true },
  });
}

export async function evaluateVenueQuote(
  tx: Prisma.TransactionClient,
  listing: VenueListing,
  selection: VenueQuoteInput,
  bookableFrom: Date,
  now: Date,
  excludeBookingId?: string,
  creditSource?: Awaited<ReturnType<typeof classCreditSource>> | null,
) {
  if (
    selection.creditSourceId &&
    (!creditSource ||
      creditSource.row.id !== selection.creditSourceId ||
      creditSource.row.listingId !== listing.id ||
      selection.optionId !== creditSource.details.optionId ||
      selection.quantity !== creditSource.row.quantity ||
      selection.units !== 1 ||
      selection.extraIds.length ||
      selection.bundle ||
      selection.openSpots ||
      new Date(selection.startsAt) < creditSource.row.endsAt)
  )
    throw new VenueError(409, "VENUE_CREDIT_UNAVAILABLE", "Select a valid purchased class session");
  if (listing.kind === "GYM" && selection.quantity !== 1)
    throw new VenueError(400, "VENUE_INVALID_QUANTITY", "Gym passes are individual");
  const instant = new Date(selection.startsAt);
  const local = listing.timezone && pitchVenueDateTimeFromInstant(instant, listing.timezone);
  const facts = venueOptionFacts(listing, selection.optionId);
  if (
    selection.openSpots !== undefined &&
    (!canOpenVenueMatch(listing, facts.option) ||
      !validOpenMatchSpots(selection.quantity, selection.openSpots) ||
      selection.quantity - selection.openSpots < facts.option.minQuantity)
  )
    throw new VenueError(
      400,
      "VENUE_INVALID_OPEN_MATCH",
      "Reserve a valid group and open spot count",
    );
  const candidates = local
    ? candidateVenueSlots(listing, facts, { ...selection, date: local.date }, bookableFrom)
    : [];
  const slot = candidates.find(({ startsAt }) => startsAt.getTime() === instant.getTime());
  if (!slot)
    throw new VenueError(409, "VENUE_SLOT_UNAVAILABLE", "Choose an available date and start time");
  if (
    creditSource &&
    (await tx.venueBooking.count({
      where: {
        creditSourceId: creditSource.row.id,
        AND: [holdingVenueBooking(now)],
        startsAt: { lt: slot.endsAt },
        endsAt: { gt: slot.startsAt },
      },
    }))
  )
    throw new VenueError(
      409,
      "VENUE_SLOT_UNAVAILABLE",
      "This pack already reserves an overlapping session",
    );
  const conflicts = venueGymAccess(facts.option.unit)
    ? []
    : await listVenueConflicts(tx, facts.resourceKey, [slot], now, excludeBookingId);
  if (!venueSlotAvailable(slot, facts, selection.quantity, conflicts)) {
    throw new VenueError(
      409,
      "VENUE_SLOT_UNAVAILABLE",
      "This time or capacity is no longer available",
    );
  }
  return { slot, facts, selection, estimate: venueEstimate(listing, facts, slot, selection) };
}

export async function saveVenueQuote(
  tx: Prisma.TransactionClient,
  listing: VenueListing,
  selection: VenueQuoteInput,
  now: Date,
  creditSource?: Awaited<ReturnType<typeof classCreditSource>>,
) {
  const { estimate } = await evaluateVenueQuote(
    tx,
    listing,
    selection,
    now,
    now,
    undefined,
    creditSource,
  );
  // Prune a bounded batch of expired, anonymous quotes without waiting on another request.
  await tx.$executeRaw(Prisma.sql`
    DELETE FROM "VenueQuote" WHERE "id" IN
      (SELECT "id" FROM "VenueQuote" WHERE "expiresAt" <= ${now}
       ORDER BY "expiresAt" LIMIT 100 FOR UPDATE SKIP LOCKED)
  `);
  const row = await tx.venueQuote.create({
    data: {
      listingId: listing.id,
      listingRevision: listing.revision,
      expiresAt: new Date(now.getTime() + quoteValidityMs),
      selection,
      estimate,
    },
    select: { id: true, expiresAt: true },
  });
  return { ...estimate, id: row.id, expiresAt: row.expiresAt.toISOString() };
}

export async function getCurrentVenueQuote(
  tx: Prisma.TransactionClient,
  listing: VenueListing,
  quoteId: string,
  now: Date,
  creditSource?: Awaited<ReturnType<typeof classCreditSource>> | null,
) {
  const quote = await tx.venueQuote.findUnique({ where: { id: quoteId } });
  if (
    !quote ||
    quote.listingId !== listing.id ||
    quote.expiresAt <= now ||
    quote.listingRevision !== listing.revision
  ) {
    throw new VenueError(409, "VENUE_QUOTE_STALE", "Review a new quote before booking");
  }
  const selection = venueQuoteInputSchema.parse(quote.selection);
  const evaluated = await evaluateVenueQuote(
    tx,
    listing,
    selection,
    now,
    now,
    undefined,
    creditSource,
  );
  const estimate = quote.estimate as Record<string, unknown>;
  if (
    estimate.totalMinor !== evaluated.estimate.totalMinor ||
    estimate.currency !== evaluated.estimate.currency ||
    estimate.endsAt !== evaluated.estimate.endsAt
  ) {
    throw new VenueError(
      409,
      "VENUE_QUOTE_STALE",
      "Price or availability changed. Review a new quote",
    );
  }
  return evaluated;
}
