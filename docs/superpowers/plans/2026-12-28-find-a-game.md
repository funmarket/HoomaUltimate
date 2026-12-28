# Find a Game Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Games tab's large cards with a filterable, day-grouped list that shows who is going.

**Architecture:** Extend the existing open-matches read with filters and opt-in faces; add one light calendar read
under the same Play routers; render with a new component. New server code goes in its own file, not in the
2,100-line event repository.

**Tech Stack:** Express, Prisma, Zod contracts, React, i18next catalogs, node:test.

**Spec:** docs/superpowers/specs/2026-12-28-find-a-game-design.md

## Global Constraints
- No migration, no new dependency.
- Without new query parameters, `/play/open-matches` behaves as today (Ride's `RideEventSelect` relies on it).
- Faces: at most 4, `{displayName, photoUrl}` only.
- Calendar read cap: 500.
- Do not edit `PickupMatchCard`, its CSS, the Play tabs, banner or header.
- Text in all seven catalogs: ar de en es fr it pt-BR. Colours from `--hooma-palette-*` only.
- PR rule: arena PR 886 is open. Commit to the branch; open no PR until 886 is merged or the owner says so.

## Review Focus
- A private, cancelled, draft or started game reaching the list, faces or calendar: never (Task 1, Task 2).
- A quick second filter tap answered before the first: the last choice wins (Task 4).
- A game near midnight: listed under the viewer's local day, matching its dot (Task 3).
- A game with no capacity, no community, or a player with no photo: count only, "All HOOMAs" only, initials (Task 3).
- Filters that match nothing: says so and offers to clear, not "create the first match" (Task 4).

---

### Task 1: Filters and faces on open matches
**Files:**
- Modify: `packages/contracts/src/events.ts`, `packages/contracts/src/play.ts`
- Create: `apps/api/src/modules/events/infrastructure/prisma-open-play.reader.ts`
- Modify: `events/application/event.repository.ts` (`EventOpenPlayListInput`), `events/application/event.service.ts`,
  `events/infrastructure/prisma-event.repository.ts` (`listOpenPlay`), `play/application/play-actions.ts`,
  `play/application/play.service.ts`, `play/http/play.routes.ts`
- Test: `tests/play-open-matches.integration.test.ts`

**Interfaces (produces):**
```ts
// contracts/events.ts
export type PlayMatchFace = { readonly displayName: string; readonly photoUrl: string | null };
// on PublicEvent: readonly players?: readonly PlayMatchFace[];
// contracts/play.ts
export const openPlayFilterSchema = z.object({
  format: footballFormatSchema.optional(),
  community: z.string().min(1).max(64).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  faces: z.literal("1").optional(),
});
// EventOpenPlayListInput gains: format?, communityId?, before?: Date, faces?: boolean
// reader
openPlayFilterSql(input): Prisma.Sql          // for the available=1 branch
openPlayFilterWhere(input): Prisma.EventWhereInput  // for the other branch
readMatchFaces(db, eventIds: string[]): Promise<Map<string, PlayMatchFace[]>>
```
`from` never reaches into the past: use the later of now and `from`. `to` is exclusive. Faces are CONFIRMED and
ATTENDED RSVPs ordered by `createdAt, id`, first 4 per game, in one query (window function), skipping users with
no presentation.

- [ ] Write failing tests: `format` and `community` each return only matching games, with and without `available=1`;
  `from`/`to` bound the start; `faces=1` gives 4 faces for a 6-player game with exactly keys
  `displayName, photoUrl`; no `faces` → no `players` key; a PRIVATE game appears in none; bad `format` → 400;
  cursor paging keeps the filter.
- [ ] Run `node --import tsx --test tests/play-open-matches.integration.test.ts` (needs `DATABASE_URL`); expect FAIL.
- [ ] Implement.
- [ ] Re-run; expect PASS. `npm run typecheck` passes.
- [ ] Commit `feat(play): filter open matches and include player faces`.

### Task 2: Calendar read
**Files:** `contracts/src/play.ts`, the reader from Task 1, `event.repository.ts`, `event.service.ts`,
`play-actions.ts`, `play.service.ts`, `play.routes.ts`; same test file.

**Interfaces (produces):**
```ts
export type OpenPlayCalendar = {
  readonly items: ReadonlyArray<{ startsAt: string; format: FootballFormatInput | null;
    community: { id: string; name: string } | null }>;
  readonly truncated: boolean;
};
// GET /api/v1/play/open-matches/calendar?available=1  and the /api/public/v1 twin
```
Same visibility, status and capacity rules as the list; ordered by start; `take: 501` to set `truncated`.

- [ ] Failing tests: guest and member both read it; private and cancelled games absent; full game absent with
  `available=1`, present without; item keys are exactly `startsAt, format, community`.
- [ ] Run, expect FAIL; implement; expect PASS.
- [ ] Commit `feat(play): add open match calendar read`.

### Task 3: List component
**Files:**
- Create: `packages/frontend/src/events/open-match-days.ts`, `OpenMatchList.tsx`, `play-finder.css`
- Modify: `events/play-api.ts`, `entries/events.ts` (import the CSS), `ui/src/i18n/catalogs/*/play.ts`
- Test: `tests/play-open-match-list.component.test.ts`

**Interfaces:**
- Consumes: Task 1 and 2 types.
- Produces:
```ts
// play-api.ts: OpenPlayMatchQuery gains format?, community?, from?, to?, faces?; new openMatchCalendar(availableOnly)
export function localDayKey(iso: string): string;                 // "2026-12-29", viewer's zone
export function dayRange(key: string): { from: string; to: string };
export function spotsLabel(going: number, capacity: number | null, waitlist: boolean):
  { count: string; note: "left" | "waitlist" | "full" | null; left: number };
export function OpenMatchList(props: { matches: readonly PublicEvent[]; apiBaseUrl: string;
  language: string }): JSX.Element;
```
Rows are `<Link to={/events/:id}>`, at least 44px high, one-line title and meta with ellipsis, faces 22px round via
`UserAvatar` + `resolveCanonicalUserPhotoUrl`, "+N" = going − faces shown. Day headings say Today / Tomorrow /
date. Times and dates use `Intl.DateTimeFormat(language)`. Use logical CSS properties for right to left.

- [ ] Failing tests: `dayRange(localDayKey(x))` contains x for 23:59 and 00:00; `spotsLabel(10,10,true)` →
  waitlist, `(10,10,false)` → full, `(8,10,true)` → left 2, `(7,null,false)` → count "7", note null; a 10-player
  game renders 4 faces and "+6"; no photo renders initials; no community omits it from the meta line.
- [ ] Run, expect FAIL; implement; expect PASS.
- [ ] Commit `feat(play): compact open match list`.

### Task 4: Day strip, filters and wiring
**Files:**
- Create: `packages/frontend/src/events/OpenMatchFilters.tsx`, `use-open-matches.ts`
- Modify: `events/PlayPage.tsx` (move the games list state into the hook; delete the old Games card markup)
- Test: `tests/play-open-match-filters.component.test.ts`

**Interfaces:**
```ts
export type MatchFilters = { day: string | null; format: FootballFormatInput | null;
  community: string | null; showFull: boolean };
export function useOpenMatches(playApi, ready: boolean): { filters; setFilters; matches; calendar;
  loading: boolean; error: string; nextCursor: string | null; loadMore(): void };
```
Size and HOOMA are native `<select>` styled as text with a chevron; Show full is a `role="switch"` button; day
buttons use `aria-pressed`. A generation counter drops late responses. If the calendar read fails, the list still
works and the strip shows no dots. `truncated` hides counts after the last day covered.

- [ ] Failing tests: choosing a day requests its `from`/`to` with `available=1&faces=1`; Show full drops
  `available`; a late first response never replaces the second; empty with filters shows "No games match" and a
  Clear button, empty without filters keeps today's text; load more keeps the filters; calendar failure still lists.
- [ ] Run, expect FAIL; implement; expect PASS.
- [ ] `npm run build && npm run lint && npm run typecheck && npm test && npm run architecture:check`.
- [ ] Screenshot at 390px: English dark, English light, Arabic; compare with the approved drawing.
- [ ] Add one line to `requirements.md` (Play discovery: filters, faces on public games, visitors included).
- [ ] Commit and push `feat(play): find-a-game day strip and filters`.
