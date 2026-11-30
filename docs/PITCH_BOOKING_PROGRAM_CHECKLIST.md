# Pitch Booking Program — 26 Task Checklist

This is the execution tracker for the approved V5/V6 Pitch Booking Program. The source of product requirements remains the current requirements and decision documents plus the approved V6 plan. Draft PRs are not merged functionality; do not represent them as live.

|   # | Task                                                      | Status / evidence                                                                                                    |
| --: | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
|   1 | Preserve Pitch submission provenance                      | Complete — five focused PostgreSQL lifecycle tests pass for OWNER, FANHUB, duplicates, and approved-owner revisions. |
|   2 | Separate Add Pitch orchestration from Places              | Draft PR #490 open; preserve its stack position.                                                                     |
|   3 | Direct verified-owner operational updates                 | Draft PR #491 open, stacked on #490.                                                                                 |
|   4 | Canonical venue country and timezone readiness            | Draft PR #492 open, stacked on #491.                                                                                 |
|   5 | Pitch resource foundation                                 | Draft PR #493 open, stacked on #492.                                                                                 |
|   6 | Recurring schedules and owner blocks                      | Draft PR #494 open, stacked on #493; clean migration order verified and fixed.                                       |
|   7 | Owner-controlled resource rates                           | Verified on `feat/pitch-resource-rates`; draft PR publication is in progress, stacked on #494.                       |
|   8 | Bounded public availability search backend                | Next independent packet after Task 7 publication.                                                                    |
|   9 | Rental quotes and atomic payment-independent booking      | Not started; depends on resources, schedules, rates, and availability.                                               |
|  10 | Cash deadline policy seam                                 | Not started; keep payment facts out until canonical Payments integration is available.                               |
|  11 | Booking notifications and deep links                      | Not started; use Notifications ownership.                                                                            |
|  12 | Pitch payment configuration against canonical Payments    | Not started; PITCH-B gate requires canonical Payments source and explicit reconciliation.                            |
|  13 | Paid booking orchestration and payment notifications      | Not started; depends on Task 12 and canonical Payments.                                                              |
|  14 | Worker payment reminders and auto-cancellation            | Not started; depends on payment deadline and booking lifecycle; reuse Outbox/Worker.                                 |
|  15 | Booking detail and My Bookings read APIs                  | Not started; depends on booking lifecycle.                                                                           |
|  16 | Pitch Owner Calendar                                      | Not started; Pitch-owned data and authorization, Athletes appearance only.                                           |
|  17 | Public availability and booking UI                        | Not started; must render backend-derived availability and quotes.                                                    |
|  18 | Booking Card routes and UI                                | Not started; backend lifecycle and privacy projection first.                                                         |
|  19 | Owner phone reservation and block UI                      | Not started; build on the real owner block/booking boundaries.                                                       |
|  20 | Availability Watch                                        | Not started; depends on real slot and notification sources.                                                          |
|  21 | Rebook, Share, and Invite foundations                     | Not started; each action must preserve booking ownership and privacy.                                                |
|  22 | Explicit confirmed-booking handoff to Play                | Not started; only on user action and through existing narrow domain capabilities.                                    |
|  23 | Verified-booking review eligibility and reliability facts | Not started; requires completed, real bookings.                                                                      |
|  24 | Pitch visuals across current themes                       | Not started; follow the approved Athletes-style calendar status colors and global tokens.                            |
|  25 | Market and locale expansion seam                          | Not started; preserve IANA venue time and supported currency boundaries.                                             |
|  26 | Final documentation, architecture, and verification gate  | Not started; final source/DB/test audit after all dependencies close.                                                |

## Task 7 execution ledger

- **Preflight:** source baseline was Task 6 commit `e2aa9c7`; its open stacked PR #494 had a schedule migration timestamp earlier than the Task 5 resource migration. That defect was corrected in #494 as `55d8e47` and validated on an empty disposable PostgreSQL database before continuing.
- **Allowed scope:** Pitch rate contracts, persistence and migration; Pitch rate application and infrastructure; Pitch route/container registration; owner rate editor; public Pitch starting-rate projection; focused tests.
- **Forbidden scope:** Places pricing or booking ownership, payment execution/state, production DB changes, merging, deployment, unrelated refactoring, or synthetic rates.
- **Expected invariants:** no price backfill; unset resource rates remain nullable until a verified owner sets real values; rate/currency are paired; peak windows do not overlap per resource and weekday; owner changes are serialized and audited; admins may read but not write; public prices are derived from active resources/rates; legacy Pitch remains visible when no resource exists.
- **Postcheck:** disposable clean DB has applied the 79-migration stack through Task 7, with resource, schedule-block, and resource-rate migrations in dependency order. Owner-rate PostgreSQL integration: 1/1 passed; focused route, boundary, and ticket tests: 9/9 passed; full unit suite: 1,112/1,112 passed; API/web typecheck, package/app build, architecture, DB validation, changed-file ESLint/Prettier, and security audit (0 vulnerabilities) passed. Full repo ESLint and Prettier remain blocked only by the previously observed unrelated baseline files.
- **Release boundary:** draft PR only. No merge, production migration, or deployment is authorized by this packet.
