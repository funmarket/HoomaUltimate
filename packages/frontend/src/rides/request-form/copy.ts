import type { RideEndpointPolicy } from "@hooma/contracts/rides";

/** Each shortcut's title, eyebrow and purpose in the page header, as the Drive design specification names them. */
export const REQUEST_SHORTCUT_COPY = new Map<
  string,
  { readonly title: string; readonly eyebrow: string; readonly purpose: string }
>([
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
export const ORDINARY_REQUEST_COPY = {
  title: "Request a Ride",
  eyebrow: "PASSENGER REQUEST",
  purpose: "Find a lift to a destination.",
} as const;

/** "Plan a Trip With Me", opened from a driver's Passport. */
export const TRIP_REQUEST_COPY = {
  title: "Plan a Trip",
  eyebrow: "PASSENGER REQUEST",
  purpose: "Tell this driver where and when you want to go.",
} as const;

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
