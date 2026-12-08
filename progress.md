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
| E — Real calendar data | Month availability                       | VERIFIED — canonical quote eligibility and conflict reads; 71 focused Pitch/Places PostgreSQL tests pass.                                                                                                                                                                               |
| E — Real calendar data | Selected-day schedule                    | VERIFIED — privacy-safe day states and slot projection; component/PostgreSQL tests pass.                                                                                                                                                                                                |
| E — Real calendar data | Actual prices and currency               | VERIFIED — canonical rate/quote policies supply hourly and full-slot prices; component/PostgreSQL tests pass.                                                                                                                                                                           |
| E — Real calendar data | Public privacy                           | VERIFIED — public DTO omits booking/customer/payment/block details; privacy tests pass.                                                                                                                                                                                                 |
| E — Real calendar data | Read consistency                         | VERIFIED — resource-scoped search and quote eligibility; focused PostgreSQL tests pass.                                                                                                                                                                                                 |
| F — Customer booking   | Slot selection                           | IMPLEMENTED AND VERIFIED IN COMPONENT TESTS — selected available slot opens the canonical `/pitch` context.                                                                                                                                                                             |
| F — Customer booking   | Authoritative quote                      | EXISTING AND VERIFIED — quote and booking remain owned by existing server-side Pitch flow.                                                                                                                                                                                              |
| F — Customer booking   | Cash/phone confirmation                  | EXISTING AND VERIFIED — current explicit confirmation and payment-choice mechanics are unchanged.                                                                                                                                                                                       |
| F — Customer booking   | Idempotency and recovery                 | EXISTING AND VERIFIED — booking-attempt key, quote acceptance, and uncertain retry remain on the existing flow.                                                                                                                                                                         |
| F — Customer booking   | Calendar refresh                         | VERIFIED — browser handoff preserves selected slot and fresh quote; authenticated confirmation pending.                                                                                                                                                                                 |
| G — Owner operations   | Available-slot pricing                   | VERIFIED — resource hourly rate and full total; component/PostgreSQL tests pass.                                                                                                                                                                                                        |
| G — Owner operations   | Paid/unpaid presentation                 | EXISTING AND VERIFIED — existing owner calendar projects backend payment state.                                                                                                                                                                                                         |
| G — Owner operations   | Booking details                          | EXISTING AND VERIFIED — authorized owner booking cards remain in the existing calendar.                                                                                                                                                                                                 |
| G — Owner operations   | Existing blocks and payment confirmation | EXISTING AND VERIFIED — current block and receipt actions are preserved.                                                                                                                                                                                                                |
| G — Owner operations   | Phone reservations without pricing setup | VERIFIED IN COMPONENT TESTS — blocks need only an approved Pitch, an active field and a venue time zone.                                                                                                                                                                                |
| G — Owner operations   | Setup checklist (`setupMissing`)         | VERIFIED — additive Pitch-owned field; component, service and PostgreSQL tests pass; browser widths pending.                                                                                                                                                                            |
| G — Owner operations   | Weekly opening-hours editor              | VERIFIED — existing schedule API; component tests, real PostgreSQL save/readback (overnight split, 28-window cap, shrink, clear, rejected save keeps saved hours) and browser save → reopen → checklist refresh at 320–430 px; controls are 38 px (backlog: Pitch form-control sizing). |
| G — Owner operations   | Pricing consolidation (P4)               | VERIFIED — venue-wide rate editor removed from Manage; public price derived from field pricing; legacy column retained; component, source and PostgreSQL tests pass; browser pending.                                                                                                   |
| H — Final acceptance   | Independent review                       | PENDING — independent source review of the complete correction branch.                                                                                                                                                                                                                  |
| H — Final acceptance   | PostgreSQL regressions                   | PASS — 71 focused Pitch/Places tests; protected Ride/Drive suites not run.                                                                                                                                                                                                              |
| H — Final acceptance   | Full CI                                  | PENDING — prior CI #3397 tested `f5ee911a758f9a7a49eba758105aff3112991e64`, not this correction source.                                                                                                                                                                                 |
| H — Final acceptance   | Authenticated browser verification       | PENDING — no live authenticated browser journey has been completed.                                                                                                                                                                                                                     |
| H — Final acceptance   | Web and Telegram                         | Web dark/light observed; 393px no overflow. Exact widths, authenticated journeys, Telegram visual review pending.                                                                                                                                                                       |
| H — Final acceptance   | Product Owner approval                   | PENDING — required before merge or deployment.                                                                                                                                                                                                                                          |

### Home and navigation

- Permanent bottom navigation is `Home | Play | Watch | HOOMA | Athletes`.
- Home exposes the six source-backed gateways `HOOMA | Teams | Pitch | Places | Ride | Requests`.
- Pitch remains an independent `/pitch` product even though Athletes owns the fifth permanent navigation slot.
- Gamers remains an independent `/gamers` route family and is not a Home gateway.
- FundMe and Donations are represented inside the Help/Requests navigation family rather than as Home gateways.

### Identity and authentication

- HOOMA uses one canonical User with separate Web and Telegram authentication transports.
- Web passwords use Argon2id.
- WebSession activity remains Identity-owned and is not generic online/offline presence.
- Telegram-backed Web password recovery remains Identity-owned and does not create a second user/account authority.
- Server-side authorization is authoritative; UI visibility is never the security boundary.
- Identity owns managed profile avatars and existing external photo URLs. Managed avatar uploads use shared master-only WebP processing, scoped object keys, pre-PUT Outbox reconciliation, and reference-checked Worker cleanup on replacement or removal.

### Communities, Teams and Play

- HOOMA Community creation remains Communities-owned.
- Communities-owned Community identity media supports one independently selected logo and one banner: existing external HTTP(S) URL references remain unchanged, while new managed JPEG/PNG/WebP uploads use shared `PHOTO_STANDARD` master-only WebP processing and typed `COMMUNITY_LOGO` / `COMMUNITY_BANNER` object keys.
- Managed Community image writes prepare durable Community-owned Outbox reconciliation before PUT, adopt exact planned keys transactionally, and schedule old managed-object cleanup on replacement/removal through the existing Worker with reference protection. Community creator/Platform Admin authorization and membership, privacy, join, Coach, archive, list/detail and navigation behavior remain under their existing owners.
- Community create/edit forms support separate URL, upload and empty selections for logo and banner; managed images use the Community-owned public delivery route, and existing external URL rows require no backfill or ingestion.

- Team creation remains Teams-owned; authenticated users may create independent Teams, or optionally link one canonical HOOMA Community when they are active Founder/Coach. Standalone Team management uses direct Team responsibilities, and Team roster membership does not depend on Community membership.
- Team create/edit preserves external badge/banner URL compatibility and now also accepts direct JPEG/PNG/WebP uploads. Teams owns the managed descriptors, typed `TEAM_BADGE` / `TEAM_BANNER` object keys, public delivery routes, and Outbox/Worker replacement cleanup.
- Teams owns its roster, lineup/published-lineup, player-offer, Team challenge and TeamGame lifecycles.
- Current Team challenge creation/acceptance does not contain a separate five-active-player plus published-lineup readiness gate. Such a rule must not be inferred from old documentation.
- Play remains responsible for its own discovery/orchestration while Teams and Events retain their owning-domain lifecycle truth.

### Athletes

- Athletes is an independent HOOMA-connected domain with its own community, membership and join-request lifecycle.
- Athletes has member-authorized Whistle integration through the shared Whistle engine.
- Athletes owns a private Founder-curated Photo Board with durable metadata and object-storage image bytes.
- Shared PHOTO_STANDARD processing, key planning and writing support explicit domain-selected variants with full-set defaults and complete pre-write output validation. Athletes Photo Board selects master only, avoiding discarded card/thumb encodes while preserving its existing persistence, delivery and cleanup lifecycle; PageBanner processing is unchanged.
- Athletes owns its private Calendar and Calendar RSVP lifecycle independently from generic Event RSVP.
- Athletes member presentation may project Identity-owned WebSession last-seen data without creating real-time presence or a second profile model.
- Athletes Requests is a projection of canonical Requests data, not separate Requests persistence.

### Requests / Help

- Requests is implemented as one canonical `HelpRequest` domain.
- Request Type is exactly `SPORT | COMMUNITY`; standalone “All Requests” is an unfiltered presentation/query state, not a third type.
- Requests has server-backed text search, taxonomy/filtering, current REQUESTS/PLAY/ATHLETES projections, create/detail/lifecycle presentation, requester identity projection, Request media, and private response coordination.
- A PostgreSQL integration test exercises Requests media preparation, canonical replacement and deletion with the real Prisma repository and Outbox Worker, including referenced-object protection, abandoned-upload recovery, and legacy-key rejection using controlled object storage.
- Request uploads use shared `PHOTO_STANDARD` master-only processing and typed `REQUEST_PHOTO` keys. The existing one-image metadata record, validated external URL option, private delivery, owner authorization, and preparation/replacement Outbox lifecycle remain Requests-owned; the Worker supports legacy keys and checks typed-key scope, identity, and current references before cleanup.
- Optional precise `fullAddress` is persisted but not exposed through current public/member Request read DTOs.
- Donations now owns independent `DonationOffer`, `DonationClaim` and ordered `DonationImage` persistence, public/member APIs, taxonomy-backed free-item creation/discovery, private claim transitions, concurrent stock reservation, protected pickup access and four-photo storage/delivery/cleanup. Its responsive frontend provides offer creation, search/filter, detail, claim and photo management.
- FundMe is implemented as an independent Fundraising domain with campaign discovery/detail, publisher and audience authorization, Cash/Crypto intents, manager confirmation/void audit events, confirmed-only derived totals, organizer updates, one managed cover and deadline expiry. It does not process or hold funds; budget-item planning remains future scope.
- Fundraising has a real PostgreSQL repository integration test for concurrent same-key idempotency, serialized duplicate confirmation and confirmation/void races, immutable event history/reasons, and totals/supporter counts that include confirmed contributions only.

### Watch

- Watch location filters retain accessible names when phone captions are hidden and give the native select controls the shared minimum touch height. Existing filtering, category selection and navigation remain Watch-owned.
- Watch Cultural Events own one optional poster separately from canonical Place photos and the `WATCH_TOP` PageBanner. Existing external URLs remain compatible; new managed uploads use `PHOTO_STANDARD` master-only WebP processing, typed scoped `WATCH_MEDIA` keys, exact pre-PUT Outbox intent, transactional adoption and reference-safe Worker cleanup. Match team-logo URLs remain a separate `WatchEventDetails` owner packet.

### Ride

- Ride address search/reverse lookup uses a Ride-owned OpenStreetMap-compatible Nominatim adapter with a HOOMA User-Agent, shared Redis request pacing and SHA-256-keyed result caching. Ride map presentation uses the shared MapLibre/OpenStreetMap renderer; private meeting-point coordinates arrive through the authorized no-store Ride read, while server-rendered SVG previews are explicitly schematic fallbacks. No alternate static map provider configuration or implementation remains in the Ride composition.
- Map/GPS coordinate confirmation is independent of reverse geocoding. Custom destination descriptions are preserved, private points accept explicit descriptions with existing limits, and moved private points require a fresh description. Address search and GPS remain usable without MapLibre initialization. Ride provider failures expose only bounded, sanitized diagnostic categories; authentication handling and existing private persistence/authorization boundaries are retained.

- Ride vehicle-photo uploads use shared validation-only decoding before storage, enforcing actual format, declared MIME, byte and decoded-pixel limits while preserving original bytes, EXIF metadata, one-photo ownership, legacy reads and the existing replacement/cleanup lifecycle.
- Ride vehicle-photo writes now persist exact-key reconciliation intent before PUT; adoption, replacement cleanup and deletion cleanup use the existing Ride repository and Outbox transaction boundary. The Worker validates the full legacy key identity and preserves current references before physical deletion.

- Ride has domain-owned offers, requests, participation, compensation terms, destination/reference policy, private meeting-point handling and vehicle-photo metadata.
- Ride lifecycle now distinguishes scheduled cutoff from explicit departure/completion, expires due Offers and Requests through the existing Worker with immediate query filtering, reconciles participations atomically, and retains closed records for authorized history. Public discovery refreshes at the earliest visible cutoff; private location coordinates are persisted as validated pairs and remain behind owner/participation authorization.
- Accepted-seat private coordination: each accepted participation has its own private Whistle conversation (`RIDE_PARTICIPATION` context, additive enum migration) shown to the driver and that passenger, authorized by Ride through the same liveness rule as the meeting point. The Worker no longer expires Offers that carry an accepted seat at `departureAt` (selection-query exclusion, so they cannot fill the oldest-100 batch; pending requests are closed); the driver can confirm departure or cancel after pickup time only while an accepted seat exists, and completion or cancellation closes access. Verified on real PostgreSQL (booking closure, retained access, completion/cancellation closure, 101-Offer batch) and in a two-account browser run; phone-width and Telegram checks, the pickup-origin read after pickup time and hosted behavior remain unverified.
- Request-side private coordination (Pick Me Up, Match Day, HOOMA Places): one shared `RideCoordinationCard` (header, status, pickup/requested time, counterpart, authorized meeting-point section, Maps-owned optional route section, lifecycle controls, private Whistle) now serves Offer Seats and Pick Me Up for both roles. A live Request selection (response `ACCEPTED` + Request `MATCHED`) has a `RIDE_REQUEST_RESPONSE` Whistle context (additive enum migration) for the owner and selected driver; the Worker no longer expires it at `expiresAt`, the owner can still Fulfill or Cancel it, and the driver reopens the card from My Rides (server `detailHref` + `selectionLive` on the response state). The Request-side card is labelled from the existing `rideDirectionLabel` ("Ride request" where the Request is unavailable), and the selected driver's response state carries the saved `requestedDepartureAt` only while the selection is live. Route metrics (road distance, driving time, ETA, View journey) are a reserved slot owned by the Global Maps layer and render nothing until genuine data exists. Verified on real PostgreSQL, the real API and a two-account browser run at 320/360/430 px; Telegram and hosted behaviour are not verified.
- Drive DR-07-C4: Community Request access now has one Ride-owned rule (`ride-community-audience.ts`) used by the Community feed and detail, the Community interaction read, Whistle access, driver responses and the driver's Community detail link. Whistle and driver responses previously accepted a viewer and requester who shared no single targeted Community (viewer in A, requester remaining only in B); they now require one shared active targeted Community, matching the feed and documented policy. Access is narrowed, never widened; the superseded duplicate predicates and the duplicated active-membership queries are removed. Real-PostgreSQL coverage extends the existing Community audience integration file (shared Community, requester withdrawal, viewer withdrawal, archived Community, expiry, unrelated account).
- Drive DR-07-C1: the Request-detail closed notice ("no longer open to view") is now owned by the driver response panel and shown only once the driver's read has finished and no live selection exists, so it never contradicts the selected driver's private coordination card (#545/#550). Closed views without a live selection, load failures and owner views are unchanged.
- Drive DR-08.1 (Maps recovery): a single Request read (public, Community-audience, owner) now projects the public destination map location through one Ride-owned resolver (`ride-destination-map-location.ts`, also used by Offer map-location), and Request detail renders it as a compact preview with a View map/Collapse map action using the shared MapLibre/OSM viewer with an honest fallback. Private pickup coordinates, GPS and route geometry are never projected to non-owners; list reads carry no location; invalid or unpublished destinations project nothing. Verified with real-PostgreSQL projection tests, component tests and emulated phone-width browser checks (mocked API and tile server; not real tiles, physical GPS or Telegram). Review corrections: shared Event/Place eligibility predicates (Offer behaviour unchanged), private Play event venues never projected, single Request detail reads in one RepeatableRead snapshot, Community viewer/withdrawn/unrelated and private-pickup regression coverage. Recorded dependencies: Global Maps container-resize handling to replace the expand remount, private pickup tile imagery (Global Maps tile-privacy decision) and an explicit owner-shared meeting point for selected drivers (needs persistent state and permission contract); no routing/distance/ETA introduced.
- Drive Phase 1 bounded functionality is complete; Drive functional recovery is NOT complete. Isolated real-PostgreSQL acceptance covered the Pick Me Up flow end to end (create, respond, accept, reopen from My Rides, saved requested time, Whistle both ways, Mark fulfilled, closed access, unrelated-account denial) and the unaffected Offer Seats flow. The selected driver's live-selection response state also carries the Request's saved `matchDayLeg` and `endpointPolicy` enums (no pickup, place, event or coordinates; null when the selection is not live; optional for older API responses), so the driver's card shows the canonical `rideDirectionLabel` (Pick Me Up, Match Day, HOOMA Places) and keeps the generic "Ride request" only where no direction exists. Telegram host behaviour is not verified. Outstanding Drive recovery: no accepted map is delivered for Request detail (the merged owner-only Pick Me Up pickup map is marker-only and functionally rejected, and Match Day and HOOMA Places Requests have none); the coordination card's geographic section, routing-unavailable state and the reserved Maps route slot are not wired to Global Maps; withdrawal, cancellation and reopen policy, exact pickup disclosure to the selected driver, the Offer cancellation cutoff and the private-map privacy policy await owner decisions; the post-fulfilment status wording is unresolved; and the A01-A15 acceptance, physical-phone and Telegram verification are not done. Functional Maps acceptance remains rejected. See the Drive master plan v2.1 for the ordered recovery sequence.
- Ride discovery and My Rides support cursor pagination; Request detail/navigation is separate from Request creation; map previews prefer confirmed coordinates; vehicle photos can be selected before creation and retried against the same Offer after upload failure.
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

## Global Notifications N04 — durable existing Whistle notifications

- Existing direct-user and legacy Ride sends atomically commit metadata, global quota enforcement and a metadata-only intent in the canonical Outbox.
- Send responses use the transaction's quota result; no synchronous notification delivery or fallible quota query follows commit.
- Worker delivery reuses existing retry/lease handling and recipient/type/whistleId deduplication; replay preserves readAt.
- Transaction errors never trigger destructive Redis compensation; confirmed quota refusal can clean its uncommitted body. PostgreSQL/Redis and HTTP acknowledgement ambiguity and missing-body residuals are documented.
- Private Ride coordination remains silent; authorizers, 33-grapheme/global 11-per-day limits and UTC-midnight expiry remain unchanged. No new queue, message store or unread mechanism.
- Extended existing unit, direct-user PostgreSQL/Redis/HTTP and two-transport notification integration coverage. Exact-head verification and guarded release approval remain required; no later milestone is started.
