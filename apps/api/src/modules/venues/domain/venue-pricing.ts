import { venueClassPack } from "@hooma/contracts/venues";
import type {
  VenueListing,
  VenueQuote,
  VenueQuoteInput,
  VenueQuoteLine,
} from "@hooma/contracts/venues";
import { VenueError } from "./venue-error.js";
import type { VenueOptionFacts, VenueSlotCandidate } from "./venue-availability.js";

/**
 * An extension buys only the extra time at today's price. What the customer already agreed to pay
 * for the original booking does not change with the listing.
 */
export function venueExtensionTerms(
  listing: VenueListing,
  facts: VenueOptionFacts,
  slot: VenueSlotCandidate,
  extended: VenueQuoteInput,
  agreed: { units: number; totalMinor: number; lines: VenueQuoteLine[] },
) {
  const before = venueEstimate(listing, facts, slot, { ...extended, units: agreed.units });
  const after = venueEstimate(listing, facts, slot, extended);
  const added = after.lines
    .map((line, index) => ({
      label: line.label,
      quantity: line.quantity - before.lines[index]!.quantity,
      amountMinor: line.amountMinor - before.lines[index]!.amountMinor,
    }))
    .filter(({ quantity }) => quantity > 0);
  const addedMinor = added.reduce((sum, line) => sum + line.amountMinor, 0);
  return {
    addedMinor,
    totalMinor: agreed.totalMinor + addedMinor,
    lines: added.reduce<VenueQuoteLine[]>((lines, extra) => {
      const index = lines.findIndex(({ label }) => label === extra.label);
      if (index < 0) return [...lines, extra];
      return lines.map((line, position) =>
        position === index
          ? {
              ...line,
              quantity: line.quantity + extra.quantity,
              amountMinor: line.amountMinor + extra.amountMinor,
            }
          : line,
      );
    }, agreed.lines),
  };
}

export function venueEstimate(
  listing: VenueListing,
  facts: VenueOptionFacts,
  slot: VenueSlotCandidate,
  selection: VenueQuoteInput,
): Omit<VenueQuote, "id" | "expiresAt"> {
  const { option } = facts;
  const { quantity, units, extraIds } = selection;
  const extras = listing.extras.filter(({ id }) => extraIds.includes(id));
  if (extras.length !== extraIds.length) {
    throw new VenueError(400, "VENUE_INVALID_EXTRAS", "Select valid, distinct extras");
  }

  const pack = selection.bundle ? venueClassPack(listing, option) : null;
  if (selection.bundle && (!pack || units !== 1 || selection.creditSourceId))
    throw new VenueError(
      400,
      "VENUE_INVALID_BUNDLE",
      "Select an offered pack and one first session",
    );
  const mainQuantity = (pack?.count ?? units) * (option.rateBasis === "PERSON" ? quantity : 1);
  const mainAmount = selection.creditSourceId
    ? 0
    : Math.round((mainQuantity * option.priceMinor * (100 - (pack?.discount ?? 0))) / 100);
  const lines = [{ label: option.name, quantity: mainQuantity, amountMinor: mainAmount }];
  for (const extra of extras) {
    const multiplier =
      extra.rateBasis === "PERSON" ? quantity : extra.rateBasis === "UNIT" ? units : 1;
    lines.push({
      label: extra.name,
      quantity: multiplier,
      amountMinor: multiplier * extra.priceMinor,
    });
  }

  return {
    startsAt: slot.startsAt.toISOString(),
    endsAt: slot.endsAt.toISOString(),
    currency: listing.currency,
    totalMinor: lines.reduce((sum, line) => sum + line.amountMinor, 0),
    lines,
    ...(pack ? { includedSessions: pack.count } : {}),
  };
}
