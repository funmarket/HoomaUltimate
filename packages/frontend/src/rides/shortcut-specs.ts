import type { RideEndpointPolicy } from "@hooma/contracts/rides";

/** The presentation copy one Drive shortcut shows in its page header. */
export interface ShortcutCopy {
  readonly title: string;
  readonly eyebrow: string;
  readonly purpose: string;
}

/** Each request shortcut's title, eyebrow and purpose, as the Drive design specification names them. */
export const REQUEST_SHORTCUT_COPY = new Map<string, ShortcutCopy>([
  [
    "match-day",
    {
      title: "Match Day Ride",
      eyebrow: "FOOTBALL JOURNEYS",
      purpose:
        "Travel to a football venue or request a pickup from one. The chosen direction changes only the football endpoint.",
    },
  ],
  [
    "hooma-places",
    {
      title: "HOOMA Places",
      eyebrow: "CANONICAL DESTINATIONS AND PICKUPS",
      purpose:
        "Travel to an existing HOOMA place or request pickup from one. Published Events are also eligible.",
    },
  ],
  [
    "pick-me-up",
    {
      title: "Pick Me Up",
      eyebrow: "CURRENT LOCATION ONLY",
      purpose:
        "Request a ride from wherever you are now. The pickup is always freshly acquired from the device.",
    },
  ],
]);

/** The ordinary passenger request (Request a Ride), including a football-scoped or general entry. */
export const ORDINARY_REQUEST_COPY: ShortcutCopy = {
  title: "Request a Ride",
  eyebrow: "PASSENGER REQUEST",
  purpose: "Find a lift to a destination.",
};

/** Presentation-only copy from a Drive offer shortcut marker. It never changes the form rules or the contract. */
export const OFFER_SHORTCUT_COPY = new Map<string, ShortcutCopy>([
  [
    "on-my-way",
    {
      title: "On My Way",
      eyebrow: "ALREADY-PLANNED JOURNEY",
      purpose: "You are already planning a journey. Share the seats you have available for it.",
    },
  ],
]);

/** The ordinary driver offer (Share a Seat). */
export const ORDINARY_OFFER_COPY: ShortcutCopy = {
  title: "Share a Seat",
  eyebrow: "DRIVER OFFER",
  purpose:
    "Share available seats in your vehicle. Use the existing driver journey without adding a separate service.",
};

/** Only a shortcut the form still names is honoured. A retired or unknown value opens the ordinary form. */
export function readShortcut(known: ReadonlyMap<string, unknown>): string {
  const requested = new URLSearchParams(window.location.search).get("shortcut") ?? "";
  return known.has(requested) ? requested : "";
}

/**
 * The endpoint policy a create shortcut starts with. Only the three endpoint restrictions are
 * stored; every other shortcut is presentation only and stores nothing.
 */
export function shortcutEndpointPolicy(
  shortcut: string,
  direction: "TO" | "FROM",
): RideEndpointPolicy | null {
  if (shortcut === "hooma-places") {
    return direction === "FROM" ? "HOOMA_PLACE_PICKUP" : "HOOMA_PLACE_DESTINATION";
  }
  if (shortcut === "pick-me-up") return "CURRENT_LOCATION_PICKUP";
  return null;
}
