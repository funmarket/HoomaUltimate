/** Where a game goes on the map. Approximate means the area or city, not the pitch itself. */
export type MatchLocation = {
  readonly latitude: number;
  readonly longitude: number;
  readonly approximate: boolean;
};

export interface AddressGeocoder {
  searchLocations(query: string): Promise<readonly { latitude: number; longitude: number }[]>;
}

export type MatchAddress = {
  readonly address: string;
  /** The HOOMA's neighbourhood and city, or the pitch's city. */
  readonly area?: string | null | undefined;
  readonly city?: string | null | undefined;
};

function joined(...parts: (string | null | undefined)[]) {
  const seen: string[] = [];
  for (const part of parts) {
    const value = part?.trim();
    if (value && !seen.some((kept) => kept.toLowerCase().includes(value.toLowerCase())))
      seen.push(value);
  }
  return seen.join(", ");
}

/**
 * Looks a typed address up for the organiser, then falls back to the area or city. A game is never
 * held back: nothing found, or an unreachable provider, pins nothing.
 */
export async function findMatchLocation(
  geocoder: AddressGeocoder,
  { address, area, city }: MatchAddress,
): Promise<MatchLocation | null> {
  const typed = address.split(/[,،]/);
  const fallback = area || city ? joined(area, city) : typed.length > 1 ? typed.at(-1)!.trim() : "";
  // At most three lookups: the provider allows about one a second while the organiser waits.
  const attempts = [
    { query: joined(address, city), approximate: false },
    { query: fallback, approximate: true },
    { query: area && city ? city.trim() : "", approximate: true },
  ].filter(({ query }) => query);
  for (const { query, approximate } of attempts) {
    try {
      const [first] = await geocoder.searchLocations(query);
      if (first) return { latitude: first.latitude, longitude: first.longitude, approximate };
    } catch {
      return null;
    }
  }
  return null;
}

export type MatchLocator = (game: {
  readonly address: string | null;
  readonly placeId: string | null;
  readonly communityId: string | null;
}) => Promise<MatchLocation | null>;

/** Where to pin a game the organiser did not pin themselves. */
export function createMatchLocator(
  geocoder: AddressGeocoder,
  places: {
    getPublic(placeId: string): Promise<{
      address: string;
      city: string | null;
      latitude: number | null;
      longitude: number | null;
    }>;
  },
  communities: { getPublic(id: string): Promise<{ city: string | null; houma: string | null }> },
): MatchLocator {
  return async ({ address, placeId, communityId }) => {
    try {
      if (placeId) {
        const place = await places.getPublic(placeId);
        // A pitch with its own coordinates needs no pin on the game.
        if (place.latitude != null && place.longitude != null) return null;
        return await findMatchLocation(geocoder, { address: place.address, city: place.city });
      }
      if (!address) return null;
      // A HOOMA that cannot be read only loses the area hint.
      const hooma = communityId ? await communities.getPublic(communityId).catch(() => null) : null;
      return await findMatchLocation(geocoder, {
        address,
        area: hooma?.houma,
        city: hooma?.city,
      });
    } catch {
      return null;
    }
  };
}
