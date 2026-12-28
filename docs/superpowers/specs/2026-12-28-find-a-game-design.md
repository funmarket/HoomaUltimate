# Find a game (Play → Games)

## Intent
A player opens Play, sees which days have games, narrows by size and HOOMA, and reads the date and organiser
at a glance. Owner decision, 28 December 2026 (after trying the test page): keep today's game card. This replaces
the earlier compact rows with player faces.

## What exists today and is reused, not rebuilt
| Need | Already there |
|---|---|
| List of public upcoming games, paged, for members and visitors | `GET /api/v1|public/v1/play/open-matches` |
| Hiding full games | `available=1` (the Games tab sends it) |
| Capacity rule | `openPlayCapacitySql` (CONFIRMED + ATTENDED) |
| Players of a public game visible to visitors | `GET /api/public/v1/events/:id/lineup`, ADR-092 |
| Waitlist, join, leave, share, Play Again, organiser "Mine" list | match page and Play tabs, unchanged |
| Game card | `PickupMatchCard`, also used by Mine |
| Avatar with initials fallback | `UserAvatar`, `resolveCanonicalUserPhotoUrl` |

## Owner changes while building (28 December 2026)
These replace the organiser wording below: the card shows "Organised by" and the photo only, the words centred on
the photo, and tapping it opens the Player card. The list payload is `{username, displayName, photoUrl}`; the
username is what the card opens with.

## Goals
- Above the list: day strip (All + 7 days, dot per game, max 3), size and HOOMA dropdowns, "Show full" switch.
  Counts come from the whole list, not the first page.
- Keep the "Games / Pickup games" heading and today's card with all its information.
- Make the date more visible: day in large bold text ("Today" / "Tomorrow" first), time larger in the accent colour.
- "Organised by" with name and round photo, top right of the card, level with the size label. The pitch mark
  ornament gives up that corner on these cards only.

## Non-goals
Player faces on the list, compact rows, alerts, calendar, team splitting, results, My record and Team page tabs
(each needs its own design). No change to Mine, its cards, header, banner, the Play tabs, the match page, Ride's
destination list or the database.

## Approaches
1. Filter in the browser over loaded pages. Counts and filters are wrong past 50 games. Rejected.
2. **Chosen:** filter parameters and an opt-in organiser on the existing list, one small read for the day strip,
   and opt-in props on the existing card so Mine stays as it is.
3. A second card component. Two cards to keep alike. Rejected.

## Rules
- Without the new parameters the list response is what it is today.
- Organiser is `{displayName, photoUrl}` only, on public published upcoming games (ADR-092 already shows the
  organiser to visitors on the match page).
- Without the new props the card renders exactly as today.
- Day boundaries are the viewer's local day; the server receives instants.
- The strip reads at most 500 upcoming games and reports `truncated` rather than showing a wrong count.
- Changing a filter drops late answers from the earlier choice.
- Words in all seven catalogs; Arabic right to left. Theme tokens only, dark and light.
