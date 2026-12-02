# Pitch Booking Program — 26 Task Checklist

This is the execution tracker for the approved V5/V6 Pitch Booking Program. The source of product requirements remains the current requirements and decision documents plus the approved V6 plan. Draft PRs are not merged functionality; do not represent them as live.

|   # | Task                                                      | Status / evidence                                                                                                       |
| --: | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
|   1 | Preserve Pitch submission provenance                      | Complete — five focused PostgreSQL lifecycle tests pass for OWNER, FANHUB, duplicates, and approved-owner revisions.    |
|   2 | Separate Add Pitch orchestration from Places              | Draft PR #490 open; preserve its stack position.                                                                        |
|   3 | Direct verified-owner operational updates                 | Verified draft PR #491 remains open and mergeable, stacked on #490; its recorded focused PostgreSQL suite passed 10/10. |
|   4 | Canonical venue country and timezone readiness            | Draft PR #492 open, stacked on #491.                                                                                    |
|   5 | Pitch resource foundation                                 | Draft PR #493 open, stacked on #492.                                                                                    |
|   6 | Recurring schedules and owner blocks                      | Draft PR #494 open, stacked on #493; clean migration order verified and fixed.                                          |
|   7 | Owner-controlled resource rates                           | Draft PR #495 open on `feat/pitch-resource-rates`, stacked on #494.                                                     |
|   8 | Bounded public availability search backend                | Draft PR #496 open on `feat/pitch-availability-search`, stacked on #495.                                                |
|   9 | Rental quotes and atomic payment-independent booking      | Draft PR #497 open on `feat/pitch-atomic-bookings`, stacked on #496.                                                    |
|  10 | Cash deadline policy seam                                 | Draft PR #498 open on `feat/pitch-cash-deadline`, stacked on #497.                                                      |
|  11 | Booking notifications and deep links                      | Draft PR #499 open on `feat/pitch-booking-notifications`, stacked on #498.                                              |
|  12 | Pitch manual payment options and booking receipt state    | Ready: offline Cash/phone only; no Payments domain. Build Pitch-owned receipt state.                                    |
|  13 | Verified-owner receipt confirmation and notifications     | Not started; owner-only confirmation, audit and customer notice after Task 12.                                          |
|  14 | Cash T−24h Worker expiry and race handling                | Not started; Cash-only expiry; reuse Pitch locks and Worker/Outbox.                                                     |
|  15 | Booking detail and My Bookings read APIs                  | Draft PR #500 open on `feat/pitch-booking-read-api`, stacked on #499.                                                   |
|  16 | Pitch Owner Calendar                                      | Draft PR #501 open on `feat/pitch-owner-calendar`, stacked on #500.                                                     |
|  17 | Public availability and booking UI                        | Draft PR #502; on #501; public search/detail and free booking verified. Paid-method UX awaits #12/#13.                  |
|  18 | Booking Card routes and UI                                | Not started; backend lifecycle and privacy projection first.                                                            |
|  19 | Owner phone reservation and block UI                      | Not started; build on the real owner block/booking boundaries.                                                          |
|  20 | Availability Watch                                        | Not started; depends on real slot and notification sources.                                                             |
|  21 | Rebook, Share, and Invite foundations                     | Not started; each action must preserve booking ownership and privacy.                                                   |
|  22 | Explicit confirmed-booking handoff to Play                | Not started; only on user action and through existing narrow domain capabilities.                                       |
|  23 | Verified-booking review eligibility and reliability facts | Not started; requires completed, real bookings.                                                                         |
|  24 | Pitch visuals across current themes                       | Not started; follow the approved Athletes-style calendar status colors and global tokens.                               |
|  25 | Market and locale expansion seam                          | Not started; preserve IANA venue time and supported currency boundaries.                                                |
|  26 | Final documentation, architecture, and verification gate  | Not started; final source/DB/test audit after all dependencies close.                                                   |

## Task 7 execution ledger

- **Preflight:** source baseline was Task 6 commit `e2aa9c7`; its open stacked PR #494 had a schedule migration timestamp earlier than the Task 5 resource migration. That defect was corrected in #494 as `55d8e47` and validated on an empty disposable PostgreSQL database before continuing.
- **Allowed scope:** Pitch rate contracts, persistence and migration; Pitch rate application and infrastructure; Pitch route/container registration; owner rate editor; public Pitch starting-rate projection; focused tests.
- **Forbidden scope:** Places pricing or booking ownership, payment execution/state, production DB changes, merging, deployment, unrelated refactoring, or synthetic rates.
- **Expected invariants:** no price backfill; unset resource rates remain nullable until a verified owner sets real values; rate/currency are paired; peak windows do not overlap per resource and weekday; owner changes are serialized and audited; admins may read but not write; public prices are derived from active resources/rates; legacy Pitch remains visible when no resource exists.
- **Postcheck:** disposable clean DB has applied the 79-migration stack through Task 7, with resource, schedule-block, and resource-rate migrations in dependency order. Owner-rate PostgreSQL integration: 1/1 passed; focused route, boundary, and ticket tests: 9/9 passed; full unit suite: 1,112/1,112 passed; API/web typecheck, package/app build, architecture, DB validation, changed-file ESLint/Prettier, and security audit (0 vulnerabilities) passed. Full repo ESLint and Prettier remain blocked only by the previously observed unrelated baseline files.
- **Release boundary:** draft PR only. No merge, production migration, or deployment is authorized by this packet.

## Task 3 verification record

- **Publication:** PR #491 is open, draft, and currently mergeable; it targets `feat/pitch-add-separation` and is explicitly stacked on PR #490.
- **Recorded verification at PR head `7fe0381`:** 10 focused Pitch PostgreSQL cases passed, including zero/one/multiple pending review rows, owner authorization, review concurrency, audit/history preservation, and first-time onboarding. Workspace typecheck/build and architecture checks passed; focused lint and changed-file formatting passed.
- **Known baseline:** the PR description records one unrelated full-repository ESLint error, 14 unrelated Prettier files, and one registration integration failure that also occurs on unchanged PR #490. No unrelated files were modified.
- **Release boundary:** preserve #490 and #491 as open draft PRs; no merge or deployment was performed.

## Task 8 execution ledger

- **Preflight:** Task 7 source head `c5a3399` with draft PR #495 targeting #494. Task 8 adds public read-only availability search and does not introduce a booking/payment model or migration.
- **Allowed scope:** Pitch availability query/result contracts, Pitch search application port/service, Prisma read adapter, public Pitch route/composition, focused tests, and this 26-task checklist.
- **Forbidden scope:** Places booking ownership, booking/payment facts, modifications to Ride, synthetic availability or pricing, production data operations, merge, or deployment.
- **Expected invariants:** search only active resources belonging to approved Pitch capabilities and approved canonical Places; use the venue IANA timezone and existing DST schedule resolver; honor approved schedules, half-open owner blocks, owner rates, source/location/format/surface/environment/time filters; batch reads by candidate resource IDs; bound candidate page size; expose only strict public location/resource/slot/rate data and no user/payment data; preserve `GET /api/public/v1/pitch` compatibility.
- **Postcheck:** focused search/contract/route tests 4/4 passed; disposable PostgreSQL search integration 1/1 passed against the already migrated 79-migration test database. Full unit suite 1,116/1,116 passed; full workspace typecheck, package build, app build, architecture check, Prisma validation, changed-file ESLint/Prettier, and production dependency audit (0 vulnerabilities) passed. Web build emitted only the large-bundle advisory.
- **Dependency boundary:** public search excludes persisted owner blocks and uses real resource schedules/rates. Reservation overlap checks remain a Task 9 requirement because no PitchBooking authority exists yet; no booking state is fabricated here.
- **Release boundary:** draft PR #496 stacked directly on #495; no merge, production migration, or deployment.

## Task 9 execution ledger

- **Preflight:** source baseline is Task 8 head `ceb5996` on `feat/pitch-availability-search`; PR #496 remains open as a draft. Task 9 is explicitly stacked on #496, preserving the earlier #490 chain.
- **Allowed scope:** Pitch quote and booking contracts, Pitch-owned booking persistence, atomic booking/search integration, owner mutation conflict guards, focused PostgreSQL tests, and this checklist. No payment state, payment provider, payment intent, or payment deadline was added.
- **Expected invariants:** quote amount is server-derived and re-resolved under the resource row lock; free bookings are atomic and idempotent; positive-price bookings return `PITCH_PAYMENTS_NOT_ENABLED` without a hold or row; active bookings are excluded from public availability; owner blocks, schedule edits, incompatible slot-size changes, and archival cannot invalidate an active booking; all writes share the PitchResource row lock and preserve independent-resource concurrency.
- **Postcheck:** 1,121/1,121 unit tests pass; all 19 Pitch PostgreSQL integration tests pass on a fresh disposable database after all 80 migrations; focused booking tests cover simultaneous reservations, half-open adjacent intervals, different-resource independence, duplicate retries/key reuse, audit history, price re-resolution/immutable snapshots, paid fail-closed behavior, booking-vs-block/schedule/archive/slot-size conflicts, and search exclusion. Full workspace typecheck and application builds pass; architecture, Prisma validation, changed-file ESLint/Prettier, and dependency audit pass (0 vulnerabilities).
- **Broader integration limitation:** the repository-wide integration command completed with 169 passed and 58 failures because this environment has no `REDIS_URL` and lacks configured media storage required by unrelated integration fixtures. The Pitch-specific integration group passed 19/19 against PostgreSQL.
- **Release boundary:** draft PR #497 stacked directly on #496; only the disposable local verification database was migrated. No production migration, merge, or deployment.

## Task 10 execution ledger

- **Preflight:** Task 9 is published as open draft PR #497; Task 10 is on a separate branch stacked on #497.
- **Policy boundary:** `resolvePitchCashBookingPolicy(now, startsAt)` is a pure Cash-specific seam. Online Cash is eligible at or beyond 24 elapsed hours and returns `startsAt - 24h` as its confirmation deadline; inside 24 hours it returns `DIRECT_CONFIRMATION` with no online deadline. Invalid instants fail closed. The helper takes no country, locale, timezone, or selected-method registry and is not wired into the booking flow before canonical Payments exists.
- **Postcheck:** new policy tests 4/4 passed; full unit suite 1,125/1,125 passed; API typecheck/build, architecture check, changed-file ESLint/Prettier passed. No database change was needed.
- **Deferred dependency:** Crypto and Card-by-phone policy behavior remains with Task 12/PITCH-B because the canonical payment-method selector does not exist in PITCH-A. No Pitch-local payment enum or UI activation was introduced.
- **Release boundary:** draft PR #498 stacked on #497; no merge or deployment.

## Task 11 execution ledger

- **Preflight:** Task 10 is published as open draft PR #498; Task 11 is isolated on a branch stacked on #498. The existing notification context used `WhistleContextType`; its prior values are preserved in a new Notifications-owned enum, with `PITCH_BOOKING` added only there.
- **Allowed scope:** notification context/type persistence, API projection, safe notification action links, notification bell behavior, and focused migration/API/UI regression coverage. Whistle context ownership and password recovery behavior remain unchanged; no payment notification types were added.
- **Postcheck:** the migration applied to the disposable local PostgreSQL verification DB; a populated isolated-schema migration test preserved legacy `TEAM` and `RIDE` context rows. PostgreSQL notification list/unread integration passed 1/1; notification bell, unread count, moderation service, and auth recovery tests passed; full unit suite passed 1,126/1,126. Workspace typecheck, package build, app build, Prisma validation/generation, and changed application-file ESLint/Prettier passed. Auth recovery integration passed with local Redis configured; without Redis the fixture returns the expected environment error `API_RATE_LIMIT_REDIS_UNAVAILABLE` before reaching recovery behavior.
- **Behavior:** booking notifications are listable/countable and receive `/pitch/bookings/:id` only when the server recognizes a booking notification type/context and the context id is path-safe. Bell clicks mark read before following that derived action. Password recovery retains its Telegram-only reveal flow.
- **Release boundary:** draft PR #499 is stacked directly on #498; only the disposable local PostgreSQL database was migrated. No merge or deployment.

## Tasks 12–14 — Payment authority reconciliation

- **Source evidence:** current `phase-0-foundation` commit `bf5abbe` and the active Pitch stack contain no Payments module, Payments-owned contracts, manual-payment models/migrations, payment API routes/services/provider adapters, or payment Worker handlers. Gear Up's method list is display configuration; Fundraising's Cash/Crypto confirmation is contribution-owned; neither is a reusable Pitch payment authority. Existing Worker Outbox provides delayed topic polling, row locking, retry and terminal failure handling.
- **Owner clarification:** HOOMA will not process Pitch payments. Customers pay the verified owner outside HOOMA by Cash or payment by phone. For this narrow manual flow, the Pitch booking is the single authority for its selected method and owner-reported unpaid/paid state; this does not create a payment transaction, duplicate Payments ledger or payment-processing integration. The customer cannot mark their booking paid.
- **Execution result:** the online Payments prerequisite is removed for Pitch. Tasks 12–14 are executable as Pitch-owned booking transitions, owner authorization/audit, notifications and Cash-only T−24h Worker expiry. The tasks remain open until implemented and verified; cryptocurrency and payment processors are out of scope under the latest clarification.

## Task 15 execution ledger

- **Preflight:** Task 11 is published as draft PR #499. The current Pitch booking schema contains no customer/owner read API, so this task adds read projections only and introduces no schema migration or payment fields.
- **Authorization:** only the booking customer or an active verified owner of the canonical Place may read a booking. Unrelated readers and platform admins receive the same not-found response. Customer display data appears only on the verified-owner projection; the customer's own projection omits customer identity fields.
- **Read model:** customer history, owner history, and canonical booking detail use bounded keyset pagination ordered by start time and id. The projection includes current Place/resource details and immutable quoted price, emits no payment method/state/deadline, and advertises no unsupported actions.
- **Postcheck:** PostgreSQL authorization/privacy/pagination integration passed 1/1; focused API route and frontend API tests passed 3/3; clean full unit suite passed 1,128/1,128. Workspace typecheck, package/app builds, Prisma validation/generation, architecture check, and changed-file ESLint/Prettier passed.
- **Release boundary:** draft PR #500 is stacked directly on #499; no merge, production migration, or deployment.

## Task 16 execution ledger

- **Preflight:** Task 15 is draft PR #500. The Pitch calendar reads Pitch resources, venue-local recurring schedules, active/completed Pitch bookings, and active Pitch schedule blocks. No Athletes calendar business code or tables are imported.
- **Authorization and projection:** both calendar reads scope resource lookup to the current verified Place owner in the Prisma query. Day responses contain only Pitch status, interval, booking id, price snapshot, and block reason; customer details are loaded through Task 15's separately authorized owner booking detail. Payment method/state/deadline and Paid/Pending Payment states are absent while Hard Gate P remains closed. Zero-value active bookings are distinctly labeled Confirmed free.
- **Behavior:** month summaries and selected-day intervals are calculated server-side using the venue IANA timezone and existing DST-safe Pitch schedule expansion. Field selection, month navigation, Today, accessible date/count labels, one expandable booking card, setup/archive states, stale response protection, responsive touch targets, and global light/dark theme tokens are covered.
- **Postcheck:** Pitch calendar route/service/date tests passed 10/10; stale-response and theme/mobile token checks passed 2/2; PostgreSQL owner authorization and real schedule/booking/block integration passed 1/1. Full unit suite passed 1,136/1,136 before the two additional test-only checks; workspace build/typecheck, architecture, DB validation, changed-file ESLint/Prettier passed.
- **Release boundary:** draft PR #501 targets #500, explicitly stacked on #499 → #498 → #497 → #496 → #495 → #494 → #493 → #492 → #491 → #490. No database migration, merge, or deployment.

## Task 17 execution ledger

- **Manual preflight:** the authorized `scripts/gatekeeper.py` equivalent was used because that agent-only script is not part of this HOOMA checkout. Verified current base `5e3fc3b` is Task 16 PR #501, open/draft/mergeable; PR #490 remains open/draft/mergeable and PR #491 is explicitly stacked on #490. Task 17 branch is isolated and based directly on #501.
- **Allowed scope:** Pitch public search query contract and repository filter, Pitch frontend search/detail availability, server quote and booking entry clients, page-local styles, focused tests and this checklist.
- **Forbidden scope:** Places booking ownership, synthetic availability or payment state, fabricated pricing, payment-method implementation without canonical Payments, production data changes, merges, deployments, unrelated formatting/refactoring.
- **Expected behavior:** URL query is the search source of truth and Back restores filters; public detail queries its exact Place id; only backend-available slots and rates render; quote is fetched from Pitch before free-reservation confirmation; the booking endpoint revalidates and requires authentication; returnTo preserves search filters and selected slot; positive-price reservation shows venue contact path while Payments is unavailable.
- **Postcheck:** focused search/detail/route tests passed 9/9, including exact Place filtering against isolated PostgreSQL after the 81-migration stack was applied; full unit suite passed 1,142/1,142. Workspace typecheck and build passed; Prisma validation, architecture, changed-file ESLint/Prettier, diff check, and security audit passed with zero vulnerabilities. Build retains the existing large-chunk advisory.
- **Payment dependency:** paid method selection and owner receipt confirmation remain in Tasks 12–13; Cash-only T−24h expiry remains in Task 14. The current Task 17 slice does not create payment state, methods or provider processing, and it does not treat a quote as a reservation.
- **Release boundary:** draft PR #502 targets #501, explicitly stacked on #500 → #499 → #498 → #497 → #496 → #495 → #494 → #493 → #492 → #491 → #490. No production migration, merge or deployment.
