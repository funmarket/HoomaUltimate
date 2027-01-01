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
  { id: "ride-discovery", description: "Ride: gateway, public offers and public requests" },
  { id: "venues", description: "Venues & Classes: discovery, listing management and bookings" },
  { id: "places", description: "Places: directory, place details and their public actions" },
  {
    id: "community-requests",
    description: "Community and Requests: browsing, details and participation controls",
  },
  {
    id: "athletes-gear-up",
    description: "Athletes and Gear Up: discovery, public details, stores and products",
  },
  {
    id: "profile-auth",
    description: "Profile, web sign-up and Telegram account activation",
  },
  { id: "notifications-whistle", description: "Notification inbox and My Whistle Board interface" },
  {
    id: "account-menu",
    description: "Avatar menu (including visitors), bottom navigation bar and Settings",
  },
] as const;

/**
 * Product and brand names BOSS owns. They stay exactly as written in every language unless BOSS
 * approves a localized name; a regression test enforces this for every catalog.
 */
export const UNTRANSLATED_NAMES = [
  "HOOMA NOW",
  "HOOMA",
  "Whistle",
  "Teams",
  "Pitch",
  "Places",
  "Ride",
  "Requests",
] as const;
