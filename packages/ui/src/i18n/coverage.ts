/**
 * Which screens speak the chosen language today. Everything not listed here still shows English,
 * and the Language picker says so; this list grows screen by screen as catalogs are written.
 */
export const TRANSLATED_SURFACES = [
  { id: "home", description: "Home: Quick actions and the HOOMA NOW feed" },
  { id: "play", description: "Play: match and player screens and match participation" },
  {
    id: "watch-discovery",
    description: "Watch: event discovery, event details and tickets (not event creation)",
  },
  { id: "teams-discovery", description: "Teams: discovery, public profile and join requests" },
  { id: "pitch-public", description: "Pitch: discovery, public venue details and availability" },
  { id: "account-menu", description: "Avatar menu, including Language" },
] as const;

/**
 * Product names BOSS owns. They stay exactly as written in every language unless BOSS approves a
 * localized name; a regression test enforces this for every catalog.
 */
export const UNTRANSLATED_NAMES = [
  "HOOMA NOW",
  "HOOMA Passport",
  "HOOMA",
  "Teams",
  "Pitch",
  "Places",
  "Ride",
  "Requests",
  "Coach Control Room",
  "My Whistle Board",
  "Platform Control Room",
] as const;
