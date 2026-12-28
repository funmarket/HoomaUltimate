# HOOMA — Architectural Decisions

Status: **Active ADR index**

## Product-owner locked Web/Telegram runtime constitution

**PRODUCT OWNER LOCK:** The current HOOMA Web/Telegram relationship defined here may not be deleted, weakened, reinterpreted or superseded by an agent without explicit Product Owner approval for that exact change.

Current authority is one HOOMA product frontend and one backend/domain behavior:

- `apps/web` owns the canonical React application/router/shell.
- Browser and Telegram WebView are delivery/authentication contexts of that same frontend.
- `apps/telegram` is a deployment/runtime compatibility facade only; it does not own product source.
- Telegram runtime adapters may handle host mechanics only and may not fork product routes, styling, domain feature UI, state or business behavior.
- Browser and Telegram converge on the same explicitly configured canonical API role and canonical User.
- Shared approved product/brand assets have one governed source; Telegram binary duplication is not an architectural option.
- Production runtime authority is determined from actual traffic/data/resource ownership, not Railway service names.
- Exactly one owner per bot/environment may configure the Telegram Mini App/menu endpoint.
- Production canonical API/origin configuration must fail closed rather than silently using localhost or a legacy/staging fallback.

## ADR-001 — Build a third clean repository

**Decision:** `funmarket/HoomaUltimate` is the only implementation destination. Older applications remain read-only reference material only.

**Reason:** HOOMA owns its own architecture, schema, migrations, runtime and release evidence.

## ADR-002 — Target rules outrank historical implementation

**Decision:** The latest explicit product-owner instruction, root `structure.md`, root `requirements.md`, this ADR index and `docs/CANONICAL_MODEL.md` define the target. Historical code never overrides a newer target rule merely because it already exists.

**Reason:** Prevent drift back into legacy compromises.

## ADR-003 — Product runtimes and delivery contexts

**Historical decision:** HOOMA originally treated API, Web, Telegram and Worker as four independent runtime applications.

**Current authority:** Product execution is the canonical Web frontend, API and Worker. Telegram WebView is a delivery/runtime context of the canonical Web application, while `apps/telegram` may remain only as a deployment/compatibility facade. Substantial API domains continue to use `domain/application/infrastructure/http` layering.

**Reason:** Preserve explicit deployment/platform responsibilities without recreating a second Telegram product implementation.

## ADR-004 — One canonical User, two independent authentication transports

**Decision:** TelegramIdentity and WebCredential/WebSession independently resolve to one User. No heuristic auto-linking.

**Reason:** Prevent identity collision and accidental account takeover.

## ADR-005 — Use Argon2id for Web passwords

**Decision:** Web passwords use Argon2id.

**Reason:** This is the locked security requirement.

## ADR-006 — Fail closed on credential conflict

**Decision:** Valid Telegram -> User A plus valid Web -> User B returns `AUTH_CONFLICT`.

**Reason:** Never silently choose a principal when two authenticated identities disagree.

## ADR-007 — Public browsing is a first-class API boundary

**Decision:** Public reads live under `/api/public/v1/*`; member/private actions under `/api/v1/*`; global Admin actions under `/api/v1/admin/*`.

**Reason:** Discovery is public while protected actions remain auditable authorization boundaries.

## ADR-008 — ADMIN is global only

**Decision:** Only `PLATFORM_ADMIN` uses Admin terminology. Scoped domains use Founder/Coach/Assistant/Leader/Moderator/Member/Player/Owner terminology.

**Reason:** Authority must match product language and scope.

## ADR-009 — HOOMA owns a fresh migration history

**Decision:** Before first release, migration-history consolidation is an explicit reviewed database task when chosen. Once HOOMA ships, migrations become forward-only. Existing working pre-release migration history must not be erased merely because an older planning document expected one initial migration.

**Reason:** Pre-release database history must be reconciled deliberately, not rewritten by assumption.

## ADR-010 — Canonical Place is the physical-location source of truth

**Decision:** Lounge/Cafe, Pitch, Watch and FanHub contexts reference one physical Place when those domains are implemented.

**Reason:** Prevent duplicate venue records and contradictory ownership/location data.

## ADR-011 — Pitch remains a dedicated product over canonical Place

**Decision:** `/pitch` remains a permanent standalone product route. The Places Pitch tab and standalone Pitch product read the same `Place + Pitch capability/profile` source rather than separate venue databases. Pitch is also a current Home gateway.

**Current-state note:** The earlier statement that Pitch must occupy the fifth permanent bottom-navigation slot is superseded by ADR-055. Current permanent navigation ends in `Athletes`; Pitch remains fully intact as a product at `/pitch`.

**Reason:** Preserve a dedicated user journey without duplicating physical places.

## ADR-012 — Teams own football-team lifecycle and scoped authority

**Decision:** Teams owns Team identity, roster, direct Coach/Assistant responsibilities, explicit Assistant capability grants, lineups, challenges, accepted-match Games and leader-only match coordination.

**Reason:** These concepts share one Team authority model and must not be split across Community, Events or frontend state.

## ADR-013 — Coach Control Room replaces scoped Admin language

**Decision:** Team management is called Coach Control Room. Assistant authority is explicit capabilities, not broad role inheritance.

**Reason:** Matches product language and least privilege.

## ADR-014 — Optional Community association for Teams

**Decision:** A Team is an independently owned Teams-domain entity and may exist without a HOOMA Community. An authenticated user may optionally link a Team to one canonical HOOMA Community only when they are an active Founder or Coach there. An independent Team is governed by its direct Team responsibilities; a linked Team retains the existing Community Founder/Coach fallback authority. V1 allows at most one ACTIVE Team per linked Community, while any number of independent Teams may have a null `communityId`. Inactive/historical Team rows remain possible.

Team creation remains at `/teams/new`; Community creation remains Communities-owned. TeamPlayer continues to reference a canonical User, and Team roster participation does not require shared Community membership. Community association cannot be attached, detached or transferred after creation under this decision.

**Reason:** Team identity and lifecycle belong to Teams. An optional Community association preserves existing linked-Team behavior without making Community membership a prerequisite to forming a Team.

## ADR-015 — TeamPlayer requires a canonical HOOMA User

**Decision:** Every `TeamPlayer` is a roster membership for an existing canonical HOOMA `User`. `userId` is required and is never globally unique. HOOMA does not create placeholder/offline TeamPlayer records for people who do not have a HOOMA account.

Public visitors may browse privacy-safe Team and other public product surfaces without an account. Authentication is required only when they attempt a protected action such as joining, creating, managing, challenging, RSVP, or other member/private behavior. A guest who initiates such an action must authenticate or create a HOOMA account before a TeamPlayer or other membership record can be created.

A Team roster therefore stores Team-specific membership data only; canonical user presentation remains owned by `User` / `UserPresentation` and must not be duplicated into TeamPlayer.

**Reason:** Preserve one canonical identity model, prevent shadow/offline player identities, and keep HOOMA's locked public-first/authentication-at-action-boundary behavior consistent across Teams, Gamers, ULTRAS, and other membership domains.

## ADR-016 — Team lineups reference TeamPlayer and normalized pitch coordinates

**Decision:** TeamLineup owns formation/match format/current/published state. TeamLineupSlot references TeamPlayer and stores normalized `x/y` coordinates, starter state and ordering.

**Reason:** Roster and tactical lineup are separate concepts, and the data must support real responsive pitch rendering.

## ADR-017 — Assistant authorization is capability-specific

**Decision:** Direct Team Coach and the explicit Community Founder/Coach fallback have Coach-equivalent Team authority. Assistant actions require the exact active capability for the operation.

Required Assistant capabilities:

```text
EDIT_TEAM
MANAGE_ROSTER
MANAGE_LINEUP
CREATE_CHALLENGE
RESPOND_TO_CHALLENGE
MANAGE_TEAM_EVENTS
```

**Reason:** An Assistant role must never become an implicit broad manager role.

## ADR-018 — Team challenge lifecycle has database-level invariants

**Decision:** A Team cannot challenge itself; only one pending challenge may exist for an unordered Team pair; transitions are atomic; accepting a challenge creates at most one TeamGame.

**Reason:** Retry/concurrency correctness belongs at service and database boundaries, not only in UI state.

## ADR-019 — Team leader coordination starts only after acceptance

**Decision:** Challenge coordination messages are available only after the Challenge is ACCEPTED and only to Coach-equivalent participants or an Assistant with `RESPOND_TO_CHALLENGE` for a participating Team.

**Reason:** The conversation exists for accepted-match coordination, not as general Team chat.

## ADR-020 — Events is canonical lifecycle; Play is the current implemented event product

**Decision:** Events owns Event lifecycle, RSVP/waitlist, formations, check-in and temporary Event chat. During foundation normalization the creation path supports PLAY only.

**Reason:** WATCH must not exist as a half-domain before canonical Places and Watch-specific rules are implemented.

## ADR-021 — Temporary Event chat requires cleanup ownership

**Decision:** Event chat has an explicit time window and expired messages are excluded from reads. Worker owns eventual durable cleanup of expired rows. Events cannot be called fully complete until that cleanup path is implemented and verified.

**Reason:** “Temporary” must describe storage lifecycle as well as query filtering.

## ADR-022 — Cash and Telegram Stars are the initial payment rails

**Decision:** When the independent Payments domain is implemented for a context that invokes payment execution, its historical initial rails are `CASH | TELEGRAM_STARS` unless a later explicit Payments decision changes them. No credit-card rail is introduced by implication.

**Current-state note:** ADR-060 separately authorizes FundMe's initial contribution coordination as **Cash and Crypto only inside Fundraising**. That FundMe flow is manual/confirmed accounting and does not mean the Payments domain executes cards, Telegram Stars or custodial crypto. Ride/Pitch cash terms remain owning-domain terms until Payments is explicitly integrated.

**Reason:** Keep payment-provider execution separate from the currently authorized FundMe contribution model.

## ADR-023 — ULTRAS is independent

**Decision:** ULTRAS has its own persistent domain and roles; it is not Team tables or generic Community renamed.

**Reason:** Product semantics and privacy differ.

## ADR-024 — Gamers is independent

**Superseded by ADR-097.**

**Decision:** Gamer profiles/squads/challenges/results use independent models, not Team tables.

**Reason:** Avoid incorrect football-Team coupling.

## ADR-025 — One global Whistle engine

**Decision:** One transient engine serves approved contexts. Body lives only in Redis and metadata only in PostgreSQL. The 33-grapheme and global 11-per-UTC-day limits remain authoritative.

**Superseded retention note:** ADR-040 replaced ADR-025's original rolling 24-hour unread and 60-second Reveal behavior. Whistles now expire at the next UTC midnight and authorized feeds show bodies directly with no Reveal state.

**Reason:** Prevent duplicate messaging systems and permanent-body leaks.

## ADR-026 — PostgreSQL durable, Redis transient, object storage bytes

**Decision:** Persistent business truth stays in PostgreSQL. Redis is disposable transient infrastructure. Managed media bytes live in S3-compatible storage, including current domain-owned media flows where implemented.

Production runtimes that can create or clean up managed media require complete `OBJECT_STORAGE_*` configuration at startup; they must fail closed rather than running Photo upload or media-cleanup paths without object storage authority. API readiness includes object storage when configured, and the Worker exposes the same live/ready health paths so deployment health checks can verify storage-backed cleanup readiness instead of only process liveness.

**Reason:** Clear failure and retention semantics.

## ADR-027 — Use transactional outbox for asynchronous work

**Decision:** Durable mutation and OutboxEvent commit together when an asynchronous side effect is required; Worker claims safely and retries without duplicating business policy.

**Reason:** Avoid lost async work and inconsistent side effects.

## ADR-028 — One canonical frontend, explicit Telegram runtime adapter

**Historical decision:** Web and Telegram originally maintained independent router/provider/shell ownership.

**Current authority:** That model is superseded. `apps/web` owns the canonical React router/provider/shell for both normal browser and Telegram WebView delivery. Telegram-specific lifecycle/navigation/authentication mechanics remain explicit runtime adapters inside the canonical application and may not fork product UI, styling, routes, state or business behavior.

**Reason:** Telegram host mechanics differ, but product ownership does not.

## ADR-029 — One canonical router with route-level lazy loading

**Historical decision:** Web and Telegram previously had separate explicit router configurations.

**Current authority:** HOOMA uses one canonical `HoomaRouter` under `apps/web`; `/telegram` is an entry route into that same route tree. Route-level lazy loading remains required where appropriate. A second Telegram router is forbidden.

**Reason:** One route authority prevents product drift while retaining testable route ownership and loading boundaries.

## ADR-030 — Contracts are split by domain

**Decision:** `packages/contracts` uses domain files with `index.ts` as a re-export surface rather than one growing cross-domain implementation file.

**Reason:** Preserve ownership and prevent a new monolith.

## ADR-031 — Shared approved brand assets have one governed source

**Decision:** Approved HOOMA wordmarks, heritage crests, Match Day assets, collector-ticket masters and neutral fallbacks have one governed asset authority and are reused by Browser/Telegram without binary duplication. Telegram must not maintain an independent product-asset copy merely because it is a delivery surface.

**Current-state reconciliation rule:** Existing duplicate files under a Telegram facade are migration residue to audit/remove only after consumer/provenance proof; they do not create a second canonical asset owner.

**Reason:** Brand assets are product infrastructure, not page-local decoration, and one product frontend must not drift through duplicated binaries.

## ADR-032 — CI is read-only

**Decision:** CI never regenerates/commits/pushes dependency lockfiles or source changes. The repository must already contain a correct committed `package-lock.json`; CI runs `npm ci` and fails if it is inconsistent.

**Reason:** Verification must detect source drift, not repair it invisibly.

## ADR-033 — Integration tests use real disposable infrastructure

**Decision:** Critical persistence/concurrency/TTL/worker behavior is proven with real disposable PostgreSQL and Redis where relevant.

**Reason:** Database locking, migrations, outbox claiming and Whistle TTL/quota semantics cannot be proven by mocks alone.

## ADR-034 — Preview Mode is frontend-isolated and development-only

**Decision:** Preview uses MSW or equivalent. Production backend auth contains no fake-user bypass and production build rejects Preview Mode.

**Reason:** Enable UI review without creating security backdoors.

## ADR-035 — Feature completion is vertical-slice evidence

**Decision:** Schema/page/endpoint existence is insufficient. DONE requires the complete applicable UI -> API -> authorization -> service -> repository -> persistence -> read-back path plus verification gates.

**Reason:** Prevent partial/schema-only completion claims.

## ADR-036 — Locked navigation contracts

**Historical decision:** This ADR originally locked bottom nav as Home/Play/Watch/HOOMA/Pitch and an older Home gateway composition.

**Current authority:** The bottom-navigation and Home-IA portions are superseded by ADR-055. Current permanent navigation is `Home | Play | Watch | HOOMA | Athletes`; current Home gateway is `HOOMA | Teams | Pitch | Places | Ride | Requests`. Places tabs remain governed by their current product contract. The HOOMA create-flow portion is superseded by ADR-053.

**Reason:** Preserve the decision history while preventing obsolete IA from overriding merged source.

## ADR-037 — Donor data import is separate from application migrations

**Decision:** HOOMA starts clean. If historical data is ever imported, it uses an explicit ETL/reconciliation process rather than redefining application migrations.

**Reason:** Product architecture and migration history remain greenfield.

## ADR-038 — Historical normalization freeze is retired

**Decision:** The old normalization execution hold is retired and has no current authority. Current domain authorization and product behavior are governed by the later decisions in this consolidated file, `requirements.md`, and the implemented source. Retired planning material must never control current work.

**Reason:** The project has moved beyond the temporary normalization phase; retaining its old gate as active authority would reintroduce stale execution control.

## ADR-039 — Whistle vertical slice is explicitly authorized

**Decision:** The product owner explicitly authorized Whistle setup. Whistle is a current implemented vertical slice. The shared Whistle engine is implemented once and reused by approved contexts.

**Superseded retention note:** The original ADR-039 text specified rolling 24-hour unread TTL and a 60-second Reveal window. ADR-040 supersedes those retention/visibility mechanics with UTC-day expiry and direct authorized visibility. Do not implement the older Reveal lifecycle.

Temporary Event Chat remains separate from Whistle and must not be renamed or reused as Whistle storage.

**Reason:** The product owner chose Whistle as a differentiating core mechanic and explicitly requested that it be set up now.

## ADR-040 — Whistle uses UTC-day sessions and direct visibility

**Pending supersession note (this decision remains the implemented behavior):** the Product Owner has approved a local-time direction for the Whistle day. The open, unmerged Notifications candidate (#573) implements a proposed detailed mechanism (device-zone local midnight, per-account `WhistleQuota`); it is not merged or released, so the UTC-day quota, expiry and reset below remain current behavior. When it lands, add a superseding ADR and keep this historical record.

**Decision:** The product owner changed Whistle retention and visibility after ADR-025/ADR-039. This ADR supersedes only the old rolling 24-hour unread TTL and 60-second Reveal portions of those decisions. The single shared engine, 33-grapheme limit, global 11-per-UTC-day quota, Redis-only body rule and PostgreSQL-metadata-only rule remain unchanged.

Current Whistle session invariants are:

```text
33 grapheme clusters maximum
11 total sends per user per UTC calendar day across every enabled context
UTC day = 00:00 UTC to next 00:00 UTC
unused sends never carry into the next UTC day
every Whistle expires at the next UTC midnight
body in Redis only
PostgreSQL metadata only
authorized feeds show the body directly
no Reveal endpoint
no 60-second viewer window
no reveal/seen keys
expired metadata is cleanup data, not permanent Whistle history
```

At the UTC reset, prior-day bodies are no longer readable and the new day starts with all 11 sends available. Redis expires bodies at the session boundary. PostgreSQL metadata may be physically removed by the bounded Worker Whistle cleanup execution, but normal API reads/writes do not physically delete expired rows and expired rows cannot remain visible or count against the new day's quota.

Current enabled contexts include private `COMMUNITY`, authorized `EVENT`, authorized `ATHLETES`, authorized `RIDE`, and dedicated server-derived `USER_DIRECT`. `TEAM` and `ULTRAS` remain disabled until their owning domains provide explicit authorization.

**Reason:** Whistle is intended to be a visible, ephemeral daily signal board. A single UTC boundary makes quota and retention deterministic, prevents unused quota from accumulating, and removes the obsolete reveal mechanic without weakening the no-durable-body invariant.

## ADR-041 — Gamers human-first match system is explicitly authorized

**Superseded by ADR-097.**

**Decision:** The product owner explicitly authorized Gamers as an independent HOOMA domain. Its durable product rules are consolidated here and in `requirements.md`; implemented behavior is verified from the Gamers source/contracts/tests.

Gamers remains an independent domain. One canonical HOOMA User owns game-specific GamerProfiles. The V1 competitive loop is human-confirmed: challenge -> accept -> HOOMA Match Card -> external gameplay -> result submission -> opponent confirm or contest -> completed human-confirmed result -> per-game ranking. HOOMA does not require external EA/Ludo gameplay APIs or pretend it observed gameplay it did not observe.

Authenticated users may contribute missing games to the persisted Gamers catalog. Platform Admin is later curation/merge/deactivation authority, not the sole creator and not a blocker on legitimate game contribution. `GamerSquad` is the one gaming team/community concept. Squad Whistle uses the shared Whistle engine through `GAMER_SQUAD` only after explicit active Squad-membership authorization exists; there is no global Gamers Whistle feed or parallel Gamer chat system.

**Reason:** HOOMA should coordinate human gaming interaction, preserve what participants agree happened, and build game-specific reputation without duplicating identity/community/messaging systems or relying on opaque external automation.

## ADR-042 — Pitch suggestion and claim lifecycle

**Decision:** Pitch is an implemented dedicated product over canonical `Place`. Pitch owns Add-a-Pitch submission orchestration at `/pitch/new`; `/places/new?kind=PITCH` is a compatibility redirect, and Places keeps its independent Spot form. The Pitch flow reuses canonical Place form/media capabilities and Places-owned ownership claims without placing Pitch pricing, provenance or result logic in Places. A new Pitch submission creates the Place and pending `PITCH` capability with real hourly pricing for App Admin review and carries immutable `OWNER | FANHUB` Place submission provenance. A new `OWNER` submission creates one pending canonical ownership claim for the submitter but never grants verified `PlaceOwnership`; a new `FANHUB` submission creates no ownership claim and retains the existing explicit claim-later path. Duplicate detection reuses the existing Place without rewriting provenance or silently creating ownership authority or a Pitch capability. For an existing approved Place without a Pitch, the owner claim remains a Places operation; after ownership verification, the first Pitch capability continues through App review. Later ownership approval does not rewrite the original provenance. An active verified owner directly updates the current profile and hourly pricing of an already approved, active Pitch through a Pitch-owned audited operation; Platform Admin profile access remains view-only. `PlaceCapabilityApplication` remains the reviewed first-capability onboarding path and its existing approved, rejected, and pending history is retained. Pending applications remain reviewable and block direct updates for their Place until resolved, preventing a queued historical proposal from overwriting a newer owner save. The transactional owner operation uses a narrow Places-owned lock/read capability for active Place and verified ownership; Pitch remains the only writer of Pitch capability fields. Canonical Place contact and `PlaceImage[]` remain the single contact/media authorities.

**Reason:** Preserve one physical venue/contact/media truth, retain first-time moderation and historical review records, and let verified operators manage an approved Pitch without repeated App review or duplicate venue data.

## ADR-048 — Home and create-flow IA simplification

**Historical decision:** ADR-048 reduced Home to six gateways and removed Gamers from Home discovery, grouped FundMe under Requests, and established the Teams/HOOMA creation separation that ADR-053 later refined.

**Current authority:** ADR-055 supersedes ADR-048's old Home visible label/order and old bottom-navigation claim. Current Home is `HOOMA | Teams | Pitch | Places | Ride | Requests`; current permanent bottom navigation is `Home | Play | Watch | HOOMA | Athletes`. ADR-053 remains authoritative for Communities-only HOOMA creation. ADR-050 governs Ride/Requests vertical slices.

Gamers remains independent and is not a Home gateway. ULTRAS remains unavailable and independent; it must not create a Community row or use a generic `CommunityType`.

**Reason:** Preserve the valid simplification/domain-boundary decision without allowing obsolete IA labels to override current source.

## ADR-053 — HOOMA creates only HOOMA Communities

**Decision:** `/hooma` is the Communities-owned HOOMA surface and creates only canonical HOOMA neighborhood/local Communities through `/hooma/new`. It must not present Team or ULTRAS as “Community type” choices, and it must not act as a generic create-anything gateway.

Team creation remains owned by Teams at `/teams/new`. A Team may be created independently, or optionally linked to one eligible HOOMA Community where its creator is an active Founder or Coach. If the user chooses to create a Community first, the optional bounded continuation is `/hooma/new?after=team-create`; successful Community creation returns to `/teams/new?communityId=<created-id>`. Future ULTRAS creation remains unavailable until its independent domain ships and must not be implemented through Communities or a generic `CommunityType`.

Home may continue to link to independent product gateways such as Teams, but those links are navigation, not HOOMA-owned creation.

**Reason:** HOOMA is the product/community umbrella, but durable concepts still need one owning domain. Keeping HOOMA Community creation, Team creation and future supporter-community creation in their own domains prevents duplicate flows, generic creation abstractions and hidden orphan states.

## ADR-049 — Canonical User direct Whistle

**Decision:** Direct profile Whistle uses the existing shared Whistle engine with context `USER_DIRECT`. The caller is the authenticated canonical HOOMA User, the target is supplied by public username and resolved server-side through an Identity-owned reader, self-Whistle is forbidden, and the context identity is the deterministic unordered pair of the two canonical User IDs.

User Direct is exposed only through dedicated authenticated `/api/v1/whistles/users/:username` routes. The generic raw Whistle context route never accepts `USER_DIRECT`, and clients never construct or submit sender IDs, target IDs, direct context IDs, pair keys, or context types. Public profile DTOs continue to omit canonical User IDs.

No new DirectMessage, Conversation, inbox, direct-pair, Whistle-preference, or Whistle-body table is created by this slice. Existing `WhistleMetadata`, the existing Redis body store, the shared 33-grapheme validation, global 11-per-UTC-day quota, and next-UTC-midnight expiry remain authoritative. Existing Community, Event, Gamer Direct, Athletes and Ride behavior is not refactored by this decision.

**Reason:** This is the smallest complete User-to-User Whistle slice: it preserves one canonical User and one Whistle engine, avoids a new messaging/privacy subsystem, prevents client-forged direct contexts, and keeps current working Whistle contexts isolated from unrelated refactoring.

## ADR-050 — Ride and Requests are independent authorized vertical slices

**Decision:** The product owner explicitly authorized durable Ride and Requests as bounded, domain-owned vertical slices. Ride and Requests retain their own contracts, persistence, APIs, application services and frontend ownership; neither may absorb adjacent domains.

Ride owns ride offers, ride requests, participation, meeting-point privacy, waypoints and Ride vehicle-photo metadata. Ride also owns product context and advertised compensation terms for those records. `MATCHDAY` and `GENERAL` are contexts of the same Ride domain, not separate tables, APIs, repositories or services. User-facing `GENERAL` wording is Anywhere Ride. Ride may advertise `FREE` or `CASH` compensation terms, but Ride does not process money; payment intents, checkout, settlement, wallet/card/provider state and paid/payment-received statuses belong to the separately governed Payments domain if implemented. A Ride destination must use exactly one strategy: owning Event reference, canonical Place reference or Ride-owned custom destination label. Event and Place facts remain owned by those domains and are read through narrow reference ports. Ride participation requests require driver/owner acceptance before accepted capacity is consumed; drivers cannot join their own offers as passengers; cancellation rules must preserve terminal lifecycle history. Public Ride projections must never expose exact private pickup or meeting coordinates.

The governed Offer lifecycle is `OPEN | FULL | DEPARTED | COMPLETED | CANCELLED | EXPIRED`; Request lifecycle is `OPEN | MATCHED | COMPLETED | CANCELLED | EXPIRED`. Departure and Request expiry timestamps remove records from active discovery query-side immediately; the existing Worker persists expiry. The exception is an Offer that still carries an `ACCEPTED` seat: pickup time closes new bookings and pending decisions, but the Worker leaves that Offer `OPEN`/`FULL` (closing only its pending requests) until the driver deliberately confirms departure, completes or cancels it. The driver may confirm departure or cancel after `departureAt` only while an accepted seat exists; completion still requires `DEPARTED`, and nothing marks an Offer departed automatically. Offers without an accepted seat expire as before. The Worker excludes accepted-seat Offers in its selection query, so they never occupy the oldest-first batch of 100 and cannot delay expiry of abandoned Offers. There is no grace timer, read-only window or second lifecycle. Timestamps never imply actual departure/completion, and `MATCHED` remains incomplete. Transitions reconcile dependent participation states atomically. Closed records and dependencies remain available in authorized history and are not physically deleted. Public Request discovery/detail excludes `MATCHED`; Community detail additionally verifies active membership and audience.

Ride origin, Request pickup and participation meeting points are distinct private location fields. The Ride location selector saves a readable description plus a complete coordinate pair. Historical selection behavior superseded by the Global Maps V4 decision below: use fresh reverse-resolution for changed points where authorized, explicit manual fallback, and separate confirmed versus draft selection. Optional address search uses an OpenStreetMap-compatible Nominatim endpoint at `RIDE_NOMINATIM_BASE_URL`, with explicit user submission, application-wide Redis pacing, and hashed-query result caching. Address search remains available even if MapLibre initialization fails, with Ride-owned authentication error handling. User-entered descriptions are not represented as verified addresses. Public projections contain only coarse origin/pickup areas; exact Offer origin is driver/accepted-passenger readable through actual departure until completion, while exact Request pickup remains requester-only. Meeting points are mutable only by the driver for accepted participation before cutoff, and readable by that driver/passenger only while the seat is `ACCEPTED` and the Offer is `OPEN`, `FULL` or `DEPARTED`; the clock is not part of the read rule (`isAcceptedParticipationLive`), so access does not depend on when the Worker runs. Closure revokes private meeting-point access, including in history. Authorized private meeting-point coordinates use normal authenticated no-store Ride reads and the shared MapLibre/OpenStreetMap renderer; map responses are not shared or cached.

Shared geolocation mechanics sit outside Ride. Member-only shared search and reverse-address endpoints and legacy Ride endpoints use the same configured provider and Redis pacing. Shared reverse-address lookup bypasses the shared result cache, and the Places picker offers it as an explicit action or an opt-in for the current picker session, with provider disclosure. Coordinate confirmation does not require a lookup. In the current source only the Places picker supplies the address-lookup action; the Ride pickers do not call the Ride reverse endpoint, which exists for authenticated members, is `private, no-store` and bypasses the provider cache. Extending reverse lookup to private Ride selectors is a Global Maps V4 target (ADR-079), not current behavior. Places owns venue address and coordinate writes; Pitch retains listing authority.

The shared venue viewer mounts near the viewport and releases the renderer when it leaves that area. It retains the loaded module for re-entry. Geocoder candidates can include external source identity, classification, address fields, and local, Arabic, French and English names. These provider attributes do not grant canonical venue identity or stadium eligibility. The Places address picker prefers eligible canonical matches and suppresses an external duplicate only when a name and the stored point agree. The public Spots directory matches existing public venue text and can filter and sort eligible mapped Spots within 25 km from an explicitly requested fresh device fix. The fix stays in page memory. Pitch and Spots share distance calculation while retaining their separate eligibility and ranking rules.

Address search and reverse-coordinate lookup use authenticated Ride member POST endpoints with validated request bodies and `private, no-store` responses. The configured Nominatim-compatible endpoint is called server-side with an application-identifying `User-Agent`; a shared Redis reservation enforces a minimum 1.1-second request interval and a 24-hour hashed-query cache avoids repeat text-search calls; private reverse-coordinate lookup bypasses cache reads and writes (FR-01, implemented and merged as #577; hosted Redis behavior and release acceptance not yet verified). Search is explicit submission rather than autocomplete. Bounded failure diagnostics record only provider identity, search/reverse operation, HTTP status and an allowlisted failure category; raw errors, response bodies, request URLs, addresses, coordinates and credentials are excluded. Geographic maps render in the shared MapLibre/OpenStreetMap frontend; Ride API image responses are labeled schematic fallbacks.

Each `ACCEPTED` participation has its own private Ride coordination conversation: the existing Whistle system with a `RIDE_PARTICIPATION` context keyed by the participation ID (distinct from the existing `RIDE` context keyed by an open Request). Whistle owns the messages and its UTC-day retention, which is unchanged; no second messaging backend, Ride notification or Ride-specific retention exists. Ride owns authorization through the same liveness rule as the meeting point: only the driver and that participation's passenger, from acceptance until the seat is cancelled or removed, or the Offer is cancelled, expires or completes. Separate accepted passengers never share a conversation, and a failure of the card or its chat never reports the acceptance as failed. The card does not disclose exact pickup coordinates; driver-to-pickup maps, road distance, ETA and arrival controls are not part of this slice and will consume Global Maps routing only through narrow interfaces after approval.

A live driver selection on a Pick Me Up, Match Day or HOOMA Places Request has the same private conversation, as a Whistle `RIDE_REQUEST_RESPONSE` context keyed by the accepted driver-response ID (additive enum migration; Whistle owns the messages and retention, unchanged). Ride owns authorization through one predicate: the response is `ACCEPTED` and its Request is `MATCHED`, open only to the Request owner and the selected driver. This is the single exception to Request expiry: the Worker does not expire a `MATCHED` Request that has an `ACCEPTED` response, the owner can still Fulfill (`COMPLETED`) or Cancel it after `expiresAt`, and either closes the card; every other Request keeps today's expiry, and expiry never reopens discovery or further acceptance. An accepted Request has no new automatic timeout: it stays live until the owner fulfils or cancels it. The Worker keeps `OPEN` and `MATCHED` expiry as two statements so a response accepted at the moment of expiry is protected by the Request status itself.

Ride Offer and Request discovery pages and all three My Rides collections use cursor pagination. Request creation remains `/rides/request`; discovery and detail are `/rides/requests` and `/rides/requests/:requestId`. Community detail uses the existing audience and membership policy. Authorized owner/passenger historical Offer detail is read-only and does not restore private meeting-point access. Vehicle photo selection can precede creation; the upload attaches to the created Offer, and upload retry reuses that ID.

Public Offer detail, map-location and photo delivery follow the active advertisement predicate (`OPEN` or `FULL` before `departureAt`). An actually departed Ride remains available only through authorized private/history reads; historical vehicle-photo reads require authenticated authorization and no-store transport. Photo replacement/removal checks Offer lifecycle under the Offer row lock in the same transaction as metadata mutation. The map-location reader determines public Offer eligibility and resolves its Place/Event/custom destination in one repeatable-read snapshot, preserving 404 for unavailable Offers and 200/null for eligible Offers without usable coordinates. Private location schema constraints are added `NOT VALID` so legacy incomplete meeting-point pairs are retained; new writes still enforce paired, in-range coordinates and nonblank labels when coordinates are present.

Ride vehicle-photo bytes belong in object storage. Until a separate generic Media domain is authorized, Ride vehicle-photo metadata belongs to a single-purpose Ride-owned model; PostgreSQL must not store binary photos, base64 payloads, storage credentials, outbox photo bytes or polymorphic generic media ownership for this work.

Requests owns help/resource requests and quantity-based partial claims. Active/accepted claim quantities must be concurrency-safe and must not exceed the requested quantity. More than one claimer is allowed while quantity remains; quantity-one requests naturally behave as single-claim requests through the same partial-claim rule. The older exclusive-claim wording is replaced by this governed quantity rule.

The product owner's later Requests correction fixes the taxonomy root as exactly `SPORT | COMMUNITY`. SPORT reuses canonical `AthletesSport`; COMMUNITY is a parallel root and never requires a fake Sport. Standalone Requests defaults to All Requests, meaning no `requestType` filter; All Requests is a presentation/query state, not a third taxonomy root. Corrected taxonomy preserves root/subcategory/Need integrity, and SPORT additionally preserves sport/subcategory integrity. Every SPORT branch exposed to Requests has a governed Other/manual Need using per-Request `customNeed`, never a new global taxonomy row. Football Community Roles include Player, Goalkeeper, Coach, Assistant Coach, Referee, Training Session, Training Group and Training Partner. New sport-specific Needs stay Requests-only unless another surface is explicitly granted eligibility. Request create/filter UX follows the same progressive root, optional precise `fullAddress` is persisted without exposure in current Request read DTOs, and current Requests behavior includes server search, REQUESTS/PLAY/ATHLETES projections, mobile discovery/card presentation, projection-aware creation and detail/lifecycle presentation without transferring Requests ownership.

This decision does not merge FundMe or Donations into Requests. FundMe/Fundraising and Donations are separately owned domains. Payments remains separately governed.

**Reason:** The product is ready to replace honest Ride/Requests shells with real bounded functionality, but adjacent UI placement must not collapse Ride, Requests, Fundraising, Payments and Media into one generic implementation.

## ADR-051 — Play match visibility is match-owned

**Decision:** Play match discoverability is owned by `PlayEventDetails.visibility`, not by Community visibility and not by a generic Event visibility field. `OPEN` matches are discoverable through authenticated `/api/v1/play/open-matches` and viewable through authenticated `/api/v1/play/matches/:eventId`; `PRIVATE` matches are hidden from unrelated accounts and direct IDs cannot bypass the same Play access policy used for join, RSVP, cancellation, manager and invite lifecycle access.

Public Event detail remains public for Watch/non-Play content only. The public Event detail endpoint must not expose Play match detail. Seeing or joining an OPEN Play match in a PRIVATE Community does not grant Community membership, member lists, admin controls, Whistle boards or other private Community resources.

**Reason:** Play match recruitment privacy and Community content privacy are distinct product concepts. Keeping match visibility on PlayEventDetails preserves Watch behavior, avoids Community-driven Play discovery bugs, and prevents a second Event-wide visibility model.

## ADR-052 — Community-scoped RideRequests project into HOOMA NOW

**Decision:** A Community-scoped RideRequest is one Ride-owned canonical request whose current active state is projected into HOOMA NOW for explicitly authorized HOOMA Communities; Community and HOOMA NOW never copy, own, or independently manage that RideRequest.

RideRequest audiences are `GLOBAL` or `COMMUNITY`. User-facing `Everyone` creates a global RideRequest with zero Community targets. User-facing `One of my HOOMAs` creates a Community-scoped RideRequest for exactly one active requester membership. User-facing `All my HOOMAs` is a write-time command that resolves the requester's current active Community memberships into exact persisted Community audience rows; there is no persistent `ALL_MY_HOOMAS` flag and future joins do not expand old requests.

Community-scoped RideRequests are excluded from public Ride request discovery and public exact-ID Ride request detail. They appear only in the selected Community page's HOOMA NOW surface for active members, while the canonical RideRequest is `OPEN`, unexpired, targets that Community, the requester still belongs to that Community, and the Community remains active. Whistle remains separate and does not store RideRequests.

Ride Offer announcements use exact driver-selected Community targets. A target adds only community board placement; existing public offer, booking and coordination rules apply to the linked offer. Offer and Request owners may select active memberships across both HOOMA and Athletes in one save. Each type uses its own foreign keys and membership authority. Both types use the existing Ride Request Whistle context.

**Reason:** HOOMA NOW needs live Community Ride coordination without creating a second Ride owner, lifecycle or feed table. Persisting exact targets keeps `All my HOOMAs` deterministic at write time while preserving one canonical RideRequest ID across every selected HOOMA.

## ADR-054 — Athletes is an independent HOOMA-connected domain

**Decision:** Athletes is implemented as a separate HOOMA-connected domain inside the existing HOOMA application. Athletes reuses canonical `User` identity and owns its own `AthletesCommunity`, `AthletesMembership`, and `AthletesJoinRequest` persistence, contracts, API routes, application service, repository, authorization, and frontend routes.

Athletes is not a HOOMA Community subtype, not a Team subtype, and not a generic creator/category abstraction. HOOMA Communities remain Communities-owned; Teams remain Teams-owned; ADR-053's Communities-only HOOMA creation rule remains unchanged. ULTRAS remains a separate unimplemented domain.

**Current-state note:** Subsequent merged work added an Athletes member Whistle Board through the existing shared Whistle engine and moved Athletes into the fifth permanent bottom-navigation slot. Those changes extend Athletes without collapsing its independent domain. ADR-055 governs the current navigation state.

**Reason:** Athletes shares canonical HOOMA identity but has different sports-community lifecycle and authorization from neighborhood HOOMA Communities and football Teams. Independent ownership prevents recreating the Community-type hierarchy bug fixed by ADR-053.

## ADR-055 — Current navigation and Home information architecture

**Decision:** Current permanent bottom navigation is exactly `Home | Play | Watch | HOOMA | Athletes`. Pitch remains a standalone `/pitch` product and a Home gateway. Current Home gateway is exactly `HOOMA | Teams | Pitch | Places | Ride | Requests`.

The internal Home gateway identifier may retain the legacy `spots` name while the visible current label is `Places`; that implementation detail does not create a second Place domain. Watch may continue to use `Spots` as Watch-owned product language independently.

This supersedes only the old navigation/Home-IA portions of ADR-011, ADR-036 and ADR-048, and the “bottom navigation unchanged” scope statement in the original ADR-054 implementation. It does not alter Pitch ownership, Places ownership, ADR-053 creation hierarchy, or Athletes domain independence.

**Reason:** Merged source and navigation contract tests intentionally changed the current IA. Documentation must not direct later agents to revert those source-backed product decisions.

## ADR-056 — Athletes Founder Photo Board

**Decision:** Athletes owns a private durable Photo Board for one `AthletesCommunity`. Only an active same-community `FOUNDER` may upload or delete. Active `MODERATOR` and `MEMBER` memberships may view but may not upload or delete. Outsiders, public/anonymous users, memberships from another Athletes community, and archived Athletes communities are denied active Photo Board access.

Athletes owns durable Photo Board metadata in PostgreSQL. Photo bytes use the shared `packages/storage` / `ObjectStorage` transport, while `packages/media-processing` owns only the mechanical `PHOTO_STANDARD` transform and typed media-key planning. Accepted JPEG/PNG/WebP uploads up to 5 MiB are normalized server-side to the WebP `master` variant with a maximum 2048px edge and no enlargement before persistence, and metadata records the stored optimized descriptor. Founder deletion removes the canonical AthletesPhoto record transactionally and queues the existing Athletes object-reconciliation OutboxEvent so Worker cleanup owns eventual object removal. Photo Board remains separate from Whistle and does not create a generic Media domain or social-feed lifecycle.

The current product has no captions, likes/reactions, comments/replies, albums, manual ordering, moderator/member curation, or public board.

**Reason:** Keep durable Athletes member media inside Athletes ownership while reusing shared object transport, preserving least privilege, preventing cross-community access, and keeping Photo Board separate from Whistle and generic Media.

## ADR-057 — Athletes private Calendar ownership and lifecycle locking

**Decision:** Athletes owns `AthletesCalendarEntry` as member-private durable schedule data separate from the canonical Event/Play/Watch lifecycle. Active same-community Athletes members may read bounded Calendar ranges with row-bounded stable cursor pagination. Only the active same-community Founder may create, edit, or cancel entries. Reads use ordinary member authorization and do not acquire the Athletes lifecycle row lock. Founder Calendar mutations reuse the existing Athletes community `FOR UPDATE` lifecycle lock and recheck active Founder authority in the same transaction. New-entry timezone defaults come from the phone/browser-resolved IANA timezone, with UTC fallback only when the runtime cannot provide a valid IANA timezone.

**Reason:** Keep private Athletes coordination in one owning domain, prevent Event/Play/Watch coupling, align documentation with the actual lock boundary, and make archive-versus-Founder-Calendar-write behavior deterministic.

## ADR-058 — Athletes Calendar RSVP

**Decision:** Athletes Calendar owns `AthletesCalendarRsvp` directly rather than reusing generic Event RSVP. Statuses are `GOING | MAYBE | NOT_GOING`; `(calendarEntryId, userId)` is unique; changing status updates the same response; only an active same-community Athletes member may set/change a response; cancelled entries reject further changes; Calendar reads expose the viewer response plus aggregate counts without attendee identity lists.

ADR-059 supersedes only ADR-058's original exclusive RSVP lifecycle-lock rule and defines how retained RSVP rows behave in current aggregates.

**Reason:** Private Athletes attendance intent has different lifecycle semantics from Play/Event capacity and waitlist RSVP, so it remains Athletes-owned.

## ADR-059 — Athletes Calendar RSVP concurrency and active-member counts

**Decision:** RSVP writes use a shared Athletes community `FOR SHARE` lifecycle guard in the same transaction as active-membership, same-community entry, cancellation, and upsert checks. Independent RSVP writers may therefore proceed concurrently. Existing archive/member-removal/Founder Calendar mutations retain their exclusive `FOR UPDATE` guard and conflict with in-flight shared RSVP guards. RSVP rows remain durable when membership ends, while current aggregate counts include only Users with an active same-community AthletesMembership; cancelled entries use the same current-active-member count semantics and are not treated as cancellation-time snapshots.

**Reason:** Remove unnecessary community-wide RSVP serialization without weakening lifecycle correctness, and keep historical responses from inflating current participation counts after membership ends.

## ADR-060 — HOOMA Help domain ownership: Requests, FundMe and Donations

**Decision:** HOOMA Help is one product family with three independent owning domains presented through `Requests | FundMe | Donations`. Requests, Fundraising and Donations each own their implemented vertical slices. A Help overview may compose visibility-aware read models but never becomes a second business owner.

Requests remains the only owner of `HelpRequest`, private `HelpRequestResponse` coordination and Request media. The Requests UI target uses `Sport | Community`, real server-side search, taxonomy-driven quick/advanced filters, readable `#F7F7F7` descriptive copy, accessible expandable feed cards, canonical detail/response/lifecycle states, and later Play/Athletes projections over the same HelpRequest records. No `PlayRequest` or `AthletesRequest` persistence is created.

FundMe is Fundraising-owned. Its initial support methods are **Cash and Crypto only**. Cash/Crypto are manual/confirmed contribution coordination and accounting records; only confirmed contributions affect campaign progress. Crypto destinations are public network/token/address tuples and never private keys or seed phrases. No credit/debit-card, Stripe-style, Visa/Mastercard/Amex or Telegram-Stars checkout is part of this FundMe program.

Donations is Donations-owned and means free physical-item giving. It mirrors Requests at the discovery/UI level with `Sport | Community`, search, taxonomy filters, readable cards and detail/claim lifecycle, but it does not reuse HelpRequest persistence. Donation offers may have up to four photos. Financial donations belong to FundMe; a generic service marketplace is not created by this decision. Community donation taxonomy remains physical PRODUCT taxonomy and must not copy non-item Request concepts.

Shared Help concerns may be extracted only as narrow reusable boundaries: live publisher/audience authority, canonical taxonomy where semantically shared, Identity presentation, object-storage transport, image-processing primitives, outbox/Worker and visibility-aware overview read ports. Shared infrastructure must never collapse the three business domains.

Canonical Requests, Fundraising and Donations behavior is owned by their respective modules, contracts, persistence and routes. Fundraising stores integer minor-unit goals and contribution amounts, derives raised totals only from confirmed contributions, and writes contribution transitions to immutable audit events. The current schema has no budget-item model. Its managed campaign cover uses master-only `PHOTO_STANDARD` processing, Fundraising-scoped keys and reference-checked Worker cleanup.

**Reason:** The product owner explicitly authorized the full Help program while requiring clean domain ownership, no duplicate schemas/services, no fake payment or donation mechanics, readable mobile-first UI and strict current-source/no-drift execution.

## ADR-061 — Cross-domain ownership through narrow capabilities

**Context:** HOOMA's owning domains sometimes need foreign facts, authorization or coordinated workflows. Broad service/repository dependencies and direct foreign persistence mutations blur ownership and couple otherwise independent domains.

**Decision:** Domains own. Narrow capabilities ask. Orchestrators coordinate.

- Every durable product concept has one canonical owner. That owner retains its business rules, lifecycle, domain authorization, repositories and canonical persistence writes. Foreign keys and references do not transfer ownership.
- A consumer uses the narrowest sufficient explicit consumer-specific application capability for foreign facts or authority. Readers, authorizers, resolvers, notifiers and narrow access ports are valid shapes; no universal interface shape is required. Complete foreign application services or repositories must not be dependencies when a smaller capability satisfies the requirement.
- Application/domain code must not import another domain's infrastructure implementation. A domain must not directly mutate another domain's canonical persistence.
- Transaction or atomicity requirements do not transfer ownership. Multi-domain consistency uses an owner-controlled transaction-capable boundary or explicit orchestration, with canonical writes remaining under their owner's control.
- Orchestrators coordinate participating domains without absorbing their policy, authorization, repositories, lifecycle or canonical persistence ownership.
- Bootstrap/composition wiring may connect concrete owner implementations to narrow interfaces. Wiring does not confer business ownership.
- Shared packages may provide genuinely shared primitives, but must not hide business ownership. EverythingService, universal cross-domain repositories, generic permissions gateways, duplicate canonical services, second persistence owners, parallel business models and competing sources of truth are prohibited.

**Enforcement:** `scripts/architecture-check.mjs` detects specific source patterns; it does not automatically prove arbitrary semantic ownership. It rejects application/domain imports of foreign infrastructure and exact broad import regressions in the protected Teams, Events, Pitch, Gear Up and Whistle consumers. Its Gear Up repository guard rejects direct `tx.place` calls to `create`, `createMany`, `update`, `updateMany`, `upsert`, `delete` and `deleteMany` in `prisma-gear-up.repository.ts`; canonical Place moderation remains delegated to the Places-owned `reviewPendingPlace` transaction boundary. Legitimate narrow application ports, cross-domain readers/authorizers, explicit orchestration, composition-root wiring, Place reads and returned relation fields remain allowed. Existing exact AppError import grandfathering remains separate unresolved transport debt.

**Consequences:** Future cross-domain work must identify the owner, consumer, exact capability, read/authorization/write nature, persistence owner and transaction requirements. Prefer consumer-specific interfaces over universal gateways. Migrate existing broad dependencies incrementally while preserving behavior rather than through a big-bang redesign. Unclear ownership is a stop condition, not permission to invent a shared business owner.

## ADR-062 — Domain-selected PHOTO_STANDARD variants

**Decision:** Shared media-processing mechanics accept an optional `requestedVariants` selection for PHOTO_STANDARD. Omission preserves master/card/thumb. An explicit selection must be a nonempty, duplicate-free subset of master/card/thumb and is normalized to that canonical order; malformed runtime values and PageBanner selections are rejected. Master may be omitted only by explicit trusted business-domain server policy, never by a new client-controlled upload parameter. Only requested variants are encoded, with unchanged validation, dimensions, qualities, orientation, metadata and caller-provided byte-limit semantics.

Explicit processing results carry `selectedVariants`. The existing key planner and writer resolve that same set without changing object-key identity or format. Legacy/default results without selection require the full profile. The writer validates the complete output set before any PUT and rejects missing, duplicate or unexpected outputs. Write failures distinguish all selected planned keys from confirmed written descriptors and cleanup information; a rejected PUT does not prove that no bytes were stored.

Business domains retain authorization, metadata, delivery and lifecycle ownership. A domain adopting the writer must establish durable reconciliation responsibility before object writes and use its existing reference-safe Outbox/Worker path for abandoned or retired objects. The shared writer does not commit business metadata, delete objects or introduce a cleanup owner. Athletes Photo Board explicitly selects master only and retains its existing adapter return shape, one-object persistence, permissions, signed delivery, upload intent and cleanup. Requests explicitly selects master only to preserve its single `HelpRequestImage` object record; new uploads use the typed `REQUEST_PHOTO` namespace and the existing Request preparation/replacement Outbox lifecycle. The Request Worker validates configured scope, Request identity and current references, while legacy Request keys remain supported for compatibility. Existing master-only records and legacy keys remain readable without migration or backfill. PAGE_BANNER_STANDARD is unchanged; other entity-photo adoptions remain separate work.

**Reason:** Avoid encoding outputs that a domain discards while preserving compatible defaults, canonical domain ownership and bounded shared mechanics. This decision does not require a new dependency, schema, MediaAsset owner, storage abstraction, queue or Worker.

## ADR-063 — PageBanner ownership and bounded initial slice

**Decision:** PageBanner is a PageBanner-owned metadata and media lifecycle, exposed through Platform Admin routes and a public read projection. The initial placements are the eleven approved page-name `PAGE_TOP` IDs: HOME, PLAY, WATCH, HOOMA, TEAMS, PITCH, PLACES, REQUESTS, GEAR_UP, RIDE and ATHLETES. A placement stores zero to three ordered slides and an Admin-only enabled flag; disabling preserves stored slides. Slides use shared object storage and `PAGE_BANNER_STANDARD`, may be decorative or informational, and may have no destination, an internal HOOMA destination or a validated external HTTP(S) destination. All Admin mutations use the canonical AuditWriter and existing outbox/Worker cleanup pattern. Rotation, pause/play controls and initial artwork remain frontend/content work.

**Reasoned deletion refinement:** The existing Platform Admin slide DELETE route and `deleteSlide` owner transaction require a trimmed, non-empty reason up to 1,000 characters. The existing `PAGE_BANNER_SLIDE_DELETED` audit action records the reason in metadata in the same transaction as slide-reference deletion and the existing cleanup Outbox event. Validation uses one shared contract at HTTP and service boundaries. The Admin control collects the reason before submitting the same route. Authorization, PageBanner persistence ownership, cleanup Worker, and AuditWriter ownership do not change; this is the first bounded ADM0 adapter, not a global media moderation queue or authority.

**Delivery refinement:** Metadata freshness and artwork-resource lifetime are separate concerns. Metadata continues to revalidate after 15 seconds; enabled metadata is not extended to four minutes to retain images. The existing media identity supplies the public opaque artwork version, allowing resource reuse only after current metadata confirms unchanged eligible artwork and while the retained signature is safely valid. Successful local Admin mutations invalidate both metadata and prepared resources. Forced reads bypass reuse, and disabled, removed, replaced or failed artwork cannot be revived by a late completion. Preparation remains optional and bounded; active navigation never waits for background preparation and the mounted image still loads and decodes before reveal. The existing database, bucket, authorization and cleanup owners remain unchanged.

**Active-first scheduling refinement:** Optional session preparation starts only after the current mounted banner is decoded and has had a visible frame, or settles empty, disabled or failed. A fresh active lifecycle closes the gate before new unrelated metadata or queued-image starts; identity-guarded settlement/cleanup prevents stale routes and StrictMode replay from reopening it. Existing in-flight requests may finish. The active image bypasses the background slot and promotes a matching queued/running preparation without duplicate image identity. A stalled active read/decode leaves optional preparation paused rather than introducing a new timeout or blocking regular page controls. Non-banner routes skip unrelated startup preparation. No metadata TTL, immutable delivery, variant, layout-placeholder or Admin lifecycle policy changes.

**Versioned delivery refinement:** Public PageBanner artwork is delivered through a stable PageBanner-owned API route keyed by placement/media identity/variant, using the existing private ObjectStorage port. Active canonical eligibility is checked before serving bytes or a conditional response. Only successful artwork responses receive a one-year immutable policy and content ETag; metadata/errors use no-store so the existing client freshness window is not compounded by HTTP stale serving. Updated clients explicitly negotiate immutable delivery and receive null expiry rather than a fabricated signature lifetime. Requests without this capability retain the existing five-minute signed delivery for already-open clients and independent Web/API rollout; no shared signer policy is changed. New media identity changes the URL; outbox/Worker retirement stays unchanged. Public cached bytes cannot be revoked by Admin mutations, while display eligibility still comes from current metadata. This delivery change addresses repeat downloads, not cold metadata latency or loading layout.

**Initial-entry and SPA reuse refinement:** Home is statically imported so `/` and `/telegram` can mount `HOME_TOP` without waiting for a lazy Home chunk. Exact canonical page roots resolve to their existing placement IDs for shell and Home Gateway prefetch; nested routes do not inherit a parent placement. Standard Home Gateway clicks use the existing router and preserve anchors for modified/middle clicks. Within the stable PageBanner API instance, a synchronous metadata peek is permitted only while its 15-second freshness and signed-artwork safety checks pass. A retained, successfully decoded image may render immediately after a route switch only when that current metadata still confirms the same eligible slide and selected URL. Otherwise the mounted image follows the existing load/decode reveal gate. Retaining image bytes does not extend metadata freshness or override Admin disable/delete/replace state.

**Reason:** Implement the explicitly approved Step 12 decisions without creating a generic Media domain, duplicating Platform Admin authorization, exposing storage keys publicly or coupling unrelated product domains.

## ADR-064 — Places typed master media with legacy compatibility

**Decision:** Places adopts shared `PHOTO_STANDARD` processing for managed gallery uploads and explicitly selects only the WebP `master` variant. New objects use the configured-scope typed `PLACE_PHOTO` namespace. The canonical `PlaceImage` row gains nullable internal `objectKey`; new managed uploads persist the exact planned/written key, while existing rows remain unchanged and use the exact historical `place-images/{placeId}/{imageId}` fallback for delivery and cleanup. Public Place image DTOs and canonical delivery URLs do not expose storage keys.

Places remains the sole business owner of media authorization, gallery limits and ordering, `PlaceImage` persistence, delivery and reconciliation. Its existing preparation OutboxEvent records the exact planned key before storage writes, and publication consumes only the matching unexpired, unclaimed intent in the canonical Place transaction. Replacement and deletion queue the persisted typed key or historical fallback. The Places Worker accepts only the exact historical key or the configured-scope typed master key for the same Place/image identity and preserves current references by persisted key, gallery identity or canonical delivery URL. External URLs never acquire an object key or trigger physical deletion. No data backfill, second media owner, new endpoint, queue, timer, scheduler or frontend contract is introduced.

**Reason:** Reuse the established shared image mechanics and typed-key safety without moving Place policy or persistence into a generic Media domain, while preserving all historical rows and public behavior during incremental adoption.

## ADR-065 — Ride vehicle-photo durable reconciliation

**Decision:** Ride keeps its existing single `RideOfferVehiclePhoto` owner, original submitted bytes, normalized original MIME, EXIF, public read behavior and `ride-offer-vehicles/{rideOfferId}/{photoId}` object-key convention. Before PUT, the Ride repository records a delayed Outbox reconciliation intent for the exact planned key. Successful metadata adoption consumes that pending intent in the same transaction as the one-photo transition and queues any replaced key there. Photo deletion queues cleanup in the same transaction as metadata removal.

The existing Ride cleanup Worker and Outbox retry engine remain the only cleanup path. The shared Ride contract owns the existing topic and payload validation. The Worker accepts only an exact legacy Ride key whose parsed offer/photo identity matches the current payload, supports already-pending historical payloads, and checks `RideOfferVehiclePhoto.objectKey` before physical deletion. No schema, endpoint, queue, timer, storage namespace, generic Media owner, image transform, variant or frontend behavior is introduced.

**Reason:** Close the crash windows around object writes and metadata transitions while preserving current Ride media semantics and ownership without expanding the approved slice.

## ADR-066 — Watch Cultural poster stays with its proven Event subtype owner

**Decision:** The first bounded Watch/Event media packet migrates only the single optional poster
owned by `WatchCulturalEventDetails`. Existing external HTTP(S) poster URLs remain supported. New
JPEG, PNG and WebP uploads up to 5 MiB use shared `PHOTO_STANDARD` master-only processing and the
configured-scope `WATCH_MEDIA` namespace with `eventId` as owner identity. The Cultural details row
stores the canonical public poster path plus nullable internal media ID, object key, WebP content
type and size descriptor.

The existing Event creator and verified canonical Place-owner rule authorizes poster mutation.
Public byte delivery reuses current public Cultural Event eligibility. A delayed exact Outbox intent
is committed before PUT; adoption locks the Cultural details owner, consumes only an exact
unclaimed/unexpired intent and queues any retired managed object transactionally. External
replacement and removal clear the managed descriptor and queue the same exact cleanup. The Worker
validates topic, configured scope, Event/media identity and master variant, then preserves any
current media-ID or object-key reference before removal.

Canonical Place venue photos remain Places-owned, `WATCH_TOP` remains PageBanner-owned, the Watch
stub remains a static UI asset, and Match team-logo URLs remain a separate
`WatchEventDetails` packet. No generic Event-media persistence, service or cleanup owner is created.
Therefore this decision closes only the Cultural poster packet and does not claim all Watch/Event
assets are migrated.

**Reason:** Adopt the proven single-image owner safely while preventing Place, PageBanner, static
brand and Match-logo assets from being collapsed into an invented generic Event media model.

## ADR-067 — Watch Match logos remain side-owned by WatchEventDetails

**Decision:** Match team-one and team-two logos remain independent optional media slots on the
existing `WatchEventDetails` owner. External HTTP(S) URLs remain supported. New JPEG, PNG and WebP
uploads up to 5 MiB use `PHOTO_STANDARD` master-only WebP processing and configured-scope
`WATCH_MEDIA` keys owned by the Match Event. Each side stores its own media ID, exact object key,
content type and size. Creator-only mutation prepares exact delayed Outbox intent before PUT,
adopts the selected side transactionally and schedules replaced/removed managed bytes through the
existing Worker. Public byte delivery verifies current public Match eligibility and the exact
side/media identity. Public projections omit internal storage descriptors. No generic Event-media
owner is introduced, and Cultural poster policy remains independent.

**Reason:** Add managed Match-logo lifecycle to its proven canonical owner while preserving external
URL compatibility, separate team slots, current Event authorization, and safe cleanup.

## ADR-068 — Canonical Place detail maps use deferred OpenStreetMap raster tiles

**Decision:** Places detail may render a read-only MapLibre map from the canonical Place latitude
and longitude using OpenStreetMap's standard raster tile endpoint. The generic renderer is shared
under the frontend `maps/` package; Places owns the `PublicPlaceSummary` adapter, and Pitch reuses it
through `PublicPitch.place`. External venue maps and failure fallback use OpenStreetMap. Gear Up shop detail and canonical Pitch selection on Events can expand this same Place renderer on demand.
Load MapLibre near the viewport, keep OSM attribution visible, disable wheel zoom unless explicit
controls are used, and support accessible zoom controls. Missing coordinates show a clear message;
zero coordinates remain valid. Place detail inserts the map after upcoming Watch events and before
Place management; Pitch inserts it below Contact venue actions as the shared on-demand
`VenueDirections` control (Pitch-owned `PitchDirectionsService` over `ApprovedPitchReader`: a
public approved-Pitch venue read and a member-only routing read). Routing is bootstrapped without a
provider, so no distance or duration is shown or estimated and the UI states that directions are
unavailable; metrics appear only when a provider returns a real route. The GPS-first journey is
offered only to a signed-in viewer (the session is checked only when routing is available), so a
guest is never asked for location merely to receive a 401. Historical scope: the original Place
map slice excluded geocoding, location permission, provider keys, a tile proxy, Place/Pitch API or
database changes and a new domain owner; those exclusions describe that slice only and are
superseded for Pitch detail by the Pitch directions extension above, which adds the two Pitch-owned
directions reads and the shared GPS-first journey but still adds no provider key, tile proxy,
database change or new domain owner. Ride was outside this original decision; the later Ride
extension is specified below.

**Reason:** Add useful in-page venue context while retaining canonical Places ownership, existing
directions, shared Web/Telegram presentation and current Ride privacy boundaries.

**Event directions extension:** The member Events router checks existing Event visibility before resolving an active Event's approved canonical Place. Directions take only a user-supplied starting point, require a driving provider, and recheck current access and venue coordinates before releasing a result. No provider is configured by application bootstrap. With routing unavailable, viewers can open the venue map without granting their location. Personal route geometry, when supplied by an authorized driving provider, is drawn over the shared street tiles (owner decision, 23 Dec 2026). The design preserves public Watch listing and existing Play invitation rules.

**Place directions extension and shared venue-directions flow:** Places owns `PlaceDirectionsService` over its approved public Place read, with the same public venue read and member-only routing read as Pitch. Routing owns the single `calculateVenueDirections` flow (origin then venue, bounded deadline, venue re-read after the provider await, result dropped if the venue moved, access was lost or the request ended); Places, Pitch, Events and Athletes call it and keep their own authorization and venue resolution. It replaces the three previous per-domain copies. Each domain keeps its existing loss-of-access behaviour (Events and Athletes keep their typed refusal; public Place and Pitch data report "unavailable"). No new provider, key, tile proxy or permission is introduced. Gear Up shop detail uses the same flow through Gear Up-owned `GearUpDirectionsService` over its public-shop read. The HTTP read pair (`routing/http/venue-directions.routes`) and the front-end `SignedInVenueDirections` control are shared by Places, Pitch and Gear Up and own no business rules; the Place-to-venue mapping is `directionsVenueFromPlace`.

**Nearby discovery for Places and Gear Up:** `@hooma/contracts/geolocation/nearby` owns the shared primitives (explicit position schemas, the bounds filter used by Pitch search and Places, true-radius trimming and whole-set `nearestFirst` ordering). The device position is sent only in a private no-store POST body and is never persisted or logged. Places nearby is radius-based (bounded candidates, trimmed to the true radius, nearest first). Gear Up discovery has no radius: with a position, the eligible set (all existing shop/product filters and public eligibility applied) is ordered by distance across the whole set before the page is cut, so a result is never "nearest within an already truncated list". Products are as close as their canonical shop Place; products without a located shop follow, in the default order. Both reads apply the full public eligibility, so a record that loses it between them is dropped rather than shown. The scan is capped at 5000 eligible rows in the default order (most recently updated shops, featured then newest products): beyond that, distance ordering covers only that window, which is an accepted bound until an SQL distance order is justified by real volume. Only the requested page is loaded in full; the product cursor is the offset into the distance ordering. Gear Up discovery is unfiltered by default and one filter state serves Stores and Products; Nearby uses the canonical Global Maps device-location session (one fresh read on user action, or on mount only when the browser already reports permission as granted), with no background tracking.

**Gear Up owner product management (frontend only):** the owner catalogue screen (`/athletes/gear-up/shops/:placeId/manage`) consumes the existing authenticated Gear Up management routes through the Gear Up front-end API; it adds no backend mechanism, authorization rule or contract. Ownership is decided only by the server (`canManage`); the shop detail page probes the managed read to decide whether to show the entry link and treats any failure as "not a manager". Product photographs use the existing Gear Up product-image routes (Global Media): the client only validates type and size for early feedback, and the server stays the authority on limits, storage and cleanup. The first photo is the product cover, as defined by the API.

**Product-owner-approved extension:** Ride offer detail may use the shared renderer through a
Ride-owned public map-location projection. It resolves approved canonical Place coordinates
(direct Place destinations or an Event's linked Place) and confirmed Ride-owned custom offer
destinations. It keeps coordinates out of the ordinary public offer projection, does not geocode
custom labels, and leaves exact meeting-point access behind existing Ride authorization. Custom
request coordinates are owner-only. The existing public map-preview image remains the fallback.

**DR-08.1 extension (Product Owner D8/CF-2/D5):** a single Request read carries the same Ride-owned
public destination map location (one shared resolver; Event PUBLISHED/COMPLETED, approved
non-archived Place, or confirmed custom destination) for the public, Community-audience and owner
views. Exact private pickup coordinates, private GPS and route geometry are never projected to
anyone but the owner, and no route, distance or ETA is invented. Private Ride
maps use the same public street tiles as every other map (owner decision, 23 Dec 2026). The explicit
owner-shared meeting point for the selected driver (CF-7) is implemented as owner consent on the existing `RideRequestDriverResponse` record (`meetingPointSharedAt`, no new table, renderer or
routing mechanism); without that consent the restrictive policy (drivers never see the private pickup) holds.
Event and Place eligibility predicates are shared with the Offer reader in one Ride-owned module; a
Request additionally never projects the venue of a private Play event; the Offer public map-location read now applies the same shared rule (venue, coordinates and venue-derived search text withheld), aligning Offer geography with canonical Event visibility. Each single Request detail
read runs in one RepeatableRead snapshot because Prisma loads the Event/Place relations in separate
statements. The map expand/collapse remount is a temporary workaround; proper container-resize
handling is a recorded Global Maps dependency, not a Drive-specific lifecycle.

## ADR-069 — Pitch records owner-confirmed offline payment receipt

**Superseded in part (ADR-080):** the Cash 24-hour automatic release below is retired; owner receipt assertion is unchanged.

**Decision:** Pitch does not process booking payments. A customer selects Cash or payment by phone,
then pays the verified Pitch owner outside HOOMA. A positive-price `PitchBooking` begins as
`UNPAID`; only its verified Place owner may confirm receipt and move it to `PAID`. A zero-price
booking is `NOT_REQUIRED`. The booking row owns this narrow method and receipt state because no
canonical Payments implementation exists and no payment transaction, ledger, provider or
settlement is being created. The customer cannot assert that their own booking is paid.

Only unpaid Cash reservations use the approved deadline: cancel and release exactly 24 elapsed
hours before `startsAt`; payment by phone has no Cash deadline. Booking/resource locking arbitrates
owner confirmation against automatic expiry. Owner receipt changes and cancellation are written
to the existing audit history, with customer notifications delivered through existing
notification/Worker capabilities. This Pitch decision does not select or change payment rails for
other product domains.

**Reason:** Record the verified owner's manual receipt assertion within Pitch while keeping
payment execution outside HOOMA and preserving one booking authority.

## ADR-070 — Pitch effective ownership and listing-edit policy

**Decision:** Preserve `Place.submissionOrigin` and `suggestedByUserId` as historical provenance. The
directory source is a read projection: active verified Place ownership yields By Owner; without
active ownership, original `OWNER` or `FANHUB` provenance is shown, and unknown history remains
Source pending. Claim approval changes only the effective classification and active ownership
authority. When the last active ownership is revoked, classification falls back to provenance.
Submission origin alone never renders a verified-owner badge. Directory, detail and availability
search share this projection. Active ownership suppresses Pitch claim invitations and prevents a
claim query parameter from reopening that UI; existing Places claim and administrative review
authority remains canonical.

Before active verified ownership exists, the original publisher can edit public Place details and
Pitch summary text for their approved Pitch, whether it began in FanHub or By Owner and regardless
of approval timing. Places owns Place metadata and enforces the narrow permission transactionally;
Pitch owns summary text and its audit. This does not grant publisher access to Pitch operations,
resource rates, schedules, reservations, private booking details, or receipt confirmation. After a
different user becomes active verified owner, that owner controls the listing and the publisher
retains attribution only. If publisher and verified owner are the same user, existing owner
permissions apply. Platform Admin authority and Global Media mechanics remain unchanged.

**Reason:** Keep immutable submission history distinct from current ownership while allowing the
person who created an unclaimed listing to correct its public facts without creating shared
ownership, a second Place, or operational authority.

## ADR-071 — Pitch public calendar uses privacy-safe availability projections

**Decision:** The customer Pitch detail calendar uses a Pitch-owned public month projection with
only per-date availability state and open-slot count, plus a selected-day schedule projection with
`AVAILABLE`, `OCCUPIED`, `BLOCKED`, `ELAPSED`, `UNAVAILABLE`, and `CLOSED` states. Only available
slots expose resolved hourly rate, complete slot price, and currency. Public responses expose no
reservation identity, customer, payment state/method, or internal block reason. Both month and day
projections use the existing Pitch schedules, rate rules, conflict reads, and canonical quote policy;
resource-specific availability search reads the selected resource directly. Reserve links carry the
selected venue, field, date, and time into the existing authoritative quote and booking flow, which
still requires explicit customer confirmation. The owner calendar remains the authorized view for
booking and payment operations and displays current hourly and full-slot prices for available slots;
booked amounts remain their persisted quote snapshots. The shared calendar-grid presentation
retains theme tokens and semantic status colors.

**Reason:** Give customers useful field/date discovery without making owner calendar or private
reservation facts public, and connect calendar selection to the existing booking authority.

## ADR-072 — Drive shortcuts are entry points over the single Ride engine

**Decision:** The Ride gateway is presented as Drive and keeps one homepage. Its shortcut containers are predefined choices, guidance and restrictions over the existing Ride Offer and Ride Request workflows, the shared discovery surfaces and My Rides. Shortcuts do not introduce separate Ride forms, endpoints, services, controllers, persistence models or a second Ride domain. Restrictions a shortcut imposes, such as football-only destinations for Match Day Ride or eligible HOOMA destinations for HOOMA Places, are enforced by the canonical Ride backend, never by the presentation alone. A shortcut is shown as a working entry only when its rule is implemented; otherwise it is a non-interactive card with the same structure. Match Day Ride is a request shortcut on the existing MATCHDAY request form with a To The Game / Off The Game choice: To The Game restricts destinations to HOOMA Pitches, a published Watch football Event or a manually located Stadium, and Off The Game restricts pickups to the same three choices. The canonical Ride backend enforces both restrictions from a persisted `matchDayLeg` that is immutable after creation. Pitch eligibility is read through a narrow Pitch-owned port, never from Pitch tables by the Ride domain. Pitch and Event pickups and destinations are stored as canonical Place/Event references (see CANONICAL_MODEL §21) so editing and eligibility re-checks use the same authority. Ordinary GENERAL and MATCHDAY rides without a leg keep their existing rules. Match Day creation and editing of a persisted journey leg keep the MATCHDAY context with no context selector, and the direction is immutable after creation. Pick Me Up is a current-location request: every acquisition replaces any earlier confirmed or pending point, and only an explicitly confirmed fresh fix can be submitted. Endpoint restrictions that the Match Day leg cannot express are one nullable, immutable `endpointPolicy` on the request (`HOOMA_PLACE_DESTINATION`, `HOOMA_PLACE_PICKUP`, `CURRENT_LOCATION_PICKUP`), valid only on GENERAL requests and never combined with `matchDayLeg`; `matchDayLeg` remains the sole Match Day direction. Presentation-only shortcuts are not persisted, historical rows stay null with no inferred classification or backfill, and the server cannot prove GPS provenance from coordinates. The homepage shows Match Day Ride, Share a Seat (the ordinary Offer form) and Request a Ride (the ordinary request form), both presentation-only entries in the page's scoped context, HOOMA Places and Pick Me Up. The Split Gas card, the Offer Ride Services card and the On My Way card, which duplicated Share a Seat, are removed, not hidden. Their retired links open the ordinary Share a Seat or request form in the `GENERAL` context and keep no retired branding. Split Gas is a form-only Share a Seat creation preset over the existing CASH and TOTAL terms, requiring an explicitly entered total; it stores no subtype and creates no route. A past-route suggestion on the homepage is also only an entry point: it opens the same forms with a route read from the member's own My Rides records and stores nothing itself.

Presentation follows the same ownership. Each specialized shortcut (Match Day Ride, HOOMA Places, Pick Me Up) names its own journey section, with its direction choice first, and does not wrap its fields in the generic TRIP section. Ordinary Request a Ride and Share a Seat forms render no TRIP heading. The generic Matchday/Anywhere Ride-type selector is obsolete under the Product Owner's clarification and is not shown on any create form; the stored context of a scoped or shortcut link is preserved, and an ordinary create defaults to GENERAL. The lower sections (passengers or seats, compensation, audience, details and submission) are shared by every shortcut and are not duplicated inside each one.

**Reason:** Different travel intentions need different defaults and validation, not different transportation engines. One canonical Ride owner keeps authorization, lifecycle, privacy, compensation and persistence in one place and avoids duplicate sources of truth as shortcuts are added.

## ADR-073 — Field pricing is the only editable Pitch price; the venue-wide rate is retained history

**Decision:** After a Pitch capability is approved, the only price an owner edits is per-field
pricing (base rate, currency and peak rules on each Pitch resource). The public "from" price is
derived from active field pricing; with no priced field the public surface says rates are being
set. The venue-wide `PlaceCapability.hourlyRateMinor/currency` remains a retained column: the first
application still submits it for App Admin review (it stays required for approval) and it is kept
as submission history, but no approved-owner UI edits it and no public surface presents it. The
legacy `PATCH /pitch/:placeId/manage` compatibility route is unchanged and unused by the web app.

**Reason:** Quotes, bookings, calendars and search charge field pricing only, so editing or showing
a venue-wide rate let owners change a price customers were never charged. Removing the column and
the approval requirement is a separate migration that needs its own approval.

**Follow-up (Phase B, stage 1):** applications and Add Pitch no longer submit or require the venue-wide rate; the database rule requiring it (`*_pitch_pricing_required`) is dropped; the legacy `PATCH /pitch/:placeId/manage` compatibility route is retained as a temporary adapter (Product Owner/NOUR decision): it accepts and ignores the retired rate/currency keys from older clients, keeps its verified-owner-only gate and its error codes (`VERIFIED_PLACE_OWNER_REQUIRED`, `APPROVED_PITCH_REQUIRED`, `PITCH_REVIEW_PENDING`), and delegates the write to the single listing-summary mutation. It is retired together with the column drop after a zero-call soak. The columns stay unwritten as history until a separately authorized migration drops them.

## ADR-074 — Venue time zone is detected from the device, never silently overwritten

**Decision:** Time zone is internal infrastructure, not a frontend feature: detection, storage,
conversion and daylight-saving handling are background responsibilities. This is a HOOMA-wide rule
that other domains adopt in their own milestones; Pitch applies it here.
Time zone detection is a background system function, not a registration feature.
HOOMA detects the device time zone and persists it through Places-owned contracts without asking
the owner; the Add Pitch form has no time zone, country or confirmation UI and registration is never
blocked by detection. (1) At registration, an owner Pitch submission carries an optional
`venueLocation` pair (country + IANA zone, validated by the Places contract) on the Pitch
suggestion, sent only when the device reliably implies one; it is applied only when a genuinely new
canonical Place is created, never to an EXISTING matched Place, and is rejected for FanHub
submissions. When detection is unavailable, ambiguous or a genuine UTC report (which has no single
country), nothing is sent and the venue stays unset. Moderation, ownership claim and identity rules
are unchanged. (2) In Manage Pitch, a verified owner's first visit initializes a venue that has
neither value through the existing `venue-location` route with `onlyIfUnset`, which the repository
enforces atomically inside the transaction that already locks the Place row: any existing country or
time zone (including a partly saved venue) is returned unchanged and nothing is written or audited,
so a stale page or a concurrent session cannot be overwritten. An exceptional correction (no flag)
remains available only behind a collapsed, 48 px "Advanced: venue time zone" control in venue management and
still replaces the values; background detection and its failures are never announced or blocking. The country is derived from the zone with the runtime's `Intl.Locale` data (aliases resolve
through their canonical zone); it is never guessed. `Place.timezone` remains the authority for
opening hours, bookings and calendars. Generic detection, IANA validation and region candidates live
in the neutral `packages/frontend/src/time/device-timezone.ts` (no Places dependency; Athletes
re-exports its resolver); Places-specific country validation lives in
`packages/frontend/src/places/venue-timezone.ts`. Limit: the device zone cannot be checked against
the chosen map point (the geocoder returns no country and no coordinate-to-zone data exists);
verifying a venue's zone against its map point is a future shared Maps/Places dependency, not part
of P5.

**Reason:** The time zone is a fact the system can detect; asking for it adds friction and errors,
while treating the viewer's device as the booking authority would break bookings across countries.

## ADR-075 — Selected-driver pickup sharing is owner consent on the existing response record

The Request owner's explicit consent to show the saved private pickup to the selected driver is one nullable column, `RideRequestDriverResponse.meetingPointSharedAt`, not a new table, renderer or routing mechanism. Consent is set and cleared only by the owner under the Request row lock, only for the live selection (response `ACCEPTED`, Request `MATCHED`) with a saved pickup, and is cleared in the same transaction as every status transition and every saved-pickup write. The Worker never expires a `MATCHED` Request with an `ACCEPTED` response and an `OPEN` Request cannot hold consent, so expiry cannot leave stale consent; reads additionally require selection liveness, so a stale value could not be read even if one existed. The driver's open coordination card re-reads authorization through the existing Ride lifecycle refresh (30 s and on becoming visible), and a pickup is cleared from the screen when a re-read starts and when it fails.

Deployment order and compatibility. The migration (`20261208120000_ride_request_meeting_point_share`) is a single additive nullable `ADD COLUMN` with no default, backfill, index or rewrite; it takes a brief metadata lock only. Order: (1) apply the migration, (2) deploy the API and Worker, (3) deploy the web/Telegram front end. The new API reads the column in every driver-response query, so it must not run before the migration. The previous API ignores the column and keeps working against the migrated database, so a rollback of API or front end needs no schema change and the column can stay. A new front end against an old API sees no `meetingPointShared`/`sharedPickup` (treated as not shared) and the share endpoints would be absent, so the API deploys first. Existing rows stay not shared; no consent is inferred from earlier acceptances. Applying the migration to any hosted environment still requires Product Owner authorization.

## ADR-077 — Ride Request Whistle participation and selected-response notices

**Decision (8 December 2026, Product Owner approved):** D11/D14 supersede the previous public-owner read-only and private selected-response notification-silent feature rules. The precise audience and lifecycle contract is in requirements §21.6. Offer-seat notices remain silent. Ride owns eligibility and live counterpart resolution; Whistle owns transient messages/session authors; Notifications owns recipient delivery, dedup and authorized navigation through existing Outbox. No parallel message/notification engine. Implementation and hosted migration/release remain separate gates.

## ADR-078 — Product evolution without architectural degradation

New explicit owner-approved feature decisions supersede stale product rules, with the affected canonical documents reconciled in the owning PR. Preserve historical decision context and identify superseded clauses; ask the owner about genuine unresolved conflicts before changing policy. Clean architecture, Global Media, Global Storage, Global Hardening, Global Maps, fair ownership, database integrity, privacy, dependency direction and one Web/Telegram product remain protected. This is not blanket implementation or release authority.

## ADR-079 — Global Maps V4 and approved product evolution

**Identifier note:** this decision was first drafted as ADR-076 and is renumbered ADR-079 to remove a collision with the open Notifications candidate's own ADR-076 (Ride Whistle audiences); ADR-076 is not used in this repository's documentation. The audience decision itself is recorded here as ADR-077.

**Decision (8 December 2026):** The Global Maps V4 driving-only plan governs future geographical work; earlier conflicting no-reverse selection instructions are superseded. MapLibre, OpenStreetMap and device GPS are the only approved geographic foundation, with OSM-compatible geocoding and OSRM selected for isolated driving-routing work. No Google geographic SDK, API, tiles, keys, links or fallback; unrelated authentication remains unaffected. No walking, cycling or multimodal routing in this scope. Full/Lite/GPS First are presentation/loading modes, not travel profiles.

Global Maps owns shared coordinate validation, GPS, picker/viewer, geocoding, provider policy and routing. Places owns canonical venue records; Pitch, Ride, Events, Gear Up and other consumers own business eligibility, persistence and authorization. Use existing modules and narrow ports; no parallel renderer, GPS watcher, provider or business authority. A single confirmed selection saves the coordinate pair and readable label; no mandatory second tap after successful GPS. Cancellation/stale results preserve confirmed state. Nearby reads are bounded; interactive maps load on demand. Genuine driving geometry, distance, duration and ETA only; no fabricated road metrics or schematic presented as geography.

**Activation boundaries:** General Maps work remains suspended by owner, except for the explicitly resumed Global Device GPS completion: reuse `packages/frontend/src/maps/device/` and the original shared picker, reconcile eligible existing consumers and the approved initial profile permission request without adding a permission policy, persistent consent authority or background tracking. Keep this work separate from Notifications and inherit the independently owned picker readiness correction after integration. Preserve the integrated #546/#556 baseline and bounded later consumer changes. Resize handling, full physical/Telegram acceptance and production OSRM activation are open. Marker-only private preview is not final visual acceptance. The rejected proxy approach is not approved. **Privacy boundary unchanged:** the supersession of the earlier no-reverse selection wording does not relax private pickup privacy. Any reverse lookup of a private coordinate must be an authenticated, explicit, no-store, cache-bypassing, disclosed request whose address text and coordinates are not logged; exact pickup stays requester-only except the owner-consent selected-driver read of ADR-075. Proposed dedicated 3 GB graph storage is separate from hooma-media, PostgreSQL and Redis; provisioning, hosted gateway, log redaction, provenance and resource acceptance require separate approval. No automatic tracking or private disclosure. CF-7 consent remains Ride-owned.

**Runner tracking (owner, 24 December 2026):** for Arena Runner v1 the owner approved, despite the suspension above, shared position following and track views in `maps/`: screen on, no background tracking. The training domain owns the run; the shared layer stores nothing. Telegram following is not yet proven on a device.

## ADR-080 — Pitch reservations are owner-confirmed; nothing future is released automatically

**Decision (9 December 2026, Product Owner):** The venue owner is responsible for a Pitch reservation because the owner earns the money. A reservation holds its slot and leaves the public Pitch page at once; it never releases automatically while the game is in the future. It frees only when the verified owner cancels it (for example no payment or an unreachable customer) or the customer cancels it before `startsAt`. The owner is notified of each new reservation, contacts the customer, collects payment outside HOOMA and **confirms** it; confirmation (`confirmedAt`) is separate from `MARK_PAID`. A callback phone is mandatory and server-validated; it is visible only to that customer and the verified owner. A customer holds at most three unconfirmed future reservations (abuse guard, because holds no longer expire). After `endsAt` the worker closes each reservation idempotently: confirmed becomes `COMPLETED`; unconfirmed becomes `CANCELLED` with `VENUE_NEVER_CONFIRMED`, which is neither a played game nor a customer no-show. Only the verified owner may record a no-show on a confirmed reservation, within seven days after it ends; that creates one `PitchNoShowWarning` shown privately to that customer as **Previous No Show** for 28 days after the latest warning. The warning never blocks booking and is never produced by venue inaction. Amendment (10 December 2026, Product Owner): Play's Player Card shows a yellow-card indicator while a warning is active, through a narrow Pitch-owned reader (`playersWithActiveNoShowWarning`) kept independent of the attendance rate; it reveals no reservation, venue or date, and the warning stays off public profiles and share cards. Cancellation fees and refunds are not enforced: HOOMA collects no payment.

**Supersedes:** the exact-24-hour Cash automatic release and the "Cash alone has a deadline" parts of ADR-069 and the earlier Pitch booking text; the instant-confirmation assumption for new reservations. Existing active reservations are treated as already confirmed by the migration. ADR-069's owner-only receipt assertion is unchanged. `pitch.slot.released` is retained and emitted on cancellation so availability watchers still hear about a freed time.

**Reason:** The earlier rule punished the customer for the venue's follow-up and removed the owner's control of their own calendar. The owner-confirms model keeps one booking authority, adds the missing owner notification and callback contact, and writes the completion state that "book again" and reviews need.

## ADR-081 — A Pitch booking is shared through a revocable token link with a narrow projection

**Decision (9 December 2026):** The customer who holds a live Pitch reservation may share it. Pitch owns `PitchBookingShare`: an unguessable random token is returned once to the booker; only its SHA-256 hash is stored. At most one share is live per booking (creating a new one revokes the previous one atomically), the booker may revoke it at any time, and creation/revocation are audited. A guest may read `GET /api/public/v1/pitch/shares/:token`, which returns a strict projection: venue, field, format, time, venue time zone, live state (awaiting confirmation, confirmed, cancelled, completed) and whether joining is possible. It never contains the callback phone, price, payment, customer identity, booking id or owner details; unknown and revoked tokens give the same 404; responses are `no-store` with `no-referrer`. The old copy-the-booking-URL behaviour is retired because only the booker and owner could open that URL.

**Not decided here:** posting a booking into Communities, Teams or Athletes (those domains have no card/pin/proposal model and each needs its own ADR and migration) and the Play "Open for players" handoff with outbox cancellation. Join is therefore only a state flag in the projection; the recipient page offers the venue link.

**Reason:** A recipient needs to see what was booked and whether it is real, without leaking private contact or payment data and without a second booking authority.

## ADR-082 — A Play game is opened on a confirmed Pitch reservation and ends with it

**Decision (9 December 2026):** The customer who holds a confirmed, upcoming Pitch reservation may open a Play game on it. Events owns the link (`Event.pitchBookingId`, unique): creating a PLAY event with `pitchBookingId` is accepted only when Pitch confirms, through the narrow Events-owned port `EventPitchBookingReader`, that the reservation is the caller’s, active, owner-confirmed, upcoming and satisfies the existing Find-players rule, and when the event uses the reserved Place and start time; a second game for the same reservation is refused (`PITCH_BOOKING_ALREADY_OPEN`), and an organiser who cancels the game frees the reservation. Whenever a reservation becomes `CANCELLED` (customer, venue, or closed as never confirmed) Pitch writes one outbox event `pitch.booking.released-for-play`; a Worker handler cancels the linked published game (status, pending invites) and notifies each confirmed or waitlisted player once. The handler is idempotent and treats a missing or already-ended game as done. Owner decision (9 December 2026): the booker needs **no community** — a PLAY game with no community is valid only when it carries `pitchBookingId` for the caller’s own playable reservation; creating a community game still requires Founder/Coach rights, and a community-less game without a reservation is still refused (`COMMUNITY_REQUIRED`). The booker, as creator, manages that game.

**Not decided here:** a guest-visible Join link from the shared preview, and the Community/Team/Athletes cards.

**Reason:** A cancelled reservation must not leave players going to a pitch that is no longer booked, and neither domain may write the other’s tables: Pitch announces the release, Events’ state is changed only by the Worker on the Events side of the contract.

## ADR-083 — A booker shares a live reservation with their own groups through Pitch-owned id references

- **Decision:** `PitchBookingShareTarget` (Pitch-owned; `bookingId`, `targetType` COMMUNITY | TEAM | ATHLETES, `targetId`, `createdByUserId`, `revokedAt`) records that a booker shared their reservation with a group. Pitch stores only ids. Whether someone belongs to a group is answered by the owning domain (Communities, Teams, Athletes) through the narrow `PitchShareTargetMembership` port, composed in `apps/api/src/bootstrap/pitch-share-target-membership.ts`; Pitch imports none of those domains. Group pages show cards only for live reservations (ACTIVE, not yet ended); the strict card projection carries venue, field, time, live state and a venue link, never phone, price, payment or booking id.
- **Scope:** Community, Team and Athletes pages list the cards for their members. Team coaches (Teams capability `MANAGE_TEAM_EVENTS`, answered through the `PitchShareTargetMembership.canPin` port) may pin up to three live cards per Team page. The public share preview carries `playEventId` so a recipient can sign in and join; the owner accepted exposing the game id to link holders. Athletes proposal cards carry Pitch-owned RSVPs until the Founder promotes them: Pitch calls the Athletes Calendar owner’s create path through the Pitch-owned `PitchAthletesCalendar` port (Athletes keeps Founder authorization and persistence), records only the entry id, and the entry keeps the reservation’s time and place.
- **Consequence:** a group never owns booking data, and Pitch never reads group membership tables.

## ADR-084 — Ride owns one reusable default vehicle and its profile media

**Decision (11 December 2026):** Ride may persist one optional `RideDriverProfile` per User for reusable vehicle details. `RideOffer` retains independent make/model/year/color snapshots, and copying a saved photo into an Offer uses the existing Ride-owned Offer-photo write path to create independent Offer media ownership. Profile photos use the shared Global Media `RIDE_VEHICLE` namespace, `PHOTO_STANDARD` master-only processing, unique media UUID and key, all-or-none bounded metadata, a durable pre-write reconciliation intent, transactional adoption and reference-safe cleanup. The actual Ride photo endpoints re-check Identity-owned, false-by-default public visibility preferences and use `no-store`. Driver presentation derives from durable Ride activity; it is not licence verification or authorization. `ATHLETE` remains a user-declared Passport identity, independent from Athletes membership or authority.

**Migration compatibility:** the two additive migrations add the profile/visibility fields and offer-year constraint, then add the `ATHLETE` enum value; no existing rows are rewritten and new visibility values default to false. CI applies migrations before API/Worker verification. In hosted rollout, apply additive migrations first, deploy the Worker cleanup handler and API before enabling new media writes, then deploy the Web/Telegram frontend. Keep the handler available until its new Outbox topic has drained during rollback. The old code may continue ignoring added columns and enum values; database rollback is not part of the release path. Hosted application requires separate authorization.

**Deletion obligation:** no canonical account-deletion workflow exists yet. The accepted cascading User FK must be integrated with future Lifecycle deletion so Ride profile media receives durable cleanup before the FK removes its reference. This decision does not create an account-deletion subsystem.

**Reason:** allow a driver to reuse current vehicle details without overwriting historical Ride offer facts or bypassing domain-owned authorization and shared media lifecycle.

### Profile Pitch section reuses canonical venue ownership

Profile's optional Pitch Owner presentation reuses Place business/contact data and active verified PlaceOwnership with approved Pitch capability. A separate business-profile table would duplicate those records and require synchronization, so the Profile section hands editing to the existing Pitch listing editor. Identity owns private-by-default public disclosure and accepts field-scoped preference patches; Pitch composes the narrow owning-domain readers. No Partner permissions are introduced. Existing Pitch/Places photo processing, delivery, replacement and cleanup remain authoritative; this slice creates no media objects.

## ADR-085 — One shared interface-language module; i18next loads only for non-English

**Decision (11 December 2026):** HOOMA's interface translation uses one module in `packages/ui/src/i18n`, shared by Web and Telegram (one application). Its light runtime is the single language authority at startup: the seven-language list, Telegram/browser detection, this device's explicit choice, the bundled English catalog and the Arabic text-direction rule. The translation engine (`i18next`) and every non-English catalog are separate lazy chunks, loaded only when a language other than English becomes active; English sessions never download or initialize them. Screens use `useHoomaTranslation`, a small `useSyncExternalStore` hook (no `react-i18next`). `@hooma/frontend` owns the account save (Identity's `User.interfaceLanguage`, one save at a time, newest choice wins) and starts the existing PageBanner locale hook from the resolved language at once, so the banner never waits for translations. A choice is kept on the device and saved to the account only once its language is actually active: a language whose catalogs fail to load changes nothing (the banner returns to the language on screen and a later tap retries), and a superseded pick is never kept or saved. Arabic sets `lang="ar"` and a text-direction marker on the document, never `dir="rtl"`: paragraphs take their own direction (`unicode-bidi: plaintext`) so layout, menus and artwork stay unmirrored.

**Reason:** an eager engine cost about 22 kB gzipped of initial JavaScript and its module initialization on every cold Home entry, measured as a consistent ~1.5% slower banner-ready in the PageBanner browser comparison. Keeping i18next behind the first non-English switch preserves plural rules, interpolation and fallback for the six translated languages while English startup stays at the base cost. A parity test keeps the light English path identical to the engine's English output.

**Migration compatibility:** one additive nullable column (`User.interfaceLanguage`); existing rows stay null and keep detection; no backfill. Old clients ignore the field. Hosted application requires separate authorization.

## ADR-086 — Play player availability: publication and the two intentions are independent facts on the one listing

**Decision (11 December 2026, Product Owner):** `PlayPlayerListing` keeps one row per User and replaces the exclusive `lookingFor` value with three independent booleans: `isPublished`, `lookingForGame`, `lookingForTeam`. Publication controls discovery only; each intention enables only its own Invite or Offer a spot action. Both intentions may be active, turning both off keeps the card published, and withdrawing the card keeps the intentions for a later republish. Mutations are per-field `PATCH /api/v1/play/player-listing` calls that state the desired value, so retries and overlapping requests cannot overwrite another field.

**Reason:** one exclusive value could not express a player who wants both a game and a team, and made "withdraw" and "change intention" the same destructive replace.

**Migration compatibility:** additive columns plus `ALTER COLUMN "lookingFor" DROP NOT NULL`; existing rows become published with exactly their single intention active (game to game, team to team) and nothing else activated. Older cached clients keep working through a documented adapter: `PUT` with `{lookingFor}` publishes and activates exactly that intention, `DELETE` unpublishes, and responses include a derived `lookingFor` (game wins when both are active, null when neither). The adapter and the `lookingFor` column and enum are removed together after the older clients have aged out. Hosted application of `20261211190000_play_player_availability` requires Product Owner authorization.

## ADR-087 — Football Tournaments are one Tournament-owned domain; Teams, Play and Pitch stay owners of their own concepts

**Decision (12 December 2026, first milestone; the scope choices below are implementation defaults awaiting Product Owner confirmation):** A new `tournaments` module owns `Tournament`, `TournamentEntry` and `TournamentMatch`. It neither extends `TeamGame` (a two-team fixture without scores, tied to challenge/scheduling negotiation) nor `Event`, and it does not reuse `TeamChallenge`. Teams are referenced by id and enter only through Teams' narrow capability answers (`canManageTeamEvents`, `publicIdentities`). Milestone 1 delivers single-elimination only: any authenticated user may organise a tournament; a Team manager requests entry for their Team; the organizer decides entries, starts the tournament (optional seed order, otherwise registration order; top seeds get byes), schedules fixtures manually (time and free-text venue label) and records authoritative results. The bracket is derived from stored results: a recorded winner is advanced into the next slot in the same transaction, and the final's winner is the champion. A knockout result must yield a winner (score margin, or distinct penalty scores for a level match); a stored result is never overwritten, a repeat is idempotent.

**Reason:** a fair domain owner for a concept that belongs to neither Teams nor Events, with results authoritative in one place so later projections (Arena, profiles, statistics) read them rather than infer them.

**Result correction (additive, 12 December 2026):** `TournamentMatchResultRevision` is an append-only history owned by Tournaments; revision 1 is the original result and every later revision is an organizer correction with a required reason. The match row holds the current result. A correction that changes the winner replaces the advanced entry in the next slot (or the champion for the final) only while the next match has no result of its own; otherwise it is refused (`TOURNAMENT_CORRECTION_BLOCKED`) and the later match is corrected first. Nothing is overwritten or deleted, so provenance for any later projection (Arena, profiles) stays reconstructible. Correcting a downstream result does not repair a wrong upstream participant, so the refusal stands when a downstream fixture has already been played. An authorized invalidation or replay policy for that case (what happens to the later results, their history and any projection) is an open requirement for the Product Owner and is deliberately not improvised here. Correction notifications are a subsequent requirement on the existing Notifications infrastructure; Arena stays a read-only consumer of results and their corrections.

**Not in this milestone:** group/league formats, informal-group entries, Pitch booking or Place linkage, notifications, public (guest) reads, Arena projection, a frontend page. (The group/league exclusion is superseded for the single round-robin League by ADR-088.)

## ADR-088 — Single round-robin League inside the Tournament domain; standings derive from official results

**Decision (13 December 2026; Product Owner approved NOUR's sporting policy defaults and canonical ownership model):** A `Tournament` has a `competition` of `KNOCKOUT` (default, ADR-087) or `LEAGUE`. A League is a single round robin in which every Entry meets every other Entry once. Scoring is 3 points for a win, 1 for a draw, 0 for a defeat. The table is ordered by points, then goal difference, then goals scored; Entries still level on all three share a rank (`1, 1, 3`). The initial cap is 16 Entries (120 fixtures); the knockout cap of 64 does not apply. Odd fields rest one Entry per matchday with no phantom fixture. Matchdays are stored as the match `round`, and fixtures are generated when the organizer starts the tournament.

A League draw is a confirmed result with no shootout, and `winnerEntryId` is null on that match; penalties on a League match are refused (`TOURNAMENT_RESULT_INVALID`). Standings are never stored as a truth: they are derived from the effective official results (completed matches with both scores), and the table is recomputed on each result or correction. A champion is set only when every fixture is completed and exactly one Entry holds rank 1; otherwise the Tournament has no champion and stays open. Organizer result recording and corrections keep the existing rules: authorized organizer only, row lock, append-only `TournamentMatchResultRevision` with a required reason on correction, and no advancement logic (a League has no next slot).

**Ownership:** Teams owns TeamGame identity, lifecycle and official results. Officiating owns referee assignments, the authoritative clock, live events and official reports. Tournaments owns competition results, advancement, standings and its confirmed-facts projection. The Referee Board is reused across eligible match contexts; no duplicate match engine, scoring authority or formation tool is introduced. Training records stay separate from competitive results. Fidelity and Global Score are deferred. Preserved: organizer confirmation, conflict protection, append-only corrections and frozen eligible lineups.

**Reason:** a League is a sporting competition format owned where the competition results live, so the table is a projection of authoritative results rather than a second scoring authority. Deriving the table keeps corrections consistent without a second write path.

**Migrations (local test database only until Product Owner authorizes hosted application):** `20261214120000_tournament_points_league` (enum `TournamentCompetition`, `Tournament.competition` default `KNOCKOUT`, nullable `TournamentMatchResultRevision.winnerEntryId`) and `20261214130000_tournament_league_draw` (the match result check accepts a completed level League match with null winner and no shootout).

### Referee final whistle and operational expiration

The manual or automatic final whistle stops active play and preserves the genuine recorded score. For tied knockout matches, a persisted 15-minute decision deadline precedes the two-hour review. If the deadline passes without continuation or penalties, Officiating compares only current-match goals, red cards, yellow cards and fouls; a complete tie receives one secure server coin toss. The report stores the winning side, explicit advancement method and comparison evidence without manufacturing a goal or penalty score. The assigned referee can correct recorded goal attribution during review and seal the report. The Worker seals eligible reports when the review deadline passes and records an automatic action. Teams and Tournaments commit the same genuine score and official advancement through the existing owner-first result writer; bracket progression occurs only at sealing. League draws remain draws. Emergency pause preserves the unused kickoff time and expires after 180 continuous minutes. A sealed report is read-only.

The 180-minute automatic final whistle is terminal for live play: `START_EXTRA_TIME` cannot clear it or reopen the Board. Authorized post-match competition resolution retains its existing route. Expiration of an extra-time interval only clears its interval deadline; the assigned referee explicitly starts the next period. Announced added time is a minimum and can only increase during a running period; it remains visible through the interval and resets when the next period explicitly starts. The current minimum is separate from retained per-period announcements in the same Officiating clock row. An absent historical minimum is unknown, not an inferred zero. These rules are recorded in requirements.md §17 (officiating).

## ADR-089 — Original-device evidence gates officiating finalization; incomplete shootouts interrupt after 30 minutes

**Decision (15 December 2026; Product Owner approved):** The original referee device stores commands durably in an account-and-fixture-scoped IndexedDB outbox and replays them in sequence through authenticated Officiating routes. Each epoch binds to the active official and fixture; accepted command, digest, sequence and sporting write persist atomically under the existing owner-first match/Board lock. Identical retries are idempotent; altered identity or digest conflicts. A partial flush remains unresolved. An authenticated explicit acknowledgement may mark the epoch synchronized only when the device reports an empty outbox and the final accepted sequence is acknowledged. Closure is a separate explicit operation producing a receipt bound to epoch, sequence and Board revision. The Worker, report seal and advancement paths require positive closure evidence for a leased recording. An authorized organizer may record a reasoned unrecoverable-device override, invalidating the epoch. Legacy fixtures without a recording retain their existing completion path.

After 30 minutes without a newly accepted real shootout action, the Worker marks an incomplete shootout interrupted only when device evidence is resolved. It preserves the real match score and partial kick history for organizer resolution. If device evidence is unresolved, the fixture remains provisional. The timeout never creates kicks, a winner, a penalty score or a canonical result. Tournament and Teams remain the canonical result owners.

**Persistence:** additive forward migration `20261215130000_officiating_device_recording`; applied migration history is immutable. No hosted migration, merge or deployment is authorized by this decision.

## Ride M4 — agreed drop-off, terms version and edit lock (13 December 2026)

**Decision:** a Ride Offer's terms are versioned (`RideOffer.termsVersion`) and locked while a live seat exists; each booking snapshots its own agreed drop-off, and declared stops may carry a private point shown only to the driver and accepted passengers. Share a Seat and On My Way share this capability; Requests are excluded.

**Reason:** before this, a driver could silently change the destination, origin, departure or stops under a live booking, and a passenger's drop-off was implicit. A version the passenger must echo, a lock, and a per-seat snapshot make the agreement explicit without a second source of truth.

**Consequences:** additive migration `20261213010000_ride_agreed_dropoff`; hosted application is a separate authorization. Existing attempt rows receive deterministic per-participation numbers in `(requestedAt, id)` order, and the live attempt continues at the next number. Unknown legacy agreements remain null; no historical drop-off or consent version is inferred. The canonical Ride repository owns agreement validation, terms locking/version advancement and waypoint edit rules inside transactions sharing the Offer-row lock; PostgreSQL retains shape, range, nullability and uniqueness constraints, with no policy triggers. The existing `migrate-deploy.mjs` runner blocks a pending M4 migration unless the migration-owning operator supplies `HOOMA_RIDE_M4_CUTOVER_ACK=20261213010000_ride_agreed_dropoff`; like the Whistle acknowledgment, this records release authorization only and does not check or prove that older API writers have drained. Isolated GitHub tests retain their existing local-database exception. The actual M4 release requires draining all pre-M4 API processes before applying the migration, then deploying M4 API code before restoring Ride writes; stale Web/Telegram clients that omit the reviewed version fail closed at the new API. Do not roll back to a pre-M4 API while Ride writes are enabled. The seat's attempt counter is stable identity for any future journey-safety share. No per-stop ETAs or legs; the product limit is 20 stops. The vehicle photo has its own endpoint and is not locked.

## ADR-088 — Ride Driver Card disclosure uses consent, reviewed derivatives and matched-Ride authorization

**Decision (14 December 2026, Product Owner):** Ride remains the sole owner of driver registration, vehicle facts, Ride activity and private reports. The driver must accept a versioned passenger-display policy. App Admin reviews and approves separate privacy-safe display images; approval is independent from registration completeness and is not a verification badge. Original registration evidence remains private. An Offer binds a server-owned opaque vehicle key only after the driver chooses the saved vehicle and the reviewed registration still matches. Editing the vehicle fields on an Offer clears that association. The key rotates when registration identity changes, and prior display approvals are retired. Legacy or mismatched Offer snapshots cannot disclose the current registration plate or photos. A confirmed matched passenger (accepted/completed Offer participation or selected accepted Request response) may read approved display details, the full plate and approved images through an authenticated Ride projection; requesting a Ride alone grants no access. Public Profile vehicle display still requires Identity's existing `showVehicle` preference and explicit driver consent, omits the plate, and uses only approved plate-safe image derivatives. Revoking consent removes all passenger/public projections immediately. Display review is bound to the registration identity, consent and originals in the App Admin queue. Approval rechecks that revision under the registration lock. Replacing an original retires its approved derivative and schedules cleanup of all variants. Passenger and public display-photo reads recheck their authorization after the storage read.

Reports are limited to the passenger on a completed Offer participation or selected completed Request response. Offer reports use the participation ID and M4 attempt number. A reviewed report retains its reviewer through a restrictive foreign key. The form uses Dangerous driving, Harassment, Vehicle mismatch and Other. Reports and reporter identity are visible only to authorized App Admin. Review state is triage only and an allegation creates no warning, strike, restriction or public fact. Confirmed discipline, appeals, corrections and already-accepted Ride treatment remain unresolved; no enforcement is enabled until those policies are agreed. Three confirmed dangerous-driving strikes remain the approved target direction, but this ADR does not implement that consequence.

Statistics count completed Ride Offers and fulfilled selected Requests once per Ride. Returning passengers require pickup confirmation evidence across multiple distinct Ride IDs; absent evidence remains unavailable. Completion rate remains unavailable until a defensible attempt denominator is agreed and supported. A completed Ride is not a safety confirmation; safety-confirmed rides remain unavailable without a separate recorded fact. Driver Card reads, report eligibility and image reads are Ride-authorized and no-store. Existing Whistle contexts remain canonical. Shared Global Media processing/storage and the current registration cleanup Worker are reused.

**Amendment (25 December 2026, Product Owner):** the Driver Card shows the driver's own registration selfie and front car photo to the matched passenger without waiting for an App Admin copy; an approved copy replaces the original when one exists. The plate photo and other sides stay private without approval, and public Profile display is unchanged. Because the earlier consent said originals are never shared, the display policy version moves to `driver-display-v2` and each driver accepts it again. Verified Driver still needs App Admin approval. Completion rate is now defined: completed rides over completed rides plus Offers cancelled by the driver after accepting a passenger.

**Amendment (25 December 2026, Product Owner, later):** the Driver Card replaces "Drive With HOOMA" on My Passport, with `Plan a Trip With Me` under it for a request to that driver alone. The display policy moves to `driver-display-v3`: signed-in members see the full Card, signed-out visitors see no plate and only approved photos, and the phone number stays with accepted passengers. A `driver-display-v2` consent still covers matched passengers but not the Passport. The two Public Profile vehicle switches no longer control anything in Ride.

**Amendment (25 December 2026, Product Owner): contact number.** Registration collects a mandatory typed number (`RideDriverProfile.contactPhone`, additive migration `20261225140000_ride_driver_contact_phone`). Existing Driver Cards without one are incomplete until the driver adds it. A typed number is not verified; WhatsApp confirmation, once, remains the only source of HOOMA VERIFIED.

**Compatibility:** additive Ride-owned columns and tables only; no existing profile, Offer snapshot or booking is rewritten and no existing driver is blocked from Drive. Existing drivers have no display consent or approved display derivatives by default, so new Card disclosure remains unavailable until consent and review. The display derivative uses a separate media ID and master/card/thumb variants; source registration deletion cascades its derivative reference and schedules all variants through the existing cleanup outbox. Hosted migration and release remain subject to the normal integration/cutover authority.

## ADR-090 — Play attendance is organizer-recorded; the organizer holds a confirmed seat

**Decision (21 December 2026; Product Owner approved D1, D3, D4):** On Play games RSVP only confirms a spot. The server refuses player self check-in (`EVENT_CHECK_IN_ORGANIZER_ONLY`); the organizer records and may correct Attended within the attendance window without rewriting a genuine check-in. The organizer takes one confirmed seat at creation and is never auto-marked Attended nor allowed to record their own seat. Play start times must be in the future on create and reschedule. A Play game may be placed in one community the sharer belongs to through the Events-owned `placePlayCommunityShare`.

**Supersedes:** the earlier rule that a Play creator does not participate through an RSVP, for Play only; the creator still cannot join or cancel through participant RSVP. Watch and other event types keep self check-in.

**Consequences:** no schema change. Capacity counts the organizer's seat. Unlike Pitch group sharing, which keeps several targets per booking with unshare, a Play game keeps its single existing HOOMA and Athletes placement slots and has no unshare yet.

## ADR-091 — One organizer-appointed lineup manager per Play match

**Decision (22 December 2026; Product Owner):** The organizer may appoint one joined player to edit the whole match lineup. Both editors share one player pool and one lineup record history; there is no per-team lock and no edit session lock. Events rechecks authority and eligibility under the Event row lock and refuses a changed save whose base record is no longer current.

**Unchanged:** Community Founder and Coach save permission on their Community's Play games.

**Consequences:** one additive migration (`20261222090000_play_lineup_manager`). A save without a base record may only replace the saver's own lineup.

## ADR-092 — Visitors browse Play and Tournaments without an account

**Decision (23 December 2026; Product Owner):** Visitors without an account may browse what a regular user can browse; only an action asks them to create an account. This completes ADR-015 for the two domains that still required sign-in to read.

**How:** `/api/public/v1/play/open-matches`, `/api/public/v1/play/matches/:eventId` and `/api/public/v1/tournaments` are the member reads with no viewer, and `/api/public/v1/events/:eventId/lineup` and `/directions` do the same for the players, published lineup and venue map. A public (`OPEN`) match shows a visitor what it shows a member, address, pin, organizer and players included: football has spectators, and a creator who wants privacy makes the match private. One access rule decides: a private, cancelled or unknown match answers 404 and pending tournament entries stay hidden. The frontend asks the member route first and falls back only on `AUTH_REQUIRED`.

**Supersedes:** the account-only discovery sentence of ADR-051 (match-owned visibility is unchanged, and `/api/public/v1/events/:eventId` itself still never returns Play) and "public (guest) reads" in ADR-087's exclusions.

**Unchanged:** private communities, private matches, team games, chats, Whistles, Referee Board commands and exact Ride points stay private.

**Live score:** `GET /api/public/v1/events/:eventId/referee` and `/api/public/v1/tournaments/:tournamentId/matches/:matchId/referee` give a spectator the ordinary viewer's Board: score, clock, goals and substitutions, never individual cards, the referee's identity, the report or any control. A Play match page shows the live scoreboard to everyone who may open the match, from one hour before kickoff.

## ADR-093 — The training card is a private domain whose timers run on the phone

**Decision (24 December 2026; Product Owner):** Every athlete gets a training card with ready trainings, their own exercises, counted and timed sets and a stopwatch, without heart rate or other sensors. It opens over Arena in the Create Match form style, but starts from content rather than a form.

**How:** a `training` API module at `/api/v1/training` owns two tables. The phone keeps the running state as timestamps and sends one record when a training is saved, so training itself makes no request. Saves carry their own key and wait on the phone when there is no connection.

**Alternatives:** storing every tap or timer change was refused for its load and because it needs a connection. Extending `ArenaEnrollment` or the Arena challenges was refused: those are consented or two-person records with their own rules.

**Consequences:** one additive migration (`20261224090000_training_card`). Its screens load only when training is opened, or in advance on the training page. The history is personal and proves nothing about a contest.

**Arena home banner (24 December 2026; Product Owner):** the Arena home uses the existing PageBanner system of ADR-063 through one new placement, `ARENA_TOP`, which starts Off (`20261224100000_arena_page_banner`). It replaces the page's own header picture, as on every other placement. Nothing else about PageBanner changes.

## ADR-094 — Arena replaces the Gamers trail; athletes agree on a sporting challenge

**Decision (24 December 2026; Product Owner):** The Athlete and Arena path replaces the Gamers path from signup to challenges. New gaming challenges are closed; existing profiles, results and open challenges stay and can be finished (this last part is superseded by ADR-097). The idea of sending and accepting a challenge is kept, for contests both athletes agree on, such as push-ups, a run, a boxing match or an MMA match.

**How:** Arena's existing challenge flow is extended with versioned rule sets, an amount, a time and a place. Accepting is the agreement. Boxing and MMA join the shared sports list, so they also appear in Athletes communities, requests, donations and Gear Up.

**Alternatives:** converting the Gamers tables was refused, because their results belong to games and must stay true. A free-form challenge with its own rules was left out, because no result could be compared or won by a known rule.

**Consequences:** one additive migration (`20261224110000_arena_sport_challenges`); old push-up challenges remain valid. The result fields of the Arena API were renamed from repetitions to scores and creating now needs a rule set, so the API and the web app must be released together.

## ADR-095 — Arena training opens without a signal from one complete kept build

**Decision (24 December 2026; Product Owner):** Training at home or outdoors must work without a signal, including opening HOOMA.

**How:** the web build writes `/hooma-offline.js`, a service worker holding the page and the exact file list of that build: the frame, Arena, training and their languages, about 600 KB. Arena's own pages register it, so members who never open Arena download nothing. A phone keeps one complete version or none. Page openings ask the network first and use the kept page only when it fails or, for Arena, takes over four seconds. The worker never handles `/api/`, other sites or anything that is sent.

**Alternatives:** keeping whatever a phone happened to load was refused, because files of two versions could mix. Keeping the whole application was refused for its size and because the other products need live data. A ready-made library was not needed for one page.

**Consequences:** the build fails when a needed file is no longer found or the Telegram script tag in `index.html` changes. The kept page asks for Telegram's script only inside Telegram, where opening without a signal is not yet proven. Building with `HOOMA_OFFLINE=off` publishes a worker that makes every phone forget what it kept. New exercise ids are part of the contract, so the API is released before or together with the web app.

## ADR-096 — Athletes choose what is public, and both must agree on a challenge

**Decision (25 December 2026; Product Owner):** a Gladiator chooses for each challenge whether it is public or private, and separately whether to be listed for others to find.

**How:** `ArenaEnrollment.shownAt` and `ArenaChallenge.visibility` both start closed, for existing rows too. A challenge is public only when the sender offered it and the invited athlete accepted it that way. An accept without a choice, as from an app opened before this release, keeps it private. Making it private is one way and either athlete may do it.

**Alternatives:** one switch per athlete was refused because the owner asked for the choice on each challenge. Letting the sender decide alone was refused because the other athlete's name and result would be published without their agreement.

**Consequences:** public reads have their own service and answer `no-store`, so someone who hides is gone from the next look. The migration only adds; it is applied before the API, and the API before the web app.

## ADR-097 — One Arena: the Gamers product is removed and athletes get a Passport

**Decision (25 December 2026; Product Owner):** two systems must not live side by side. Arena is part of HOOMA, opens from Athletes and has one clear path with real addresses. All Gamers code is removed without forwarding. An athlete is shown by a Gladiator card, which is only a card, and has one page, the Athlete Passport.

**How:** everything is under `/arena` with four tabs and `/arena/athletes/:username`. The Passport is Arena-owned data in two new tables; name, photo and sports keep their owners. The architecture check refuses the return of a gaming address or module.

**Alternatives:** forwarding `/gamers` was refused by the owner. Keeping the gaming screens for unfinished matches was refused because it keeps the second system. Storing the Passport in Identity was refused because it is sporting data that only Arena shows. Storing video was refused; a highlight links to where the video already is.

**Consequences:** one additive migration (`20261226090000_arena_athlete_passport`). Unfinished gaming challenges can no longer be finished; their number is read before the release. Gaming tables and enum values stay in the database as history. The API is released first, then the Worker, then the web app; an app left open needs one reload.

## ADR-098 — Arena keeps the gaming result check: two reports with photos, and an admin for disputes

**Decision (25 December 2026; Product Owner):** removing Gamers must not lose how results were checked. Arena takes over all of it.

**How:** each athlete reports the score with a photo. Matching reports confirm it, a lone report counts after 24 hours (gaming matches waited 30 minutes), and reports that differ go to a platform admin who accepts one or voids the challenge. This replaces confirm-or-dispute.

**Alternatives:** keeping confirm-or-dispute was refused because a silent opponent blocked the result and a dispute ended with no winner. The EA FC room code was not carried over because only video games use it.

**Consequences:** one additive migration (`20261226100000_arena_result_reports`) and object storage is now needed to report a result. The API is released before the web app; an app left open needs one reload.

## ADR-099 — Driving directions come from openrouteservice

**Decision (26 December 2026; Product Owner):** Directions use openrouteservice and the route stays inside HOOMA. This replaces the plan to host OSRM, which is paused.

**How:** one adapter behind the existing `RoutingProvider` port, switched on by `OPENROUTESERVICE_API_KEY` on the API only. The key never reaches the app. Route points are sent to openrouteservice; no account or member data is. Screens that show a route credit openrouteservice and OpenStreetMap. Without a key, directions report unavailable, as before.

**Limits and open checks:** the free plan allows about 2,000 routes a day and 40 a minute, shared by all of HOOMA. Its terms for commercial use are to be confirmed by the Product Owner at sign-up. The local OSRM gateway stays for development and stays refused in production.

## ADR-100 — Arena live challenges frame the athletes' own streams

**Date:** 26 December 2026. **Status:** accepted by the Product Owner.

- **Context:** a photo cannot show who did more push-ups, and HOOMA is not to judge disputes or host streams.
- **Decision:** athletes stream on YouTube, Twitch or (since 28 December 2026) Kick and paste the link; HOOMA stores only the provider and the video or channel name, and frames that site's own player. HOOMA users will vote the winner at the end (not yet built; ADR-098 still applies until it is).
- **Consequences:** no video cost or video servers. HOOMA cannot verify that a stream is live or who is in it. The players' own rules bind the page: nothing over a player, nothing smaller than 200px, Twitch at least 300px high.

## ADR-101 — The Athlete Passport stands on its own, published by its athlete

**Date:** 27 December 2026. **Status:** accepted by the Product Owner.

- **Context:** the Passport was reachable only by athletes shown in Arena, and not every athlete wants challenges.
- **Decision:** a Passport needs no Arena enrollment. Two choices, both off at first: publish it, and link it with the Gladiator card (needs publishing). Athletes lists published Passports.
- **Consequences:** one additive migration (`20261228000000_athlete_passport_publish`) that also publishes and links the athletes shown before it. The API is released before the web app. An athlete who hides themselves through the old API between the migration and the new API stays published; this is checked right after the release.

## ADR-102 — The crowd or the two athletes decide an Arena challenge

**Date:** 27 December 2026. **Status:** accepted by the Product Owner. Replaces the reported photo and the admin decision of ADR-098, and the open vote of ADR-100.

- **Context:** photos prove little, admins should not judge athletes, and a running count made the vote follow itself.
- **Decision:** the sender chooses who decides. Live: the crowd votes, the split stays hidden until voting closes, and the result is final. Otherwise one athlete writes the score and the other confirms it. A score they do not agree on can only be settled live. Not showing up loses; silence, refusing to settle, and fewer than three votes are no result. A crowd win counts in Ranks.
- **Consequences:** one additive migration (`20261229000000_arena_who_decides`). `ArenaChallenge` has one winner however it was decided. The admin dispute tool and the photo upload are gone; earlier photos stay in storage until the Product Owner decides about them. The API is released first, then the Worker, then the web app: an earlier API or Worker writing a result between the migration and its own release would leave out the winner.

## ADR-103 — Arena challenges may have no opponent, and an athlete may be live alone

**Date:** 27 December 2026. **Status:** accepted by the Product Owner.

- **Context:** athletes could only challenge somebody already in Arena, only from a fixed list, and could be live only against somebody.
- **Decision:** a challenge can be posted for anyone or sent to a friend as a link; athletes can name their own; football, basketball, handball, padel and badminton are added and tennis is scored by points; an athlete can be live alone, with no vote and no result. A post without an opponent is its own record and becomes a challenge only when both exist.
- **Consequences:** one additive migration (`20261230000000_arena_open_and_solo`), which also adds `HANDBALL` and two notification types. Release the API first, then the Worker, then the web app.
- **Amendment, 28 December 2026:** athletes may add their own rules and notes to any challenge, and write their own way to win one of their own. The words change nothing the server scores: a written way to win is decided like "Best one wins". Second additive migration `20261231000000_arena_written_rules`.
- **Amendment, 28 December 2026, dated challenges:** every challenge and open post has an exact start. What never happened is deleted when its time passes instead of being kept without a result, and two athletes can move an accepted start by proposing and agreeing. Third additive step `20261231010000_arena_dated_challenges`; it also deletes the undated challenges written before the rule, all of them the Product Owner's tests. Stop the old Worker before the API applies it: the old Worker confirms an unanswered score under the retired rule.

**Amendment, 28 December 2026 (Arena age and early scores).** Arena is for 16 and over. The certification travels with each write (`over16: true`) and is not stored; a Passport birth date under 16 overrules it. The first-entry answer is kept on the device only. Live and Solo Live keep their 18+ rule. Scores are refused before `startsAt`. The API now requires `over16`, so API and Web release together.
