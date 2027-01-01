import type { VenueListing, VenueQuote, VenueQuoteInput } from "@hooma/contracts/venues";
import { VenueError } from "./venue-error.js";
import type { VenueOptionFacts, VenueSlotCandidate } from "./venue-availability.js";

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

  const mainQuantity = units * (option.rateBasis === "PERSON" ? quantity : 1);
  const lines = [
    { label: option.name, quantity: mainQuantity, amountMinor: mainQuantity * option.priceMinor },
  ];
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
  };
}
