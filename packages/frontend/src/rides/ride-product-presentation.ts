import {
  rideProductIdSchema,
  rideProducts,
  type RideProductId,
  type RideV2Actor,
} from "@hooma/contracts/ride-products";

// Presentation only. Availability and actor rules are read from the contract.
export const rideProductCopy = {
  MATCHDAY_RIDE: { title: "Match Day Ride", description: "Head to the match together." },
  HOOMA_RIDE: { title: "HOOMA Ride", description: "Discover places. Get there together." },
  ON_MY_WAY: { title: "On My Way", description: "Going that way?" },
  SPLIT_GAS: { title: "Split Gas", description: "Share the trip, not the awkward ask." },
  REQUEST_RIDE: { title: "Request a Ride", description: "Ask the Crib for a lift." },
  PICK_ME_UP: { title: "Pick Me Up", description: "Need help getting home now?" },
  RIDE_SERVICE: {
    title: "Offer Ride Services",
    description: "Turn your driving into an opportunity.",
  },
} satisfies Record<RideProductId, { title: string; description: string }>;

export type RideProductRoute =
  | { kind: "unknown" }
  | { kind: "reserved"; product: RideProductId }
  | { kind: "chooser"; product: RideProductId; actors: readonly RideV2Actor[] }
  | { kind: "actor"; product: RideProductId; actor: RideV2Actor };

export function resolveRideProductRoute(
  product: string | undefined,
  actor: string | null,
): RideProductRoute {
  const parsed = rideProductIdSchema.safeParse(product);
  if (!parsed.success) return { kind: "unknown" };
  const rules = rideProducts[parsed.data];
  if (rules.policyAvailability !== "VALIDATABLE") return { kind: "reserved", product: parsed.data };
  const actors: readonly RideV2Actor[] = rules.actors;
  if (actor === null) return { kind: "chooser", product: parsed.data, actors };
  if ((actor === "OFFER" || actor === "REQUEST") && actors.includes(actor)) {
    return { kind: "actor", product: parsed.data, actor };
  }
  return { kind: "unknown" };
}

export function rideProductHref(product: RideProductId, actor?: RideV2Actor) {
  const query = actor ? `?actor=${actor}` : "";
  return `/rides/product/${product}${query}`;
}

export function rideProductEntryHref(product: RideProductId) {
  const route = resolveRideProductRoute(product, null);
  if (route.kind !== "chooser") return null;
  return rideProductHref(product, route.actors.length === 1 ? route.actors[0] : undefined);
}

export function legacyRideHubDestination(path: string, search: string) {
  const pathname = path.replace(/\/+$/, "");
  if (pathname === "/rides/matchday") return rideProductHref("MATCHDAY_RIDE");
  if (pathname === "/rides/anywhere") return "/rides?retired=anywhere";
  const contexts = new URLSearchParams(search).getAll("context");
  if (contexts.length === 0) return null;
  if (contexts.length !== 1) return "/rides?retired=ambiguous";
  if (contexts[0] === "MATCHDAY") return rideProductHref("MATCHDAY_RIDE");
  return contexts[0] === "GENERAL" ? "/rides?retired=anywhere" : "/rides?retired=ambiguous";
}
