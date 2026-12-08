Warning: truncated output (original token count: 14375)
Total output lines: 321

# HOOMA — Durable Progress Ledger

Status: **HISTORICAL / NON-AUTHORITATIVE EVIDENCE**

This file retains durable implementation milestones and the product-owner-required Pitch 26-task checklist. The checklist records source implementation and unresolved release gates; it does not record mutable branch, pull-request, CI, deployment, or release status.

Canonical authority remains in `requirements.md`, `structure.md`, `docs/DECISIONS.md`, and `docs/CANONICAL_MODEL.md`. Working discipline remains in `AGENTS.md` and `docs/LIVING_BUILD_PLAN.md`.

Do not store current branch heads, pull-request state, commit SHAs, CI run IDs, deployment IDs, temporary candidates, sequencing gates, or “next task” roadmaps here. When a task depends on mutable repository/runtime state, inspect that state live.

---

## Durable implementation evidence and Pitch checklist

### Pitch architecture recovery

- Pitch presentation styles, contracts, API routes and booking persistence are divided into
  responsibility-owned modules while retaining their existing public entry points and behavior.
- One database-owned PitchResource row-lock helper is shared by API and Worker transactions.
  Places continues to own active verified-place-owner authorization, and its authority lock precedes
  the Pitch resource lock for owner receipt confirmation. Owner mutations apply the authorized
  Pitch capability predicate in the resource-lock query so a foreign resource ID cannot acquire an
  unrelated Pitch row lock.
- Pitch owns availability-watch qualification and lifecycle. Notifications owns only notification
  persistence/delivery through its narrow capability; the shared Worker continues to execute
  outbox work.
- Pure Cash deadline and rental/schedule policies are exported only through the explicit
  `@hooma/domain/pitch` boundary, not the generic domain root. Cash alone uses the exact 24 elapsed
  hour expiry; payment by phone remains exempt.
- Public booking attempts retain their account-scoped idempotency key and request facts across an
  uncertain retry, including after the slot disappears from availability. Stale booking responses
  are ignored, and owner-calendar reads are invalidated after successful mutations so they cannot
  overwrite the authoritative mutation refresh for the same view.
- Recovery regression evidence covers real PostgreSQL lock/booking/watch behavior, Places cleanup,
  Ride projections, Events/Play, Notifications, Pitch media, frontend races and theme/responsive
  source assertions. Global Payments integration and the unimplemented booking-completion/reviews
  lifecycle remain separate release requirements.
- The V5/V6 source history includes implementation for Tasks 1–22 and 24–25: provenance and owner
  operations; venue readiness; resources, schedules, blocks and rates; public availability and
  atomic bookings; the temporary Cash/payment-by-phone receipt and expiry path; booking reads,
  calendars, UI, Availability Watch, rebooking and Play handoff; shared visual behavior; and the
  market/locale seam. Source history and focused tests remain in Git; this record does not assert
  that stacked code is merged, deployed, or fully release-accepted.
- Task 23 remains blocked: Pitch has no authoritative booking-completion transition, so completed
  bookings and verified-booking reviews must not be fabricated or inferred from elapsed time.
  Task 26 is not complete until the recovery candidate passes its remaining gates and independent
  review.
- Deferred payment requirements remain explicit: A13 Cash-creation eligibility versus the T−24h
  deadline is unresolved; A14 temporary Pitch-local receipt authority awaits the separately approved
  Global Payments integration/migration; A15 reconciliation of Gear Up, Fundraising, Ride and other
  domains is outside this recovery; Global Payments PAY-0 through PAY-10, including Pitch's PAY-10
  integration, are not implemented here. A16 booking completion and review eligibility remain
  unresolved. Do not expand or remove the current temporary offline receipt path in this recovery.

### Pitch V5/V6 26-task source checklist

This is a source-implementation checklist, not evidence that the stacked changes are merged, live, or
release-accepted. Tasks 1–22 and 24–25 have implementations in the current stacked source history;
their release acceptance still depends on the candidate stack and its release gates. Task 23 is
blocked, and Task 26 remains incomplete.

|   # | Task                                                      | Source status                                                                                                                                                 |
| --: | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|   1 | Preserve Pitch submission provenance                      | Implemented in stacked source; release acceptance pending                                                                                                     |
|   2 | Separate Add Pitch orchestration from Places              | Implemented in stacked source; release acceptance pending                                                                                                     |
|   3 | Direct verified-owner operational updates                 | Implemented in stacked source; release acceptance pending                                                                                                     |
|   4 | Canonical venue country and timezone readiness            | Implemented in stacked source; release acceptance pending                                                                                                     |
|   5 | Pitch resource foundation                                 | Implemented in stacked source; release acceptance pending                                                                                                     |
|   6 | Recurring schedules and owner blocks                      | Implemented in stacked source; release acceptance pending                                                                                                     |
|   7 | Owner-controlled resource rates                           | Implemented in stacked source; release acceptance pending                                                                                                     |
|   8 | Bounded public availability search backend                | Implemented in stacked source; release acceptance pending                                                                                                     |
|   9 | Rental quotes and atomic payment-independent booking      | Implemented in stacked source; release acceptance pending                                                                                                     |
|  10 | Cash deadline policy seam                                 | Implemented in stacked source; release acceptance pending                                                                                                     |
|  11 | Booking notifications and deep links                      | Implemented in stacked source; release acceptance pending                                                                                                     |
|  12 | Pitch manual payment options and booking receipt state    | Implemented in stacked source; temporary Pitch receipt authority remains unresolved for final Payments reconciliation                                         |
|  13 | Verified-owner receipt confirmation and notifications     | Implemented in stacked source; temporary Pitch receipt authority remains unresolved for final Payments reconciliation                                         |
|  14 | Cash T−24h Worker expiry and race handling                | Implemented in stacked source; exact Cash policy and expiry tests pass, final Payments reconciliation remains unresolved                                      |
|  15 | Booking detail and My Bookings read APIs                  | Implemented in stacked source; release acceptance pending                                                                                                     |
|  16 | Pitch Owner Calendar                                      | Implemented in stacked source; release acceptance pending                                                                                                     |
|  17 | Public availability and booking UI                        | Implemented in stacked source; release acceptance pending                                                                                                     |
|  18 | Booking Card routes and UI                                | Implemented in stacked source; release acceptance pending                                                                                                     |
|  19 | Owner phone reservation and block UI                      | Implemented in stacked source; release acceptance pending                                                                                                     |
|  20 | Availability Watch                                        | Implemented in stacked source; release acceptance pending                                                                                                     |
|  21 | Rebook, Share, and Invite foundations                     | Implemented in stacked source; release acceptance pending                                                                                                     |
|  22 | Explicit confirmed-booking handoff to Play                | Implemented in stacked source; release acceptance pending                                                                                                     |
|  23 | Verified-booking review eligibility and reliability facts | Blocked until Pitch has an authoritative booking-completion transition                                                                                        |
|  24 | Pitch visuals across current themes                       | Public search shell rendered in Chromium at 320–430px, tablet and desktop in dark/light; authenticated flows, media and Telegram acceptance remain unverified |
|  25 | Market and locale expansion seam                          | Implemented in stacked source; release acceptance pending                                                                                                     |
|  26 | Final documentation, architecture, and verification gate  | Incomplete: independent source review and unresolved product lifecycle/Payments requirements remain                                                           |

### Pitch Correction V1 — 36-item acceptance tracker

This tracker records the product-policy correction requested after the historical V5/V6 plan. It
does not replace the 26-task historical checklist above. Statuses below refer to this source branch;
they do not assert merge, deployment, authenticated browser acceptance, Telegram visual acceptance,
or Product Owner release approval.

| Group                  | Item                                     | Current evidence and status                                                                                                                                                                                                                                                             |
| ---------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A — Ownership          | Canonical verified ownership projection  | IMPLEMENTED AND VERIFIED — active Places ownership drives the effective directory source.                                                                                                                                                                                               |
| A — Ownership          | By Owner transition                      | IMPLEMENTED AND VERIFIED — active verified ownership classifies the Pitch as By Owner.                                                                                                                                                                                                  |
| A — Ownership          | Directory and search consistency         | IMPLEMENTED AND VERIFIED — directory detail and availability search share the effective source.                                                                                                                                                                                         |
| A — Ownership          | Historical provenance preserved          | IMPLEMENTED AND VERIFIED — original origin and submitter remain unchanged; revocation falls back to origin.                                                                                                                                                                             |
| B — Claim              | Remove inappropriate claim prompt        | IMPLEMENTED AND VERIFIED — hidden for every viewer while active verified ownership exists.                                                                                                                                                                                              |
| B — Claim              | Guard direct claim UI entry              | IMPLEMENTED AND VERIFIED — `?claim=1` cannot reopen the form when a verified owner exists.                                                                                                                                                                                              |
| B — Claim              | Verify all viewer roles                  | IMPLEMENTED AND VERIFIED IN COMPONENT TESTS — anonymous, unrelated, and verified-owner presentation covered.                                                                                                                                                                            |
| C — Edit Pitch         | Original FanHub publisher editing        | IMPLEMENTED AND VERIFIED — Places-owned authorization and PostgreSQL regression cover eligibility.                                                                                                                                                                                      |
| C — Edit Pitch         | Original By Owner publisher editing      | IMPLEMENTED AND VERIFIED — approval does not remove publisher eligibility before owner claim.                                                                                                                                                                                           |
| C — Edit Pitch         | Verified-owner editing                   | IMPLEMENTED AND VERIFIED — active owner can edit listing metadata and Pitch summary.                                                                                                                                                                                                    |
| C — Edit Pitch         | Server authorization                     | IMPLEMENTED AND VERIFIED — Places boundary serializes edit and ownership claim decisions.                                                                                                                                                                                               |
| C — Edit Pitch         | Media preservation                       | IMPLEMENTED AND VERIFIED — listing edits preserve canonical gallery identity, order, and media lifecycle.                                                                                                                                                                               |
| D — Calendar design    | Customer calendar layout                 | VERIFIED — component; browser dark/light: month grid, day rates, reserve handoff.                                                                                                                                                                                                       |
| D — Calendar design    | Owner calendar layout                    | VERIFIED — hourly rate and full slot total; component/PostgreSQL tests pass.                                                                                                                                                                                                            |
| D — Calendar design    | Field selector and date navigation       | IMPLEMENTED AND VERIFIED IN COMPONENT TESTS — field and month selection drive public calendar reads.                                                                                                                                                                                    |
| D — Calendar design    | Theme and responsive consistency         | VERIFIED — 393px/295px Light views have no overflow; exact width matrix and Telegram review pending.                                                                                                                                                                                    |
| E — Real calendar data | Month availability                       | VERIFIED — canonical quote eligibility and conflict reads; 71 focused Pitch/Places PostgreSQL tests pass.                                                                                                                                                                 …5375 tokens truncated…reviews prefer confirmed coordinates; vehicle photos can be selected before creation and retried against the same Offer after upload failure.
- Ride detail background refresh preserves an authorized meeting-point editor and draft, while lifecycle changes invalidate stale private reads, saves and map responses. Public discovery and My Rides refresh preserve loaded cursor depth across pagination, and geocoding uses authenticated Ride POST bodies.
- Ride picker callbacks reject stale async selections without nested forms; geocoder unavailability is an explicit recoverable API error. Active Offer public detail/map/photo reads share departure eligibility, historical photo access is authenticated, and map-location status and coordinates come from one repeatable-read snapshot. Existing incomplete private-location pairs are retained by NOT VALID constraints while new writes enforce pair/range/label integrity.
- Ride supports Community-targeted Request projection without transferring RideRequest ownership to Communities or HOOMA NOW.
- Ride uses the shared Whistle engine through Ride-owned authorization rather than a separate chat/message store.
- Ride cash terms are advertised Ride terms; Ride does not become a payment processor merely because a record mentions cash.
- PR #544 adds one Ride-owned driver-response flow for Match Day Ride, HOOMA Places and Pick Me Up. Eligible drivers offer a lift; the Request owner accepts or declines. Acceptance saves one selected driver, rejects competing pending responses and marks the Request MATCHED in one transaction. Ordinary Requests retain manual matching. The Request detail and My Rides show saved journey direction and response outcomes without exposing private pickup details. The owner list uses cursor pagination and keeps loaded pages across refreshes. My Rides links an open Community Request only through an authorized Community context and keeps saved history visible if no link is available. Temporary Request read failures keep independently available public detail, withhold unconfirmed private detail and owner controls, and offer Retry.
- Offer Seats and On My Way keep the existing Offer and participation backend. The shared Offer detail wires passenger Cancel and driver Remove to the existing cancellation action and distinguishes sign-in, a temporary protected-read failure, and a closed or full Offer. No separate Offer or Telegram implementation was added.
- PR #544 code candidate `27abda5a` passed GitHub CI on disposable PostgreSQL: migration and status checks, build, 1,468 unit/component tests and 258 integration tests, including competing acceptance and Community membership revocation. The new owner cursor and Community history-link queries have database-double coverage; those queries have not been checked against real PostgreSQL. The five signed-in browser journeys, mobile widths and Telegram WebView session handoff have not been verified. The PR is a draft; this is not a deployment or release approval.
- The existing Worker still expires both OPEN and MATCHED Requests. Private pickup stays private. Driver withdrawal, accepted-driver cancellation/reopening, and changes to Community eligibility are outside this PR.

### Gamers

- Gamers owns a persisted game catalog, game-specific GamerProfile records, discovery, challenge lifecycle and accepted global Arena projection.
- Direct Gamer Whistle uses the shared Whistle engine through server-derived Gamer pair authorization.
- EA SPORTS FC Mobile has a bounded match-session/result-verification bridge over accepted Gamer challenges.
- HOOMA does not claim to observe external gameplay that it does not actually receive.
- Future Gamer ranking or Squad behavior must not be reported as implemented unless current source proves it.

### Whistle

- HOOMA has one shared Whistle engine.
- Current shared invariants include the bounded grapheme limit, global UTC-day send quota, next-UTC-midnight expiry, Redis-only body storage and PostgreSQL metadata only.
- Product domains authorize their own supported Whistle contexts; no domain may create a parallel durable chat merely to reuse Whistle presentation.

### Storage and persistence

- PostgreSQL is durable business truth.
- Redis/Valkey is used only for explicitly transient/disposable state.
- Managed media bytes live in S3-compatible object storage while owning domains retain their business metadata/authorization.
- Step 13/B1 adds the bounded PageBanner backend foundation: eleven approved page-top placements, Admin-only placement/slide lifecycle with canonical AuditWriter ownership, signed public reads, `PAGE_BANNER_STANDARD` object variants, and durable outbox/Worker reconciliation and cleanup. The shared public runtime is adopted by all eleven canonical page-top roots; initial artwork and runtime deployment remain separate concerns.
- Platform Admin PageBanner control-room management uses the shared Web Admin shell and frontend API seam to manage the eleven placements and up to three ordered slides per placement, including enablement, metadata, destinations, artwork upload/replacement, reorder and deletion. Public rendering, initial artwork and runtime deployment remain separate concerns.
- Global Media Step 18 (`ADM0` reasoned media moderation through canonical owners) is **CLOSED by Product Owner acceptance**. The first bounded PageBanner adapter extends the existing Admin slide-deletion action with a required trimmed reason (maximum 1,000 characters), stored in the existing deletion audit metadata atomically with the owner's reference deletion and cleanup Outbox event. Bashir reports that he inspected the remaining Places, Gear Up Product, Requests, and Ride owner flows and confirmed they work as intended; no additional implementation was required for acceptance. This is owner inspection evidence, not a claim that each flow was introduced by a dedicated PR or independently re-tested in this closure turn. No global moderation queue or storage-ownership change is introduced.
- Public PageBanner metadata reads retain their 15-second freshness and per-placement request deduplication within the stable frontend API instance. The public artwork version follows the owning media identity; fresh metadata may reuse the original still-valid signed URL for unchanged artwork without extending its expiry. One serial session pass prepares the remaining canonical placements only after the active mounted banner has decoded and reached a visible frame, or has terminally settled empty, disabled or failed. New active ownership pauses subsequent background metadata and queued-image starts; stale owners cannot resume the queue. Already-started work may finish, and active navigation preparation remains independent of the single background first-image slot. Routes without a mounted banner do not trigger unrelated preparation. Image resources are bounded to one selected first frame per placement; failures, invalidation, cancellation and expiry discard unusable resources without a polling loop. Home is eagerly imported, exact canonical roots resolve their PageBanner placement, and standard Home Gateway clicks use SPA navigation with the existing placement prefetch path. A fresh synchronous metadata peek can reuse a retained decoded image on the first route-switch render only while current eligibility and the selected URL still match; all other image presentation remains decode-gated. Browser performance acceptance requires separate measured evidence; source and unit checks do not establish a live timing improvement.
- PageBanner versioned delivery uses a domain-owned API byte route and the existing storage port, immutable success caching and content ETags. Metadata and errors are not HTTP-cached; the frontend distinguishes immutable resources from expiring signed descriptors. Regression coverage includes canonical Admin replacement/disable/delete, current-reference checks, reference-safe cleanup and persistent browser-cache reuse. This is a delivery refinement; cold-entry layout and metadata latency remain separate.
- A dedicated PageBanner browser comparison harness builds both pull-request revisions and exercises the compiled app with identical versioned immutable WebP fixtures and an explicitly shared artwork-bandwidth budget. It records cold entry, in-app navigation, metadata-expired revisits, layout-shift observations, required phone widths and replacement/disable metadata behavior. The comparison retains raw request/decode/visible-frame observations and byte counts. These fixtures do not certify live backend, Admin authorization or Telegram performance.
- Existing Place gallery mutations serialize per canonical Place through transaction-held PostgreSQL row locks. Deterministic independent-connection regressions cover capacity, quota errors, add/delete/reorder races, stale membership, prepared-upload intent rollback, legacy galleries, cover ordering and independent Places; existing ownership and durable cleanup regressions remain applicable.
- Place metadata saves preserve canonical gallery identities, URLs and order; legacy gallery fields are rejected by the metadata contract. Edit Place and Pitch management use the same Places-owned media controls and existing narrower media permissions. Initial four-URL Place suggestion remains separate.
- Managed Place object cleanup is Places-owned and durable through the existing Outbox/Worker lifecycle. Pre-upload intent and transactionally fenced publication protect attachment; gallery deletion commits cleanup intent atomically. PostgreSQL regressions cover interrupted API execution, Worker restart, controlled storage failure/retry, terminal failure, invalid keys, reference protection and E1A gallery preservation.
- Place/Pitch photo replacement is a Places-owned one-for-one transaction: each replacement uses a new image identity, retains its prior sort/cover slot and preserves caller quota; old managed bytes retire through existing Outbox with stale selection rejected and refreshed in the shared Place/Pitch manager.
- Place managed uploads now use shared `PHOTO_STANDARD` master-only processing and typed configured-scope `PLACE_PHOTO` keys. Nullable internal `PlaceImage.objectKey` preserves the exact new key without changing public DTOs; historical rows retain legacy delivery/cleanup fallback with no backfill. The existing Places-owned preparation, gallery transaction, signed delivery and Outbox/Worker lifecycle now validate exact intent keys, configured scope, Place/image identity, master variant and current references.
- Gear Up Product owns its managed and external Product images separately from the Places-owned Gear Up Store gallery. New uploads use shared `PHOTO_STANDARD` master-only processing and typed scoped `GEAR_UP_PRODUCT` keys. Legacy keys retain signed reads and reference-safe Outbox/Worker cleanup without backfill. Existing authorization, visibility, configured limit, ordering, and external-URL behavior remain Gear Up-owned.
- Place and Pitch detail share a deferred MapLibre renderer for canonical Place coordinates on OpenStreetMap raster tiles. The explicit `.osm-map-canvas` height owns sizing; the MapLibre root does not override it with a percentage height. Google “View on map” links remain available; missing coordinates and map failures are explicit. The map is placed after Place Watch events and before Place management, and below Pitch’s Contact venue actions.
- Ride offer detail may use the same renderer through a Ride-owned public map-location projection. Only approved canonical Place coordinates (including a linked Event Place) are returned, outside the ordinary public offer projection. Custom labels are not geocoded; missing locations and render failures retain the existing map-preview image, and exact meeting-point coordinates remain protected.
- Athletes Calendar event photos use shared `PHOTO_STANDARD` master-only processing and typed scoped `ATHLETES_CALENDAR` keys. New writes fail closed when storage does not preserve the planned key; legacy and typed keys retain private signed reads and reference-safe Outbox/Worker cleanup without backfill. Existing Founder/member authorization, one-photo-or-external-URL behavior, private Calendar/RSVP lifecycle and Event/Watch separation remain Athletes-owned.
- Durable schema changes use committed migrations; production `prisma db push` is not a migration strategy.
- Durable asynchronous side effects use the established outbox/Worker pattern where required.

### Payments boundary

- There is no current live Payments domain; documentation must not invent active rails, providers, rollout plans, or settlement behavior.
- The retained historical Payments design names `CASH | TELEGRAM_STARS` as initial rails unless a later explicit Payments decision changes them.
- FundMe's target Cash/Crypto contribution coordination is Fundraising-owned and does not make Crypto a Payments rail or authorize card/provider checkout.

---

## Evidence discipline

A durable milestone belongs here only when it remains useful after branch heads, pull requests, CI runs and deployments change.

For present-tense questions such as “what is open?”, “what is deployed?”, “what is the current head?”, or “what should merge next?”, inspect the live repository/runtime instead of reading this ledger.

For behavior claims, trace the current owning source, contracts, migrations, tests and runtime evidence as appropriate. If the current implementation contradicts this ledger, the live implementation proves what exists and this ledger must be corrected without inventing replacement behavior.

## Private recipient inbox responses

Notification list and read responses now explicitly use `Cache-Control: private, no-store`.
The read mutation applies the same recipient/context/recovery-expiry predicate as the inbox,
including at the database write. Unknown, foreign, hidden-context and expired recovery IDs share
one not-found response. Accessible repeated reads preserve the original timestamp, and expired
sanction metadata remains visible under the existing policy. No schema, producer audience,
Ride mechanics or external notification delivery changed.

The existing recovery HTTP integration file now verifies two isolated accounts, canonical
Web/Telegram identity parity, cache headers on success and not-found responses, ignored forged
recipient inputs, persistent read state and unchanged hidden rows. These cases and the existing
booking notification integration passed against disposable PostgreSQL and Redis. Existing bell
and unread-count regression checks, API typecheck and architecture checks passed.

Real HTTP Whistle creation between the isolated accounts also delivered only to the recipient
in both authenticated transports, without exposing the message body. Browser rendering remains
unverified: Chromium startup was denied by the execution environment socket policy.

## Global Notifications N02 — draft implementation

**N02 implementation correction evidence**

- [x] The existing shell keys the notification control by canonical `me.id`; the component's established props and filename remain unchanged.
- [x] Opening the bell requests a fresh list through the existing in-flight coalescer.
- [x] Manual refresh, the 30-second poll and visible-tab refresh coalesce to one list request at a time.
- [x] The server unread total stays authoritative. A stale list started before a successful read is discarded and retried; confirmed read state prevents repeated requests and repeated local decrements.
- [x] Repeated mark-read and password-recovery actions coalesce while pending and remain deduplicated after success.
- [x] Account changes remount the bell. Pending list, mark-read and recovery completions from the old account cannot update the new bell; a stale read cannot navigate.
- [x] Every successful recovery read invalidates older lists independently of unread decrement; already-read recovery regression preserves the server total.
- [x] Captured account generation is rechecked immediately before navigation after awaiting mark-read.
- [x] Disabled refresh control follows HOOMA theme colors, the standard 14px control radius and a 48×48px minimum touch target, with no whole-control opacity reduction.
- [x] Focused notification component tests: **15/15 passed** locally, covering open refresh, stale-list/read races, duplicate actions and account-switch races.
- [x] Web typecheck, changed-source ESLint, Prettier and architecture check passed locally.
- Exact-head CI is the release gate for the current PR head; review/clearance, merge and deployment remain pending. This PR remains draft and unmerged.
- N01 browser and physical Telegram acceptance remain outstanding. N02 adds no recovery-code lifetime/presentation changes, API additions, new notification mechanisms, Maps changes, or Drive/Pitch mechanics changes.

## Global Notifications N03 — private recovery presentation

- [x] Canonical UserNotificationControl retains its existing interface and Identity endpoint; no second notification mechanism.
- [x] At most one plaintext code is held in ephemeral component state; display checks the server expiry.
- [x] Close, document hide, page hide, leaving Telegram runtime and expiry clear plaintext. Existing keyed account changes/unmount discard state.
- [x] Pending recovery results cannot restore a closed display; successful reads still invalidate stale lists and reconcile unread state.
- [x] Clearing plaintext preserves existing request deduplication; reopening does not silently generate a replacement code.
- [x] Recovery error presentation uses generic non-secret copy.
- Browser/phone rendering and physical Telegram acceptance remain outstanding. Component coverage is not runtime acceptance. Exact-head CI, review, guarded merge and deployment verification remain release gates.
- Identity issuance/TTL/single-use semantics, Maps and Drive/Pitch mechanics are outside this packet.
