# HOOMA — STRUCTURE

Status: **Primary architecture contract**  
Repository/workspace: `funmarket/HoomaUltimate`  
Product name: **HOOMA**

`HoomaUltimate` is only the repository/workspace name. It must not become application branding, UI copy, API branding, or product terminology.

---

## 0. Purpose

This file defines the architecture HOOMA must preserve as it grows. It is not a feature-status ledger, implementation queue, compatibility contract with older HOOMA code, or permission to carry known structural debt into `main`.

Older HOOMA codebases are no longer active behavioral or visual donors (`AGENTS.md` §0). Current HOOMA source, these governing documents and the latest adopted owner decisions are the authority; historical material must never become runtime, schema, migration, authentication, or architecture authority.

---

## 1. Governing sources and living-document rule

Every implementation follows root `AGENTS.md` and `docs/LIVING_BUILD_PLAN.md` for working discipline.

When sources conflict, use the order in `AGENTS.md`:

1. latest explicit product-owner instruction;
2. `requirements.md` for product behavior;
3. this `structure.md` for architecture;
4. `docs/DECISIONS.md` for architectural decisions;
5. `docs/CANONICAL_MODEL.md` for canonical data/authority;
6. current source/database/runtime as evidence of current state.

Before creating a model, route, service, package, store, component, script, contract, migration, or API client, search for the existing owner of that concept.

Documentation is part of the source contract. Every completed task must update the affected authoritative documents in the same task. Mutable branch/PR/SHA/CI/deployment status belongs in live repository/runtime inspection, not in this architecture contract.

---

## 2. Repository topology

```text
HoomaUltimate/
  apps/
    api/
    web/
    telegram/
    worker/
  packages/
    auth/
    config/
    contracts/
    database/
    domain/
    frontend/
    media-processing/
    storage/
    testing/
    ui/
  docs/
  scripts/
  tests/
  .github/
  AGENTS.md
  structure.md
  requirements.md
  progress.md
  package.json
  package-lock.json
```

Do not add a new top-level app/package merely to avoid an existing domain boundary.

---

## 3. Runtime ownership

### `apps/api`

Owns HTTP transport, request parsing, auth integration, application-service orchestration, repository implementations, transaction/locking boundaries, API namespaces, and runtime infrastructure adapters.

Business policy belongs in application/domain layers, not directly in HTTP handlers.

### `apps/web`

Owns the canonical React application entry, browser routing, Web authentication screens, shared application shell, responsive presentation, and initialization of runtime-specific behavior.

### `apps/telegram`

Acts as the Telegram deployment/runtime facade for the shared HOOMA frontend. Telegram-specific auth, viewport, safe-area, lifecycle, BackButton, haptics, and native interactions remain explicit runtime responsibilities.

### Protected Web/Telegram product topology — Product Owner locked

**PRODUCT OWNER LOCK:** The topology below may not be changed, weakened, or superseded by an agent
without explicit Product Owner approval for that exact architectural change.

HOOMA has one product frontend owner and two delivery contexts:

```text
                      HOOMA product
                           |
             +-------------+-------------+
             |                           |
       Normal browser               Telegram WebView
       WebSession cookie            validated initData
             |                           |
             +-------------+-------------+
                           |
                       apps/web
                           |
                    HoomaRouter
                           |
                     HoomaShell
                           |
             @hooma/frontend + @hooma/ui
                           |
                        /api/*
                           |
                    Web API proxy
                           |
                 canonical API role
                           |
                   canonical User
                           |
          +----------------+----------------+
          |                |                |
      PostgreSQL          Redis        Object storage
```

Ownership consequences:

- `apps/web` is the only product application source tree.
- `apps/telegram` is a deployment/runtime compatibility facade, not a separate product frontend.
- `apps/web/offline` builds the one service worker (`/hooma-offline.js`), which lets Arena training open
  without a signal. No product adds its own.
- Telegram runtime adapters belong with the canonical Web application and may adapt host mechanics
  only; they must not fork routes, pages, components, styling, domain state or business rules.
- `apps/telegram/src` is forbidden.
- Telegram must not own duplicate product assets. Current active static product assets are resolved
  by the canonical Web build until a governed shared-asset source explicitly replaces that path.
- Browser and Telegram share the same product API and durable business authorities. Only the
  authentication/runtime transport differs.
- A legacy Telegram hostname may redirect to the canonical Web `/telegram` route for compatibility.

### `apps/worker`

Owns asynchronous execution only: outbox consumption, retries/idempotent delivery, cleanup, media processing when implemented, Telegram delivery when configured, and Replay/background work when implemented.

Worker must not become a second business-policy service.

Pitch release/closure consumers execute Pitch-owned eligibility and lifecycle rules under
`apps/worker/src/pitch/`; Notifications exposes only the narrow persistence/delivery capability.
The Worker does not own or independently decide Pitch availability-watch qualification.

---

## 4. Shared package ownership

### `packages/auth`

Authentication primitives only. No product authorization policy.

### `packages/config`

Environment/config validation and production preflight. No feature policy.

### `packages/contracts`

Wire schemas/types split by owning domain. `index.ts` may be a re-export surface; it must not become a hidden cross-domain implementation monolith. Prisma model types do not leak through API contracts.

### `packages/database`

Prisma schema/client, committed migrations, and database helpers.

### `packages/domain`

The root entry point contains only genuinely cross-domain value primitives; it is not a dumping
ground for feature business logic. Pure policies that must be shared by multiple runtimes may use
an explicit owning-domain subpath such as `@hooma/domain/pitch`. Such modules remain feature-owned,
contain no Prisma/persistence code, and are not re-exported from the generic root.

### `packages/frontend`

Shared Web/Telegram product feature UI and domain API integration.

**Product-loading boundary:** `apps/web` keeps only the universal shell, essential shared
infrastructure, and Home in its eager graph. Home uses the explicit `@hooma/frontend/home` and
`@hooma/ui/home` entries. Other product routes enter through owner-scoped `@hooma/frontend/*`
entries and load with the router's deferred route mechanism; product styles are imported by those
entries or their route-owned components. Web application modules must not import the package root
barrels, because those barrels are compatibility surfaces and can pull unrelated product code or
styles into startup. Shell-wide Identity, locale/banner, Notifications, Whistle, authentication,
and navigation remain available where their existing contracts require them. Product API clients
and product state are initialized only on demand; account-menu-only Teams/Admin lookups wait until
the menu opens. Product-owned effects, polling and subscriptions must stop when their owning route
or component leaves scope.

`npm run architecture:check` runs after the production build. It checks source entry discipline and
the emitted Vite manifest/source maps/startup CSS: static/transitive startup imports may not contain
deferred product modules or product CSS, and product route entries must remain dynamic imports.
Changes to shared dependencies are allowed when they are genuinely required by the shell; the
check guards product ownership and emitted behavior rather than banning shared code by name.

`maps/device/` is the canonical device-location authority: `browser-device-location` alone calls native geolocation; `device-location-session` owns permission observation, validation, freshness, cancellation and cleanup. Existing domain consumers select acquisition options and retain their business/coordinate persistence authority. The shared `DeviceLocationPermissionControl` reuses that session and `useDeviceLocationPermission` in Web registration and Telegram activation; it exposes only permission feedback, never a coordinate payload or persistent consent/preference. The permission hook treats an uninitialized session as unknown without subscribing or starting GPS.

`startFollowing` in `maps/device/` follows the position while the app is open on screen (browser watch; Telegram repeated single fixes), dropping inaccurate fixes and reporting gaps; there is no background tracking. `LiveTrackMap` draws a track being recorded without refitting per point, and `TrackDrawing` draws the same segments as SVG with no map library or tiles. Consumers own distance, pace, pauses, storage and privacy.

The shared `maps/` package owns the deferred MapLibre/OpenStreetMap geographic renderer and map styles. `places/PlaceLocationMap.tsx` adapts canonical Place summaries; Ride owns its location selection, private-location policy, compatible Ride geocoding routes and narrow public destination map projection. Shared address search uses the configured OpenStreetMap-compatible Nominatim endpoint, with Redis-coordinated request pacing and hashed result caching; the endpoint can be changed through `RIDE_NOMINATIM_BASE_URL`. The generic location picker uses domain-neutral search results and never nests a form inside its caller. Global Maps V4 governs candidate/confirmed selection: map/GPS changes resolve fresh readable labels where authorized, with an explicit manual fallback; confirmed state survives cancellation and failed/stale resolution. Custom destination search can be prefilled; private location descriptions never prefill search. Explicit search adopts the selected result label and coordinate pair; map/GPS use the shared reverse-resolution capability. Private reverse lookups must bypass cache reads and writes; existing rate pacing and redacted errors remain. Search and GPS have component-lifetime guards independent of MapLibre availability; Ride adapters retain app authentication error handling. Ride selectors persist readable labels with complete coordinate pairs, while exact origin/pickup/meeting data stays outside public and Community projections. Search failures are recoverable service errors, not successful empty lookups. Authorized meeting-point coordinates use the authenticated no-store Ride read and are rendered with the shared MapLibre/OpenStreetMap component; labeled schematic SVGs remain map-preview fallbacks.

Shared geolocation owns the authenticated search and explicit point-to-address lookup boundaries and the single OpenStreetMap-compatible provider. Ride retains its existing HTTP compatibility, authorization and private projections. The Places-owned location fields use the shared picker for canonical Place and Pitch listing forms. The explicit lookup uses shared Redis pacing without caching the result, and Places or Pitch do not call Ride for geocoding. The picker uses the shared device session and cancels superseded acquisitions when the choice changes or the picker unmounts. Gear Up shop detail and Events’ canonical Pitch selector reuse the Places map adapter with opt-in rendering. The Places editor can enable point-to-address lookup for its current picker session; private Ride callers do not enable it. Event detail loads eligible canonical venue coordinates on demand via the authenticated Events router. Events rechecks visibility after a driving calculation and resolves its destination through the existing Places port. Routing owns motor-vehicle geometry and metrics; the Event composition leaves its provider unset until infrastructure is approved. Personal route previews draw the provider line without third-party tiles.

Places discovery filters the existing public Spots projection and can order mapped Spots near a fresh device fix in page memory. The address picker reconciles canonical Spots and external candidates at the Places boundary. Shared Maps only displays the resulting label and point; the owning domain still controls eligibility and persistence.

MapLibre viewers and pickers share a worker and OpenStreetMap style configuration. The picker owns a draft selection and can restart its renderer without restarting GPS or dropping the draft. DrivingJourney renders an already-authorized route, with optional departure time supplied by the owning workflow. Its Lite preview mounts geometry on demand. The route owner removes the route when authorization ends. Route geometry draws over the shared street tiles.

Places, Pitch listing and Gear Up forms can open the same picker in GPS-first mode, which acquires a fresh fix and leaves the interactive renderer closed until requested. Search and opt-in address resolution use the existing provider. The shared form saves the confirmed address and coordinate pair through the owning consumer and rejects partial manual coordinates. Switching managed venues remounts the editor to prevent an old draft from crossing venue IDs. Event check-in also uses a bounded GPS session and retains its existing optional-location submission.

Pitch presentation CSS is split into responsibility-labeled segments behind the existing
`pitch.css` and `pitch-detail.css` entry points. Their imports preserve the pre-extraction rule,
declaration, and media-query order exactly; theme ownership does not regroup or reorder the cascade.

Manage Pitch is a dashboard (`PitchManageDashboard`) over the existing owner components: the open section is a `?section=` URL state owned by the HOOMA router (`pitch-manage-sections.ts`, react-router location, one pushed entry per dashboard-to-section step), `usePitchAwaitingCount` reads the Pitch-owned `GET /places/:placeId/bookings/awaiting-count` summary for the Needs action count, and the Reservations section's `usePitchReservationLists` pages the existing owner reservation read with a `view` of `awaiting` or `other` (no new table; counts and pages are venue-keyed and cleared by the next read), `PitchResourceManager` takes a `view` (fields, pricing or hours) rather than a second manager, and the venue time zone is initialized only by the background `PitchVenueLocationInitializer`. `pitch-manage-dashboard.css` is a new import in the Pitch cascade outside the reviewed fingerprint, like the correction layer; it alone owns `.pitch-manage-page`.

Pitch owner mutations lock a resource only when its ID and authorized Pitch capability ID match in
the same database predicate. Owner calendar reads are invalidated by successful mutations before
the current view is refreshed, so delayed ordinary reads cannot overwrite newer mutation data.

### `packages/media-processing`

Mechanical shared image-processing primitives only: decode/format verification, decoded-pixel protection, EXIF/orientation normalization, metadata stripping, approved profile/variant transforms, typed media namespaces, and deterministic object-key/descriptor planning. It owns no product authorization, domain lifecycle, persistence policy, moderation, or media metadata authority. PHOTO_STANDARD supports a validated, nonempty, duplicate-free `requestedVariants` subset of master/card/thumb in canonical order; omitted selection retains all three. A trusted owning domain may explicitly omit master. Processing records explicit `selectedVariants`, and key planning/writing use the same selection; legacy results require the full profile and malformed output sets fail before storage writes. Athletes Photo Board explicitly processes master only while retaining its existing one-object lifecycle. PAGE_BANNER_STANDARD remains a separate unchanged full-set profile.

Ride uses the shared validation-only `inspectMedia` capability before vehicle-photo object writes. It reuses the same inspection implementation as `processMedia` and returns source content type and orientation-aware dimensions without generating variants or changing bytes. Validation-only inspection decodes all retained animation frames within the pixel bound and reports per-frame dimensions; existing transformation paths preserve their current frame-selection behavior. Ride retains its own authorization, error mapping, original representation, metadata, keys, public reads and cleanup lifecycle. The Ride repository records the exact planned legacy key in a delayed Outbox reconciliation intent before PUT, consumes that intent atomically with metadata adoption, and commits replacement/deletion cleanup alongside the metadata transition. The existing Worker validates the full Ride/photo key identity and checks current references before removal.

Requests uses `PHOTO_STANDARD` master-only processing with the existing single `HelpRequestImage` record and owner-controlled preparation/replacement lifecycle. New uploads use the typed `REQUEST_PHOTO` namespace in the configured storage scope; the Requests Worker validates scope, identity and current references before deletion, while legacy `request-images/{requestId}/{mediaId}` keys remain supported for read and cleanup compatibility. Requests retains upload-or-external-URL behavior, private audience rules, and its existing Outbox topic.

Places also uses `PHOTO_STANDARD` master-only processing, but Places remains the business owner of gallery authorization, quota/order, `PlaceImage` metadata, delivery and reconciliation. New managed uploads use typed `PLACE_PHOTO` keys and persist the exact key in nullable internal `PlaceImage.objectKey`; historical rows require no backfill and retain the legacy key fallback. The shared processor and writer do not own Place lifecycle or metadata.

### `packages/storage`

Object-storage abstraction/adapters. No feature authorization.

### `packages/testing`

Typed fixtures/builders and disposable infrastructure helpers for real tests.

### `packages/ui`

Platform-neutral components, tokens, and governed shared assets. No feature business state.

The shared interface-language module lives under `packages/ui/src/i18n`: a light startup runtime (language list, detection, device choice, bundled English, Arabic text direction) and a lazily loaded engine chunk (i18next with per-language catalogs) used only for non-English languages. The always-needed `common` namespace is joined only by the visible product's namespace (currently Home or Play). The English Play fallback is a Play-only chunk; the English path never initializes i18next. Screens translate through `useHoomaTranslation`; `@hooma/frontend` saves a signed-in choice through Identity and keeps the PageBanner locale on the same language.

Shared appearance palette roles and control/surface styles live under `packages/ui/src/appearance`.
The canonical Web bootstrap owns stored preference, first paint and browser chrome;
Settings calls the same controller rather than resolving a second palette. Existing dark/light
scheme attributes remain stable. Shared role values are resolved once from the palette. Existing
component styles must consume those roles without testing the active theme for ordinary UI.
Keep context-specific presentation (for example, text painted directly over loaded artwork)
separate from palette selection. The locked Pitch presentation cascade and banner/media ownership
are not part of a shared-control migration.

---

## 5. Backend domain structure and dependency direction

Substantial API domains follow this shape where applicable:

```text
apps/api/src/modules/<domain>/
  domain/
  application/
  infrastructure/
  http/
```

Small domains may omit empty folders, but they may not collapse transport, authorization, business policy, persistence, and infrastructure into an uncontrolled catch-all.

Expected direction:

```text
http -> application -> domain
infrastructure -> application/domain ports
bootstrap/container -> concrete implementations
```

Forbidden direction includes:

```text
domain -> Prisma
application -> Express
HTTP -> direct Prisma business logic
frontend -> database package
worker -> HTTP controller
one domain -> another domain's Prisma repository
lower-level canonical domain -> higher-level product domain
```

### Cross-domain ownership boundaries

Cross-domain collaboration uses explicit application capabilities/ports or orchestrators. The owning domain keeps its business rules, lifecycle, authorization, repositories, and canonical persistence mutations.

- A consumer uses the narrowest sufficient consumer-specific capability instead of depending on a complete foreign application service when a smaller boundary is sufficient.
- Application/domain code in one domain must not import another domain's `infrastructure/` implementation. Bootstrap/composition wiring may connect owner-provided implementations to explicit application/domain ports.
- No domain directly mutates another domain's canonical persistence. Shared transaction or atomicity requirements do not transfer ownership; the owning domain must expose an owner-controlled transaction-capable boundary when one is required.
- Orchestration coordinates multiple owners without becoming a new generic business owner or absorbing their authorization, repositories, business rules, or persistence authority.
- Universal cross-domain services, repositories, permissions gateways, duplicate canonical services, duplicate persistence owners, parallel business models, and competing sources of truth are forbidden. Shared packages may expose genuinely shared primitives but must not hide business ownership.

### No monolithic authorities

HOOMA must not create or expand monolithic scripts, contract files, services, repositories, frontend clients/stores, controllers, or modules that own unrelated domains.

A module called `shared`, `common`, `management`, `platform`, or `utils` is not exempt from ownership rules. Shared code may contain only genuinely shared primitives, never hidden business ownership.

A script must be single-purpose and bounded. Do not create a giant migration/repair/normalization script that changes independent domains together.

This rule is about ownership, not about the number of deployables. HOOMA is a modular monolith: one API, one Worker and one Web application hold many owned domain modules, kept apart by one-way dependencies and narrow ports. Splitting a domain into its own deployable is not required to satisfy this rule and is not a goal in itself.

When a file begins accumulating unrelated responsibilities, stop and split at the authoritative domain boundary before adding more behavior.

This rule exists for scalability and user experience as well as code cleanliness: unrelated products must not be forced to load, lock, validate, cache, query, or rerender together when the user is using one flow.

---

## 6. Canonical domain ownership

| Concept                                                                                                                                 | Canonical owner                             |
| --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Login identity/session                                                                                                                  | Identity/Auth                               |
| Web-session activity (`WebSession.lastSeenAt`)                                                                                          | Identity                                    |
| User presentation/profile                                                                                                               | Identity                                    |
| Profile avatar reference, upload and cleanup intent                                                                                     | Identity                                    |
| Global App Admin authority                                                                                                              | Platform Admin                              |
| Sensitive-operation history                                                                                                             | Audit                                       |
| HOOMA neighborhood community + membership                                                                                               | Communities                                 |
| Football Team, roster, responsibilities/capabilities                                                                                    | Teams                                       |
| Team badge/banner metadata and managed objects                                                                                          | Teams                                       |
| Athletes community, membership, join requests, Calendar                                                                                 | Athletes                                    |
| Team lineup                                                                                                                             | Teams                                       |
| Team challenge + accepted TeamGame coordination                                                                                         | Teams                                       |
| TeamGame officiating agreement and official result                                                                                      | Teams                                       |
| Referee Board operations                                                                                                                | Officiating                                 |
| Tournament results and standings                                                                                                        | Tournaments                                 |
| Event lifecycle, RSVP/waitlist, formation, check-in                                                                                     | Events                                      |
| Play Open Matches, player listings, match visibility                                                                                    | Play over Events                            |
| Shared transient Whistle engine                                                                                                         | Whistle                                     |
| Physical venue                                                                                                                          | Places                                      |
| Canonical venue country and IANA time zone                                                                                              | Places                                      |
| Place ownership/claim lifecycle                                                                                                         | Places                                      |
| Pitch capability/application/pricing                                                                                                    | Pitch over canonical Place                  |
| Pitch booking lifecycle and receipt status                                                                                              | Pitch over canonical Place                  |
| Venues & Classes listings, resources, availability, booking terms, reservations, class credits, gym visits and Open Match participation | Venues over canonical Places and Identity   |
| Dedicated Venue physical registration, verified ownership, geography, and gallery eligibility                                           | Places                                      |
| Watch activity/event use of venue                                                                                                       | Watch/Events using canonical Place directly |
| Watch Cultural Event poster metadata and cleanup                                                                                        | Events / `WatchCulturalEventDetails`        |
| FanHub discovery classification                                                                                                         | Places/Watch projection, never a role       |
| ULTRAS supporter community                                                                                                              | ULTRAS                                      |
| Athlete enrollment, Passport and sporting challenge                                                                                     | Arena                                       |
| Help/request + private responses                                                                                                        | Requests                                    |
| Physical donation offers/claims                                                                                                         | Donations                                   |
| Ride coordination/location privacy                                                                                                      | Rides                                       |
| Fundraiser/contribution                                                                                                                 | Fundraising                                 |
| Payment rails/intents/settlement                                                                                                        | Payments                                    |
| Domain-owned managed media metadata                                                                                                     | Owning domain; generic Media unshipped      |
| Media bytes                                                                                                                             | Object storage                              |
| Async work                                                                                                                              | Outbox + Worker                             |
| Post-activity Replay                                                                                                                    | Replay                                      |
| Aggregated Home/Now views                                                                                                               | Discovery/read models only                  |

Physical `Place` is the venue source of truth. Pitch extends Place through Pitch-owned capability/application behavior. Watch references canonical Place; it does not require a duplicate Watch venue entity or a generic capability model merely for symmetry.

Canonical `Place.countryCode` and `Place.timezone` are nullable physical-venue facts. Places validates and persists them through a dedicated verified-owner boundary and audit operation; Pitch management is the setup entry point. No historical values are inferred. Pitch remains the only owner of schedules, availability and reservations, and cannot make a venue bookable until both facts are present.

Pitch owns its Add-a-Pitch workflow and `/pitch/new` route. It may reuse the Places-owned canonical venue form fields, gallery upload and ownership-claim operations through their existing APIs. `/places/new?kind=PITCH` is only a compatibility redirect; the Places Spot form owns no Pitch provenance, pricing or submission-result orchestration. A duplicate of an existing approved Place does not create another Place or a Pitch capability. The canonical ownership claim is handled by Places. First-time Pitch capability onboarding remains reviewable by App Admin; after approval, an active verified owner directly manages the current Pitch profile through a Pitch-owned audited operation. Places supplies the narrow transactional active-owner authority check and remains the source of Place/ownership data.

Places owns managed-image reconciliation intent and its key/delivery contract. Upload preparation commits an existing OutboxEvent containing the exact planned key before object storage; publication consumes only the matching unexpired, never-claimed intent transactionally with `PlaceImage` insertion. New managed rows store their typed `PLACE_PHOTO` master key in nullable internal `PlaceImage.objectKey`; historical rows continue through the exact legacy key fallback without backfill. Gallery deletion queues the persisted typed key or historical fallback in the same transaction. The Places-owned Worker validates configured scope, Place/image identity and master variant, then uses the shared Outbox engine and checks canonical references before physical removal; no separate cleanup queue or media persistence model exists.

Pitch is the sole authority for Pitch reservation and its offline receipt status. Customers select Cash or payment by phone and pay the verified owner outside HOOMA; only that verified owner can confirm receipt. The venue owner confirms, cancels or records a no-show through Pitch-owned lifecycle repositories (`prisma-pitch-booking-lifecycle.repository.ts`) under the resource row lock; the shared Outbox/Worker infrastructure only closes ended reservations (`apps/worker/src/pitch/pitch-booking-close.ts`) and delivers lifecycle notifications. Reservation share links live in Pitch (`pitch-booking-share.service.ts`, `prisma-pitch-booking-share.repository.ts`, `pitch-member-shares.routes.ts`, `pitch-public-shares.routes.ts`; contract `contracts/src/pitch/shares.ts`). A game opened on a reservation is owned by Events (`Event.pitchBookingId`, a plain unique column with no cross-domain foreign key, validated through the Events-owned port `event-pitch-booking.reader.ts`, implemented by Pitch in `pitch-booking-play.reader.ts` and `prisma-pitch-booking-play.repository.ts`; Pitch reads the open game of a reservation only through the Pitch-owned `pitch-play-link.reader.ts` port, implemented by Events in `prisma-event-pitch-link.reader.ts` and wired in the container); the Worker cancels it on release (`apps/worker/src/events/pitch-booking-event-cancel.ts`). Group sharing is Pitch-owned id references (`PitchBookingShareTarget`); membership is answered by the owning domains through the `PitchShareTargetMembership` port composed in `apps/api/src/bootstrap/pitch-share-target-membership.ts`, and the group pages render `packages/frontend/src/pitch/PitchGroupBookingCards.tsx`. Nothing releases a future reservation automatically. Payments remains separately governed and is not required for these offline arrangements. Booking audit transitions, notifications, and slot release stay within their existing owning boundaries; no second payment ledger or payment provider is introduced.

Pitch discovery keeps immutable submission provenance separate from current ownership: active Places ownership drives the effective search classification, otherwise the original provenance is used. Places and Pitch directories each render one list. The shared UI badge registry selects one badge from authorized facts and renders it before the venue category in the card heading, while Places retains provenance and verification authority. Places retains Place metadata and ownership authorization; Pitch retains its listing summary and all resource/booking operations. Before verified ownership exists, the original publisher can edit only public Place details and Pitch summary; the Places-owned ownership lifecycle lock serializes those edits with claim approval. Pitch owns privacy-safe month and selected-day calendar projections, resolving current availability and prices through its existing schedules, rate rules, conflict reads, and canonical quote policy. Selected-resource search is resource-scoped in the existing Pitch search authority. Calendar reservation links carry field/date/time into the existing quote and booking flow; no second booking authority is introduced. The owner calendar remains separately authenticated and operational, including actual available-slot rates and complete slot prices. Pitch contracts own the setup-gap rule (`pitch/setup.ts`); the calendar service and the Manage Pitch checklist both consume it, so no second setup authority exists.

Pitch contracts remain available through the compatibility entry `@hooma/contracts/pitch`, with
schemas defined once in responsibility-specific modules. API route registration is grouped by
Pitch capability while preserving the existing public/member/admin composition. Booking persistence
is one lifecycle facade over quote, atomic creation, reads/projections and temporary receipt modules.
API and Worker consumers share one PitchResource row-lock helper from `@hooma/database`; the
Places-owned active verified-owner check remains a separate authority and is acquired before the
Pitch resource lock when both are needed.

One-for-one gallery replacement also uses the Places-owned media service and canonical Place transaction lock. A new immutable image ID replaces the old gallery record at its current slot in one commit, with the retired managed object's cleanup intent committed alongside the swap. URL and upload replacement share the existing Place/Pitch photo-control owner, without a new data table or queue.

Existing-gallery addition, prepared upload publication, deletion and reordering share a transaction-held PostgreSQL lock on the canonical Place row before gallery reads. Quota and membership checks remain inside those transactions; independent Places do not share a gallery lock.

Place metadata updates do not write `PlaceImage` rows. The Places-owned media service retains gallery mutation and authorization; the managed Place response exposes its existing permitted image limit for Edit Place controls. Edit Place and Pitch management reuse one Places-owned photo-control implementation, while initial suggestion retains its separate gallery creation path.

ADR-050 explicitly unfreezes durable Ride and Requests vertical slices. Rides owns ride offers, ride requests, participation, private meeting-point policy and Ride vehicle-photo metadata. Requests owns the single canonical `HelpRequest` domain, its Request Type/taxonomy selection, lifecycle/private-response behavior and Request media metadata. Request projections for Requests, Play and Athletes must remain views over that same HelpRequest owner rather than creating `PlayRequest`, `AthletesRequest` or another request persistence model.

The API's Ride module is split into areas in `apps/api/src/modules/rides`, each with its own routes, logic and data access: `offers` (what drivers post), `requests` (what passengers ask for), `matching` (seats, driver responses, accepting and declining), `trip` (My Rides, addresses, maps, directions, meeting point, contacts), `drivers` (vehicle profile, Driver Card, reports) and `shared` (journey rules, policies, errors, common rows). `ride-module.ts` builds the module and `ride-routers.ts` composes its routes. `shared/application/ride-journey.validator.ts` is the one journey-rule authority for Offers and Requests.

Areas import one way: `shared` ← `offers`, `requests` ← `matching` ← `trip`, and `drivers` uses only `shared`. Each Ride table is written only by the area that owns it; reads may join the others. When an Offer or Request must change rows it does not own, it declares what it needs (`offer-seats.ts`, `request-responses.ts`) and `matching` implements it inside the same transaction. `scripts/architecture-check.mjs` enforces both the import order and the table owners.

Driver responses to driver-selection Requests (Match Day Ride, HOOMA Places, Pick Me Up) live in their own Ride files: `packages/contracts/src/ride-request-responses.ts`, `ride-request-response` port/service/routes and `prisma-ride-request-response.repository.ts` in `apps/api/src/modules/rides/matching`, with its policy in `shared/domain`, and `RideRequestResponses.tsx` in `packages/frontend/src/rides`. They are not part of `rides.ts`, the Ride Offer or Request services, or the Offer repository; a reply reuses the existing Request visibility rule inside the response write transaction under the Request lock, and selecting a saved reply takes no Community membership check or lock.

Ride eligibility has one shared capability (merged in #582): the pure live-selection predicate `isSelectedResponseLive` lives in `@hooma/domain/rides`; the Prisma adapter `createRideEligibility(db)` with `communityRequestAudienceWhere`, `activeCommunityMemberWhere` and the 200-candidate recipient cap lives in `packages/database/src/ride-eligibility.ts` and is exported from `@hooma/database`, so the API and the Worker consume the same code. The API retains a compatibility re-export of `communityRequestAudienceWhere` in `ride-community-audience.ts`; no API-local copy of the rule remains. Consumers (Whistle, Notifications) receive only the narrow capability they need. Ride offer maps remain Ride-owned presentation. A narrow map-location projection reads approved canonical Place data (directly or through a linked Event), or a confirmed Ride-owned custom offer destination; coordinates do not enter the ordinary public Offer projection. Offer eligibility and resolved destination data are read from one repeatable-read snapshot. Public map-location returns 404 for missing or inactive Offers and 200/null for an active public Offer without usable coordinates. The selector searches addresses through the existing configured server-side provider when requested; map/GPS coordinate confirmation never depends on reverse lookup. It prefers confirmed coordinates and identifies schematic/unavailable previews. Ride provider failure diagnostics contain only provider identity, operation, HTTP status and an allowlisted failure category, never request data, raw responses, URLs or credentials. Request pickup coordinates remain requester-only except the explicitly consented live selected-driver read below; a single Request read (public, Community-audience, owner) carries the same Ride-owned public destination map location (`ride-destination-map-location.ts`, shared by Offer map-location and Request detail; never in list reads), so private pickup is never projected to other viewers. Private Ride maps use the shared street tiles (owner decision, 23 Dec 2026). A selected driver's access to the Request's saved private pickup is Ride-owned consent on the existing `RideRequestDriverResponse` record (`meetingPointSharedAt`, owner `PUT`/`DELETE .../responses/:responseId/meeting-point-share`, set and cleared under the Request row lock) and is read only through the driver's own `/responses/me` state in one repeatable-read snapshot, only while the response is `ACCEPTED`, the Request is `MATCHED` and consent is set; Request cancel/complete/expiry and a saved-pickup edit clear it in the same transaction, and no other read or list carries the pickup. Exact meeting-point reads/maps require current participation and Offer authorization; closure revokes access. Public map responses revalidate after destination updates and advertisement closure.

HOOMA Help presents Requests, FundMe and Donations as one product family while keeping three independent owning domains. Requests owns `HelpRequest`; Fundraising owns campaign and contribution state; Donations owns physical-item giving; Payments remains separately governed. Shared Help access/taxonomy/media transport may be reused only through narrow explicit boundaries.

ADR-052 authorizes Community-scoped RideRequest audience projection into HOOMA NOW without changing ownership. Ride owns the canonical request, audience scope and exact `RideRequestCommunityAudience` target rows. Ride also owns explicit `RideOfferCommunityAudience` targets and the two Athletes Ride audience relations. Communities and Athletes own the membership facts used for driver, requester and viewer authorization. HOOMA NOW is presentation/composition only and must not create copied RideRequest payloads, a second lifecycle, a second status field, or a Community-owned Ride request table.

ADR-054 authorizes the Athletes foundation as its own HOOMA-connected domain inside the existing API/frontend/database architecture. Athletes owns `AthletesCommunity`, `AthletesMembership`, and `AthletesJoinRequest`; it reuses canonical `User` and must not extend or store lifecycle records in the Communities or Teams tables.

ADR-057 keeps the private Athletes Calendar inside the Athletes domain. `AthletesCalendarEntry` is separate from the canonical Event/Play/Watch lifecycle. Active Athletes members may read bounded, cursor-paged Calendar ranges without taking the parent lifecycle row lock. Founder Calendar create/edit/cancel mutations reuse the existing Athletes community `FOR UPDATE` lifecycle lock and recheck active Founder authority inside the same transaction, so archive and Founder Calendar writes serialize through one authoritative lifecycle guard.

ADR-058 adds Athletes-owned `AthletesCalendarRsvp` state with `GOING | MAYBE | NOT_GOING`, one row per User/Calendar entry, active-member write authority, and no reuse of generic Event RSVP. ADR-059 narrows RSVP locking to a shared Athletes lifecycle guard (`FOR SHARE`) so independent RSVP writers may proceed concurrently while still conflicting with exclusive archive/member-removal/Calendar-cancellation mutations. Retained RSVP rows from former members remain durable history but are excluded from current Calendar aggregate counts.

---

### Venues & Classes ownership and UI

Venues is one independently loaded feature entry (`venues-classes`) in the existing modular monolith. Its application, domain, HTTP and persistence modules own all offers, time windows, classes, credits, reservations and public Open Match state. A canonical Places reader supplies physical venues, verified ownership and gallery eligibility. Places owns the reusable location/contact/gallery questions, submission writer and uploads. New-place listing creation composes those questions within the single Venues guide and writes only at final review. Venues owns the resulting private unpublished listing; Places authorizes draft access only for the originating Venue submitter, distinct from verified publication authority. The draft is absent from public discovery and cannot be booked. The actual shared map address control resolves selections for both Play and Venues; its owning stylesheet has palette defaults outside Play. No Watch discovery is produced by Venue registration. Venue-specific galleries support six photos, with three required for newly registered Venue publication; unrelated Place and Pitch limits are unchanged. Notifications and group membership use their existing domain boundaries; the notification writer refuses a repeated or excess match invitation. Venues owns the Place owner’s approval of an instructor’s class and the expiry of undecided requests, and counts only approved listings and unexpired requests toward publication and capacity. Shared calendar, phone, map and appearance primitives do not own Venue business state. The approved feature HTML governs exact owner and customer question flows, with typed source components instead of demo storage or generic legacy forms.

## 7. Persistence architecture

- **PostgreSQL** = durable business truth and durable metadata.
- **Redis/Valkey** = explicitly transient/disposable state.
- **S3-compatible object storage** = managed media bytes for domain-owned media flows such as Ride/Arena and any future generic Media architecture.

Rules:

- Prisma schema, migration SQL, repository behavior, service assumptions, and contracts must agree.
- Every durable schema change uses a committed migration; no production `prisma db push` shortcut.
- Important invariants use database constraints/indexes/locking where appropriate.
- Tables remain single-purpose and owned by their domain semantics.
- Do not add speculative tables for unassigned future features.
- After release, shipped migration history is forward-only.
- Migrations are applied by the pre-deploy step of each API service that owns a database, before that service starts; the Worker and Web never run migrations. Every API service pointing at one database runs the same idempotent `prisma migrate deploy`, which serializes on the Prisma advisory lock. Because API, Worker and Web deploy independently and cross-service order is not guaranteed, a schema change that ships with code is additive first so any live revision pair stays compatible.

### Whistle persistence boundary

Whistle metadata/quota/context/expiry truth is durable where designed; Whistle body remains Redis-only and must never fall back to PostgreSQL, audit metadata, outbox payloads, notifications, analytics, URLs, or logs. Visibility is based on `expiresAt > now`; normal API reads/writes do not physically delete expired metadata, and bounded metadata cleanup belongs to the Worker.

### WebSession activity boundary

`WebSession.lastSeenAt` is Identity-owned durable web-session activity metadata. Identity touches it only while resolving a valid WebSession and throttles writes to at most once per 60 seconds per session. Activity projection uses only unrevoked, unexpired WebSessions; it does not create Redis presence, Telegram activity fallback, online/offline flags, or a second presence table.

Cross-domain consumers must use an Identity application port rather than query `WebSession` persistence directly. Step C exposes the batched `UserLastSeenReader`, which returns each requested User's most recent `lastSeenAt` across active WebSessions or `null` when no active WebSession exists.

---

## 8. Identity and authentication

HOOMA has one canonical `User`.

```text
WebCredential/WebSession -> User
TelegramIdentity         -> User
```

If valid Web and Telegram credentials resolve to different Users, return `AUTH_CONFLICT`. Never guess, silently merge, or choose one identity.

Web activity is session-derived rather than generic presence. Identity owns `WebSession.lastSeenAt`, updates it at the session-resolution boundary with a 60-second per-session throttle, and exposes only the narrow batched activity reader required by consumers. Athletes may project that nullable value onto its existing active member list but does not own or write WebSession state.

Replaceable Telegram bot identity/configuration belongs in environment variables.

Web password recovery remains Identity/Auth-owned. Telegram-backed recovery creates a short-lived HOOMA UserNotification only when the WebCredential and TelegramIdentity already resolve to the same canonical User. The authenticated Telegram Mini App notification action generates the one-time code; password recovery does not use Telegram Bot API message delivery. Recovery challenge persistence belongs to Identity; successful reset updates the WebCredential and revokes WebSessions. Unverified stored email is not recovery authority.

---

## 9. Authorization and API boundaries

Public privacy-safe reads:

```text
/api/public/v1/*
```

Authenticated/private member actions:

```text
/api/v1/*
```

Global Platform Admin actions:

```text
/api/v1/admin/*
```

Authorization is server-side. UI hiding is never security. `PLATFORM_ADMIN` is global only; scoped domains use their own roles/capabilities.

---

## 10. Frontend architecture

Current HOOMA frontend ownership:

```text
apps/web/src/
  application shell/runtime-specific presentation

packages/frontend/src/
  domain feature UI and API integration

packages/ui/
  platform-neutral presentation/tokens/assets

apps/telegram/
  Telegram deployment/runtime facade for shared frontend
```

Rules:

- one permanent navigation model;
- one shared frontend transport contract;
- domain-owned API clients rather than one cross-product management client;
- `packages/ui` stays domain-neutral presentation: the application shell composes account-navigation presentation models (sections and items) and the UI package renders them without knowing Teams, Athletes, Pitch, Events, Notifications or Platform Admin;
- Web cookies and Telegram initData remain distinct auth transports;
- Telegram safe-area/lifecycle/navigation remains explicitly supported;
- the application shell owns the shared Back route policy and host callback; the domain-neutral UI package owns the 44px Back chevron and its palette-derived feedback. Web and Telegram consume the same dismiss-first action, with explicit safe direct-entry fallbacks; domain-specific completion/return links retain their owners and draw the same `HoomaBackIcon`; the shell's own chevron sits in the content area and is hidden on any page that already draws one.
- no duplicate feature tree merely because Telegram is separately deployed;
- domain state should load independently enough that one product flow does not make unrelated products block or rerender.

---

## 11. Current navigation and routing

Permanent bottom navigation:

```text
Home | Play | Watch | HOOMA | Athletes
```

`Athletes` owns the fifth permanent navigation slot and routes to `/athletes`. Pitch remains a real standalone product at `/pitch`; it was removed only from the permanent bottom navigation.

Current Home gateway is the shipped 3 x 2 source-backed layout:

```text
HOOMA | Teams | Pitch
Places | Ride | Requests
```

Current source-backed routes and ownership:

- HOOMA -> `/hooma`
- Teams -> `/teams`
- Pitch -> `/pitch`
- Places -> `/places`
- Ride -> `/rides`, presented as Drive: one Ride-owned homepage with eight predefined shortcut entries over the existing child routes for Matchday requests, requests, offers, editing and My Rides; general (`GENERAL`/Anywhere) transportation remains a canonical context in the Offer and Request workflows
- Requests -> `/requests`, with Help child routes `/requests/fundme` and `/requests/donations`; `/fundme` remains a compatibility redirect to the FundMe tab

Requests owns its canonical server-backed search, projections, detail/lifecycle behavior, responses and Request media. Donations separately owns free-item offers, private claims, quantity reservation, protected pickup data and ordered item photos through its own tables, service, routes and media cleanup. Fundraising separately owns campaign discovery, contribution intents and audit lifecycle, confirmed-only totals, organizer updates, public crypto destinations and campaign cover media. `/requests/fundme/:fundraiserId` is the Fundraiser detail route; `/fundme` remains a compatibility redirect.

Tournaments is an independent API module at `/api/v1/tournaments` (Tournament-owned `KNOCKOUT` or single-round-robin `LEAGUE` competitions, entries, fixtures, official results, corrections and standings derived from those results; Teams contributes only its narrow capability and public identity answers); its phone-first frontend is `/tournaments` (list and organizer creation) and `/tournaments/:tournamentId` (entries, organizer decisions, start, bracket or League standings, fixtures and results), reached from a Tournaments link in the Teams tab bar. Gamers remains an independent implemented route family at `/gamers`, but it is not listed from the Home gateway. Athletes is an independent implemented route family at `/athletes` and is reached from permanent navigation. ULTRAS remains an independent future domain and is not routed from Home.

HOOMA creation is Communities-owned and creates only canonical HOOMA neighborhood/local Communities. Team creation is Teams-owned and available to any authenticated user as an independent Team; the creator may optionally select a canonical HOOMA Community they actively Found or Coach. Standalone Team authority comes from direct Team responsibilities. The optional Communities-owned continuation is `/hooma/new?after=team-create` back to `/teams/new?communityId=<created-id>` after successful HOOMA creation. Team roster membership remains independent of Community membership.

Ride remains Ride-owned. Requests, Fundraising and Donations remain separately owned; Payments remains separately governed and is not pulled in merely because FundMe targets Cash/Crypto contribution coordination.

The current HOOMA creation action is:

```text
Create a HOOMA Community -> /hooma/new
```

There is no HOOMA-owned Team or ULTRAS selector. ULTRAS is unavailable until its independent domain ships. Arena opens from Athletes and is not part of HOOMA creation.

Core routes include:

```text
/
/login
/register
/play
/watch
/hooma
/athletes
/pitch
/places
/teams
/arena
/arena/challenges
/arena/open/:openId
/arena/live
/arena/ranks
/arena/catalogue
/arena/training
/arena/athletes/:username
/requests
/requests/fundme
/requests/donations
/rides
/fundme
/profile
/settings
/admin
```

A route may truthfully show coming-soon/unavailable state until its real vertical slice exists.

---

## 12. Configuration and deployment

### Canonical runtime/API authority

Production topology is role/data-authority based, never name based.

- Each environment has one canonical live API role for normal product traffic.
- Production Web and Telegram explicitly target that canonical API through the Web `/api/*` proxy
  path.
- `HoomaUltimate-staging` is the owner-designated working service for the `phase-0-foundation` build (AGENTS.md §0), not an additional disposable test environment. The rule below concerns isolation claims, not that designation. A service named `staging` is not genuine staging merely because of its label. Genuine staging
  requires independently isolated runtime/data authority appropriate to its role; a service sharing
  production database/Outbox/storage authority is production/canary authority and must be
  treated/documented accordingly.
- Production Web must use an explicit API origin. A missing production API origin must fail closed
  instead of silently selecting a legacy or staging-labelled service.
- Production Web/Mini-App origins must be explicit HTTPS product origins. Localhost defaults are
  development-only.
- The Telegram Mini App entry resolves to the canonical Web `/telegram` entry. There must be one
  configuration authority for that entry URL; duplicate or orphaned variables must not compete for
  ownership.
- Exactly one process per Telegram bot/environment may own startup-time external Telegram menu
  configuration.
- Runtime/service renames, routing changes and environment isolation are infrastructure migrations
  and require fresh live evidence plus bounded deployment verification.

Geographic functionality (maps, geocoding, routing, tiles, directions links) uses the approved OpenStreetMap and driving stack. No Google geographic API, SDK, key or link is a dependency; `scripts/architecture-check.mjs` rejects them in source, configuration and package manifests. Hosted environment variables are not exempt: a geographic Google variable on a service is configuration drift to remove under owner authorization.

Replaceable configuration belongs in environment variables, including database/Redis/storage
credentials, origins, Telegram bot configuration, and Mini App configuration.

`OFFICIATING_CONFIRMATION_ENABLED` is read by the API at startup and is enabled only when its value is exactly `true`; unset or any other value keeps new tracked activation and kickoff disabled. For a release that enables TeamGame and Tournament tracked officiating, set it to `true` consistently on every API replica only after the compatible schema is installed and the release is authorized. Turning it off blocks new activation and kickoff, but does not stop review, return, resubmission or confirmation for a fixture already kicked off; both canonical result writers remain wired. Do not toggle it off while a tracked fixture is live. This is application configuration; this task does not change hosted variables.

Hosted migration preflight for the sporting integration: inspect the exact environment's `_prisma_migrations` rows and checksums, failed/rolled-back entries, schema drift and relevant data before applying anything. Confirm how the five sporting migrations (`20261214100000`, `20261214110000`, `20261214120000`, `20261214130000`, `20261214150000`) will run relative to foundation migration `20261214153500_ride_driver_registration`. A database that already applied `20261214153500` will apply these newly introduced, earlier-timestamped files as pending migrations afterward; validate that actual pending order and dependencies rather than assuming the clean-database chronology. Inspect existing `OfficiatingMatch` contexts and TeamGame references before adding the exactly-one-context check/FK, and validate existing `TournamentMatch` / result-revision rows against the replacement draw check and nullable winner before dropping/replacing constraints. Check DDL locks, API-version compatibility during rollout, backup/recovery and the authorized cutover sequence. Fresh-database migration success does not satisfy these hosted checks.

Production claims require evidence from the exact deployed commit. A successful build alone does not prove a complete user flow.

---

## 13. Verification architecture

Repository verification is read-only. CI detects drift; it must not repair or commit source.

Applicable verification includes:

```text
npm ci
npm run db:generate
npm run db:validate
npm run db:migrate:deploy   # migration work / disposable or intended DB
npm run architecture:check
changed-file formatting gate
npm run lint
npm run typecheck
npm test
npm run test:integration
npm run build
npm run deploy:preflight
npm run security:check
npm run db:migrate:status
```

A gate that did not run because an earlier gate failed is not evidence of success.

---

## 14. Safe architecture evolution

For every task:

1. Identify the canonical owning domain.
2. Search existing models/contracts/services/routes/repositories/UI/scripts/docs.
3. Trace all consumers and persistence boundaries.
4. Check open PRs and concurrent ownership before editing.
5. Define the smallest complete vertical slice.
6. Extend the existing authority instead of creating a parallel implementation.
7. Keep dependency direction one-way; use orchestration for cross-domain workflows.
8. Update `requirements.md` when product behavior changes.
9. Update this file when architecture/current topology changes.
10. Update `docs/DECISIONS.md` when an architectural decision changes.
11. Update `docs/CANONICAL_MODEL.md` when canonical data/authority changes.
12. Update `progress.md` when a durable implementation milestone or verification fact should be retained.
13. Verify with real infrastructure where concurrency, persistence, TTL, migrations, or deployment semantics matter.
14. Report exact changed files, documentation updates, proof, current commit, remaining risk, and evidence-based score.

No task is complete while affected governing documentation still describes the old source state.

## PageBanner ownership

Platform Admin owns PageBanner placement administration and authorization. The PageBanner module owns placement/slide metadata, destination policy, media lifecycle intent and public projection. PostgreSQL stores placement, slide and processed-variant metadata; object storage stores image bytes; the existing outbox/Worker authority reconciles abandoned and retired objects. PageBanner uses the canonical AuditWriter for Admin mutations and does not create a generic Media owner or cross-domain persistence authority.

The shared frontend PageBanner API owns bounded optional session preparation. The mounted `PageBanner` owns its active readiness lifecycle; the API uses identity-guarded leases to suspend new unrelated metadata/queued artwork until mounted decode and a visible frame (or a terminal empty/disabled/failure outcome). Active preparation bypasses the background slot. Existing requests may finish; no additional backend, persistence or runtime owner is introduced.

Whistle delivery durability uses the existing canonical Outbox: the Whistle repository commits metadata, quota enforcement and metadata-only notification intent atomically. The Worker notifications handler reuses the canonical recipient/type/whistleId upsert and existing Outbox lease/retry/FAILED handling. The HTTP send path performs no notification delivery or extra quota read after commit. PostgreSQL/Redis commit ambiguity and transient-body loss remain explicit residual risks; no distributed transaction or durable message-body fallback is introduced.

Identity moderation delivery uses that same Outbox and Worker. The Identity admin repository commits each sanction/clear mutation, its existing audit row and a metadata-only notification intent atomically. Worker delivery uses the established recipient/type/sanctionId unique key and preserves readAt on replay. Moderation reason text remains only in the existing sanction/audit records and is excluded from notification intents. No moderation authority or sanction mechanics move to Notifications.

## Global Maps V4 and lightweight product worlds

Apply ADR-079: shared frontend maps/device/picker/viewer and backend geolocation/routing capabilities own geographic mechanics; domain consumers retain their own records, eligibility and authorization. One provider chain, no Google geographic fallback, driving-only directions, from openrouteservice when hosted (ADR-099) or the local OSRM gateway in development. Load interactive maps on demand and avoid private coordinate caching or external tile disclosure. Preserve one Web/Telegram product. Each product world loads only its own required queries, components, providers and shared capabilities; no unrelated initialization, polling, locks or rerenders. Canonical global Media, Storage, Hardening and Maps remain protected.

Places owns venue archive and time-zone change; it calls the narrow `PlaceReservationGuard` port (`places/boundary/place-reservation-guard.ts`) inside its own transaction, and Pitch provides the implementation (`pitch-place-reservation-guard.persistence.ts`, wired in the container) that takes the field row locks and reports unended ACTIVE bookings. Places imports no Pitch code.

### Profile Pitch ownership composition

Profile consumes Pitch's bounded owner-profile HTTP capability. Pitch composes a narrow Places-owned verified-venue reader and an Identity-owned public-disclosure reader in the API bootstrap. Places alone reads PlaceOwnership and venue/capability eligibility; Identity alone persists disclosure preferences. The Profile component links business edits to the existing Pitch listing editor instead of storing or editing a duplicate business record. The read capability returns public venue fields, pagination and no internal ownership or account metadata.
