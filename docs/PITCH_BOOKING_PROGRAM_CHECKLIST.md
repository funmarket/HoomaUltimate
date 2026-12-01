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
|  12 | Pitch manual payment options and booking receipt state    | Draft PR #503 open on `feat/pitch-manual-payment-state`, stacked on #502.                                               |
|  13 | Verified-owner receipt confirmation and notifications     | Draft PR #504 open on `feat/pitch-owner-payment-confirmation`, stacked on #503.                                         |
|  14 | Cash T−24h Worker expiry and race handling                | Draft PR #505 open on `feat/pitch-cash-expiry`, stacked on #504; full lifecycle acceptance remains pending.             |
|  15 | Booking detail and My Bookings read APIs                  | Draft PR #500 open on `feat/pitch-booking-read-api`, stacked on #499.                                                   |
|  16 | Pitch Owner Calendar                                      | Draft PR #501 open on `feat/pitch-owner-calendar`, stacked on #500.                                                     |
|  17 | Public availability and booking UI                        | Draft PR #502 on #501; Task 12/#503 adds Cash/phone booking and Task 13/#504 adds owner receipt confirmation.           |
|  18 | Booking Card routes and UI                                | Draft PR #506 open on `feat/pitch-booking-detail`, stacked on #505.                                                     |
|  19 | Owner phone reservation and block UI                      | Draft PR #507 updated with verified V6 range form, stacked on #506.                                                     |
|  20 | Availability Watch                                        | Draft PR #509 open on `feat/pitch-availability-watch`, stacked on #507; local Task 20 gates pass.                       |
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

## Task 20 verification record

- **Publication:** Draft PR #509 is open and targets `feat/pitch-owner-block-ui` (PR #507). PR #507 remains open and unchanged.
- **Behavior:** availability watches are scoped to a user, field, and exact interval; duplicate requests are idempotent. Watches create no booking hold. Expiry and notification batches are bounded; Outbox continuation prevents later watchers from being stranded. Slot release is rechecked against current active bookings and owner blocks under the resource lock.
- **Release sources:** Cash T−24h expiry and verified-owner cancellation of a dated field block publish transactional slot-release events. Manual Cash/payment-by-phone confirmation behavior remains owner controlled.
- **Evidence:** PostgreSQL integration 6/6; full unit suite 1,146/1,146; workspace typecheck, full build, architecture check, Prisma validation, clean 84-migration deploy, changed-file ESLint/Prettier, and `git diff --check` passed.
- **Release boundary:** draft PR only. No merge, production migration, or deployment was performed. GitHub CI is running at the time of this record.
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
- **Expected invariants at the Task 9 boundary:** quote amount is server-derived and re-resolved under the resource row lock; free bookings are atomic and idempotent; positive-price bookings return `PITCH_PAYMENTS_NOT_ENABLED` without a hold or row. Task 12 supersedes only that paid-booking boundary with owner-confirmed offline receipt state. Active bookings remain excluded from public availability; owner blocks, schedule edits, incompatible slot-size changes, and archival cannot invalidate an active booking; all writes share the PitchResource row lock and preserve independent-resource concurrency.
- **Postcheck:** 1,121/1,121 unit tests pass; all 19 Pitch PostgreSQL integration tests pass on a fresh disposable database after all 80 migrations; focused booking tests cover simultaneous reservations, half-open adjacent intervals, different-resource independence, duplicate retries/key reuse, audit history, price re-resolution/immutable snapshots, paid fail-closed behavior, booking-vs-block/schedule/archive/slot-size conflicts, and search exclusion. Full workspace typecheck and application builds pass; architecture, Prisma validation, changed-file ESLint/Prettier, and dependency audit pass (0 vulnerabilities).
- **Broader integration limitation:** the repository-wide integration command completed with 169 passed and 58 failures because this environment has no `REDIS_URL` and lacks configured media storage required by unrelated integration fixtures. The Pitch-specific integration group passed 19/19 against PostgreSQL.
- **Release boundary:** draft PR #497 stacked directly on #496; only the disposable local verification database was migrated. No production migration, merge, or deployment.

## Task 10 execution ledger

- **Preflight:** Task 9 is published as open draft PR #497; Task 10 is on a separate branch stacked on #497.
- **Policy boundary at the Task 10 implementation:** `resolvePitchCashBookingPolicy(now, startsAt)` was a pure Cash-specific seam describing an online confirmation deadline. ADR-069 supersedes the online-payment interpretation: the approved lifecycle uses offline Cash receipt, with automatic cancellation at exactly `startsAt - 24 elapsed hours`; payment by phone has no Cash deadline. Task 14 will replace/wire the seam accordingly. Invalid instants must still fail closed, and the policy remains independent of country, locale and timezone.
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

## Task 12 implementation ledger

- **Boundary:** Pitch booking rows store one selected offline arrangement (`CASH` or `PAY_BY_PHONE`) and the initial receipt state. Free bookings are `NOT_REQUIRED`; paid reservations begin `UNPAID`. No Payments domain, transaction, gateway or provider integration is introduced.
- **Integrity:** the migration fails closed if the prior schema contains a positive-price booking needing owner reconciliation, then adds a database check that prevents a methodless paid reservation and disallows payment state on free bookings. Existing resource row locking, overlap checks, idempotency and booking audit remain in place.
- **Interface:** the public Pitch search booking confirmation offers Cash or payment by phone only. It explains that payment happens directly with the venue owner. Customer and verified-owner booking projections expose the booking's method/status; no customer payment-confirmation command exists.
- **Postcheck:** focused public booking route/UI tests passed 5/5, including restoring the selected method through sign-in and rejecting customer-supplied `paymentStatus=PAID`. PostgreSQL booking creation/read/concurrency/calendar integration tests passed 4/4 after a clean local database applied all 82 migrations including the new receipt migration. The full unit suite passed 1,143/1,143; workspace typecheck and production build passed. Prisma validation, architecture, changed-file ESLint/Prettier and `git diff --check` passed.
- **Remaining release work:** Task 13 adds verified-owner receipt confirmation, its audit transition and customer notifications. Task 14 adds Cash-only T−24h expiry and confirmation/expiry arbitration. Do not mark Tasks 12–14 complete until their full lifecycle is verified.
- **Release boundary:** draft PR #503 targets #502. No production migration, merge or deployment.

## Task 13 implementation ledger

- **Boundary:** verified Place owners confirm offline Cash or payment-by-phone receipt for an active paid booking. Customers cannot self-confirm. No payment gateway, provider, transaction, or second Payments authority is added.
- **Concurrency and policy:** confirmation locks the canonical `PitchResource` row shared with booking creation and the Task 14 expiry worker. Cash confirmation is rejected at and after `startsAt - 24 elapsed hours`; payment by phone has no Cash deadline. Server projections advertise `MARK_PAID` only while the booking is eligible.
- **Audit and notification:** the Pitch transaction changes `UNPAID` to `PAID`, writes an owner-attributed audit record, and adds a typed outbox event. Worker delivery creates the customer notification with a unique dedupe key, so a retry cannot duplicate it.
- **Calendar and management:** the owner booking panel and expanded calendar card use the API-authorized action. Month/day calendar projections distinguish available, unpaid, paid, closed and blocked from persisted backend state; colors use global theme tokens (green, orange, red and grey).
- **Postcheck:** the full unit suite passed 1,143/1,143 and the full PostgreSQL/Redis integration suite passed 232/232 on a clean database after all 83 migrations. The focused Pitch PostgreSQL subset passed 5/5; it covers customer/unrelated-user denial, owner confirmation, audit, retry-safe notification, idempotent repeat, and the exact Cash cutoff. Workspace typecheck/build, Prisma validation, architecture check, changed-file ESLint/Prettier, and `git diff --check` passed.
- **Unrelated repository gates:** full `npm run lint` still reports the existing unchanged `apps/api/src/modules/platform-admin/application/platform-admin.authorizer.ts:3` empty-interface rule. Full `npm run format:check` reports 13 unchanged files: `apps/web/src/profile/profile.css`, `packages/frontend/src/athletes/useAthletesMembershipPages.ts`, `packages/ui/src/brand/generated/watch-ticket-part-00.ts` through `watch-ticket-part-06.ts`, `tests/athletes.integration.test.ts`, `tests/entity-lifecycle.integration.test.ts`, `tests/event-lifecycle-integrity.integration.test.ts`, and `tests/gamers-global-arena.integration.test.ts`. None were modified.
- **Release boundary:** draft PR #504 targets `feat/pitch-manual-payment-state` (#503) and is explicitly stacked on #503 → #502 → #501 → #500 → #499 → #498 → #497 → #496 → #495 → #494 → #493 → #492 → #491 → #490. Task 14 remains required; no production migration, merge, or deployment.

## Task 14 implementation ledger

- **Boundary:** the Worker cancels only active, unpaid Cash bookings at or after exactly `startsAt - 24 elapsed hours`. Payment-by-phone bookings have no Cash deadline and remain reserved until owner confirmation or another authorized cancellation. The retained `UNPAID` receipt state records that the owner never confirmed receipt; cancellation releases the active slot.
- **Shared policy and race handling:** the pure Pitch Cash expiry rule is shared through `@hooma/domain` by owner confirmation, owner-action projection, and the Worker. Both owner confirmation and expiry serialize on the same `PitchResource FOR UPDATE` lock, then reread current booking state. A concurrent confirmation/expiry therefore commits only one valid result: active/paid or cancelled/unpaid.
- **Audit and notification:** cancellation, system-attributed `PITCH_BOOKING_CASH_EXPIRED` audit history, and a typed Outbox event commit in one transaction. The Worker delivers the existing Pitch booking cancellation notification with a stable dedupe key, so retries do not duplicate it.
- **Worker behavior:** the expiry runs at startup and on the existing 60-second Worker interval, in bounded batches. It introduces no payment processor, new payment authority, schema migration, or production data operation.
- **Postcheck:** Cash cutoff/domain unit tests passed 3/3. The focused Pitch PostgreSQL integration passed 1/1 on the existing disposable database with all 83 migrations applied; it covers the exact cutoff, expiry idempotency, owner confirmation/expiry concurrency, phone-method exclusion, system audit, slot-release state, and retry-safe customer notification. Full unit suite passed 1,142/1,142. Workspace typecheck, API/Worker builds, architecture check, changed-file ESLint/Prettier, and `git diff --check` passed.
- **Release boundary:** draft PR #505 targets `feat/pitch-owner-payment-confirmation` (#504) and preserves its full stack through #490. Tasks 12–14 remain subject to complete release acceptance; no production migration, merge, or deployment.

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

## Task 18 implementation ledger

- **Boundary:** `/pitch/bookings` uses the existing customer history API; `/pitch/bookings/:bookingId` uses the server-authorized canonical detail endpoint. No new booking authority, schema, or payment model is introduced.
- **Customer surface:** My Bookings displays cursor-paged reservation cards linked to detail. Successful reservation confirmation links directly to the canonical card, and existing booking notifications resolve to the implemented detail route. Customer details remain absent from the customer projection, and customers see no payment receipt action.
- **Owner surface:** existing owner booking management and calendar cards link to the same canonical detail route. Only the owner projection's server-provided `MARK_PAID` action renders receipt confirmation; authorization remains enforced by the existing API. Venue local time, method-specific manual payment instructions, and the exact Cash T−24h policy are shown from real booking data.
- **Postcheck:** new My Bookings/detail UI tests passed 2/2, including customer privacy and owner-only receipt confirmation; existing Pitch public search and owner calendar component tests passed 2/2. Frontend typecheck, frontend/Web builds, architecture check, changed-file ESLint/Prettier and diff check passed. The full unit suite passed 1,143/1,144; the single failure was the unchanged Requests debounce test timing out while the Web production build ran concurrently. Its complete test file passed 14/14 when rerun alone. The first full unit run's lane-wrapper failure was fixed and the lane ownership regression test passes.
- **Release boundary:** draft PR #506 targets `feat/pitch-cash-expiry` (#505), preserving the complete stack through #490. No production migration, merge, or deployment.

## Task 19 implementation ledger

- **Boundary:** the owner calendar uses the existing Pitch schedule-block endpoints and audited owner authorization. A phone reservation creates a `PHONE_RESERVATION` block; it does not create a customer, PitchBooking, or payment state. Owners can remove blocks through the existing cancellation endpoint. Existing booking Cash/payment-by-phone receipts remain unpaid until verified-owner confirmation, as shown in the latest product-owner flow.
- **Fast form:** the V6 Task 19 range form selects a field, venue-local date, start/end, existing block reason, and optional private note. The free-slot action pre-fills the same form. Local times convert to ISO instants with IANA venue-zone rules; nonexistent and ambiguous DST times, invalid dates, and reversed ranges are rejected before the API call. The existing Task 6 resource lock and active-booking conflict check remain authoritative.
- **Availability refresh:** after a successful mutation the calendar reloads the selected resource's month and day from the server. Public availability is uncached and recalculated from canonical active schedule blocks on each search, so a newly created block is excluded on the next public availability read. No client-side availability state or fake booking/payment row is introduced.
- **Postcheck:** focused owner-calendar/API/time tests passed 6/6, including resource/date/range/reason/note submission, DST conversion/rejection, reversed-range rejection, no booking creation, and server calendar refresh. Full unit suite passed 1,146/1,146. Workspace typecheck, frontend and Web builds, architecture check, changed-file ESLint/Prettier, and `git diff --check` passed. Web build emitted the existing Zod comment and large-chunk advisories.
- **Release boundary:** draft PR #507 targets `feat/pitch-booking-detail` (#506), preserving the stack through #490. No schema migration, production operation, merge, or deployment.
