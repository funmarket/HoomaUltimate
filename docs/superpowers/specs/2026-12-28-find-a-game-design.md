# Find a game (Play → Games)

## Intent
A player opens Play and sees at a glance which days have games, can narrow by size and HOOMA, and sees who is
going. Owner approved the drawing on 28 December 2026 with player faces.

## What exists today and is reused, not rebuilt
| Need | Already there |
|---|---|
| List of public upcoming games, paged, for members and visitors | `GET /api/v1|public/v1/play/open-matches` |
| Hiding full games | `available=1` (the Games tab sends it) |
| Capacity rule | `openPlayCapacitySql` (CONFIRMED + ATTENDED) |
| Players of a public game visible to visitors | `GET /api/public/v1/events/:id/lineup`, ADR-092 |
| Waitlist, join, leave, share, Play Again, organiser "Mine" list | match page and Play tabs, unchanged |
| Avatar with initials fallback | `UserAvatar`, `resolveCanonicalUserPhotoUrl` |

## Goals
- Day strip (All + 7 days) with a dot per game (max 3), from the whole list, not just the first page.
- Size and HOOMA dropdowns. HOOMA is the game's community; games without one show under "All HOOMAs" only.
- "Show full" switch, off by default.
- Compact rows grouped by day: time, title, "HOOMA · size · venue", up to 4 round faces and "+N",
  "going/capacity", then "N left", "Waitlist" (full, waitlist on) or "Full". No capacity: show the going count only.

## Non-goals
Add to calendar, nearby alerts, distance sorting, team splitting, results. No change to header, banner, Create
match, the four Play tabs, Players/Requests/Mine, the match page, Ride's destination list, or the database.

## Visible changes beyond the new list
- The "Games / Pickup games" heading is hidden visually (kept for screen readers).
- A row has no description and no "Match page" button; the whole row opens the match.
- `PickupMatchCard` stays for the Mine tab.

## Approaches
1. Filter in the browser over loaded pages. No server work, but counts and filters are wrong past 50 games. Rejected.
2. **Chosen:** filter parameters on the existing list, opt-in faces, and one small read for the day strip.
3. A separate search service and endpoint. Duplicates the open-matches rule. Rejected.

## Rules
- Without the new parameters the list response is byte-for-byte what it is today.
- Faces are `{displayName, photoUrl}` only: no user ids, no usernames. Only public (`OPEN`), published, upcoming games.
- Day boundaries are the viewer's local day; the server receives instants, not timezones.
- The strip reads at most 500 upcoming games and says so (`truncated`) rather than showing a wrong count.
- Strip dots follow the size, HOOMA and Show full choices. HOOMA choices come from the same read.
- Changing a filter drops late answers from the earlier choice.
- All words in the seven catalogs; Arabic lays out right to left. Theme tokens only, dark and light.
