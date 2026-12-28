# Find a Game Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add day, size and HOOMA filtering to the Games tab and show a clearer date and the organiser on today's card.

**Architecture:** Extend the existing open-matches read with filters and an opt-in organiser; add one light calendar read
under the same Play routers; show them through opt-in props on the existing card. New server code goes in its own file, not in the
2,100-line event repository.

**Tech Stack:** Express, Prisma, Zod contracts, React, i18next catalogs, node:test.

**Spec:** docs/superpowers/specs/2026-12-28-find-a-game-design.md

## Global Constraints
- No migration, no new dependency.
- Without new query parameters, `/play/open-matches` behaves as today (Ride's `RideEventSelect` relies on it).
- Organiser: `{displayName, photoUrl}` only.
- Calendar read cap: 500.
- Without its new props `PickupMatchCard` renders as today; Mine does not pass them. Do not edit tabs, banner or header.
- Text in all seven catalogs: ar de en es fr it pt-BR. Colours from `--hooma-palette-*` only.
- PR rule: arena PR 886 is open. Commit to the branch; open no PR until 886 is merged or the owner says so.

## Review Focus
- A private, cancelled, draft or started game reaching the list, organiser or calendar: never (Task 1, Task 2).
- A quick second filter tap answered before the first: the last choice wins (Task 4).
- A game near midnight: listed under the viewer's local day, matching its dot (Task 3).
- A long title or organiser name at 360px: both truncate, neither overlaps; no photo shows initials (Task 3).
- Filters that match nothing: says so and offers to clear, not "create the first match" (Task 4).

---

### Task 1: Filters and organiser on open matches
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
export type PlayMatchOrganiser = { readonly displayName: string; readonly photoUrl: string | null };
// on PublicEvent: readonly organiser?: PlayMatchOrganiser;   (`creator` stays detail-only)
// contracts/play.ts
export const openPlayFilterSchema = z.object({
  format: footballFormatSchema.optional(),
  community: z.string().min(1).max(64).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  organiser: z.literal("1").optional(),
});
// EventOpenPlayListInput gains: format?, communityId?, before?: Date, organiser?: boolean
// reader
openPlayFilterSql(input): Prisma.Sql          // for the available=1 branch
openPlayFilterWhere(input): Prisma.EventWhereInput  // for the other branch
readMatchOrganisers(db, eventIds: string[]): Promise<Map<string, PlayMatchOrganiser>>
```
`from` never reaches into the past: use the later of now and `from`. `to` is exclusive. Organisers are read in one
query from the creators' presentations; a game whose creator has none gets no `organiser`.

- [ ] Write failing tests: `format` and `community` each return only matching games, with and without `available=1`;
  `from`/`to` bound the start; `organiser=1` gives exactly keys
  `displayName, photoUrl`; without it no `organiser` key; a PRIVATE game appears in none; bad `format` → 400;
  cursor paging keeps the filter.
- [ ] Run `node --import tsx --test tests/play-open-matches.integration.test.ts` (needs `DATABASE_URL`); expect FAIL.
- [ ] Implement.
- [ ] Re-run; expect PASS. `npm run typecheck` passes.
- [ ] Commit `feat(play): filter open matches and include the organiser`.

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

### Task 3: Card date and organiser
**Files:**
- Modify: `packages/ui/src/play/PickupMatchCard.tsx`, `packages/frontend/src/events/play-api.ts`,
  `entries/events.ts`, `ui/src/i18n/catalogs/*/play.ts`
- Create: `packages/frontend/src/events/open-match-days.ts`, `play-finder.css`
- Test: `tests/play-open-match-card.component.test.ts`

**Interfaces:**
- Consumes: Task 1 and 2 types.
- Produces:
```ts
// PickupMatchCard optional props
when?: { day: string; time: string };                       // replaces the single dateLabel line
organiser?: { label: string; name: string; avatar: ReactNode };  // top right, hides the pitch mark
// open-match-days.ts
export function localDayKey(iso: string): string;           // "2026-12-29", viewer's zone
export function dayRange(key: string): { from: string; to: string };
export function whenLabel(iso: string, language: string, todayLabel: string, tomorrowLabel: string):
  { day: string; time: string };
// play-api.ts: OpenPlayMatchQuery gains format?, community?, from?, to?, organiser?; new openMatchCalendar(availableOnly)
```
The avatar is `UserAvatar` with `resolveCanonicalUserPhotoUrl`, 30px round. Use logical CSS properties.

- [ ] Failing tests: `dayRange(localDayKey(x))` contains x at 23:59 and 00:00; `whenLabel` says Today, Tomorrow,
  else weekday and date; with `organiser` the name and label render and the pitch mark does not; without the new
  props the markup equals today's.
- [ ] Run, expect FAIL; implement; expect PASS.
- [ ] Commit `feat(play): clearer date and organiser on game cards`.

### Task 4: Day strip, filters and wiring
**Files:**
- Create: `packages/frontend/src/events/OpenMatchFilters.tsx`, `use-open-matches.ts`
- Modify: `events/PlayPage.tsx` (move the games list state into the hook; pass `when` and `organiser` to the Games cards only)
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

- [ ] Failing tests: choosing a day requests its `from`/`to` with `available=1&organiser=1`; Show full drops
  `available`; a late first response never replaces the second; empty with filters shows "No games match" and a
  Clear button, empty without filters keeps today's text; load more keeps the filters; calendar failure still lists.
- [ ] Run, expect FAIL; implement; expect PASS.
- [ ] `npm run build && npm run lint && npm run typecheck && npm test && npm run architecture:check`.
- [ ] Screenshot at 390px: English dark, English light, Arabic; compare with the test page the owner tried.
- [ ] Add one line to `requirements.md` (Play discovery: filters, organiser on game cards, visitors included).
- [ ] Commit and push `feat(play): find-a-game day strip and filters`.
