# HOOMA — REQUIREMENTS

Status: **Primary product acceptance contract**  
Repository/workspace: `funmarket/HoomaUltimate`  
Product name: **HOOMA**

`HoomaUltimate` is only the repository/workspace name used to distinguish this rebuild from older HOOMA codebases. The application, UI, API branding and product language are **HOOMA**.

This file defines product behavior and acceptance rules. It is not a progress ledger, freeze plan, implementation-order document, or proof that a future feature is already built.

For working rules, read `AGENTS.md` and `docs/LIVING_BUILD_PLAN.md`. Architecture belongs in `structure.md`; canonical data/authority belongs in `docs/CANONICAL_MODEL.md`; architectural decisions belong in `docs/DECISIONS.md`.

---

## 0. Product definition

HOOMA is a football/community activity platform delivered through:

- a normal Web application;
- a Telegram Mini App delivery surface;
- one shared API;
- one shared PostgreSQL database;
- Redis/Valkey for explicitly transient state;
- an asynchronous Worker where durable background work is required;
- S3-compatible object storage for managed media bytes used by current domain-owned media flows and any future generic Media architecture.

Older HOOMA repositories and historical implementations are no longer active behavioral or visual donors (`AGENTS.md` §0). Current HOOMA source, these documents and the latest adopted owner decisions define behavior; historical material never defines the runtime, schema, migrations, auth architecture, or completion state.

---

# 1. Global product principles

## 1.1 Public first, authentication at the action boundary

Users must be able to browse meaningful privacy-safe public content without signing in.

Authentication is required when a user attempts a protected action such as:

- join;
- RSVP;
- create;
- edit;
- manage;
- claim;
- contribute/pay;
- challenge;
- send/read member-private Whistles;
- access member-private content.

Everything a regular user can browse outside a private space is open to visitors without an account (owner decision, 23 Dec 2026). Opening a page never forces a sign-in; an action (create, join, Whistle, enter a team) asks for an account. Web guests attempting a protected action must be sent through a validated internal `returnTo` path, and a create form asks before it is filled in. Telegram users authenticate through validated Mini App initData rather than the classic Web login flow.

## 1.2 One product, two authentication transports

HOOMA has one canonical User and one business-data source.

Web and Telegram are separate authentication transports into that same product:

```text
WebCredential/WebSession -> User
TelegramIdentity         -> User
```

No heuristic merge is allowed.

Initial Web registration and Telegram account activation offer an optional device-location permission action. An existing browser grant is observed without acquiring a position. Only an explicit action may request the browser/OS permission through the shared Device GPS capability; declining, unavailable GPS or a pending request never blocks account creation. This setup does not persist or send coordinates, create an account location preference or authorize location sharing. Future eligible features acquire their own positions on demand under their existing privacy and confirmation rules. Browser/OS revocation remains authoritative; no background tracking or automatic retry.

## 1.2A Product-owner locked Web/Telegram equivalence

**PRODUCT OWNER LOCK:** Agents may not change or weaken this requirement without explicit Product Owner approval.

Browser HOOMA and Telegram Mini App HOOMA are two delivery/authentication contexts of the **same product implementation**. They must share the same product routes, feature behavior, business rules, canonical records, navigation model, visual design system and API/domain behavior.

Allowed Telegram-specific differences are only host/runtime capabilities that the normal browser does not provide, including validated initData authentication transport, Telegram WebApp lifecycle, safe-area/viewport behavior, BackButton, haptics/native integration and other explicitly adopted Telegram host features.

Telegram must not become a second product frontend, second router/shell, duplicate feature tree, duplicate canonical asset tree, alternate business workflow, or separate backend. A legacy Telegram deployment may exist only as a compatibility/runtime facade into the canonical Web application.

### Tournament fixture viewers and referees

Tournament viewers, including signed-out visitors through `/api/public/v1/tournaments`, can read a server-owned, team-level Match Stats projection built only from canonical confirmed facts (or authorized live facts). The projection contains no individual identities. A missing fact or unsupported metric is shown as “Not tracked,” never as a browser-computed or fabricated zero. Individual player fact rows remain restricted to the organizer and current coaches of fixture teams. Referee controls remain server-authorized and read-only viewers cannot gain authority through UI state.

The word **Admin** is reserved for global application authority only.

Canonical global role:

```text
PLATFORM_ADMIN
```

Scoped domains use their own product terminology, such as:

- Founder;
- Coach;
- Assistant;
- Leader;
- Moderator;
- Member;
- Player;
- Owner.

A Team manager uses the **Coach Control Room**, never a generic Admin Dashboard.

## 1.4 One canonical source of truth per concept

There must be one authoritative owner for each durable concept, including:

- User identity/presentation;
- HOOMA Community;
- Team;
- Event;
- Place;
- payment state;
- ULTRAS group;
- Whistle metadata;
- media metadata.

Different screens may project the same record but must not create competing physical entities or parallel role systems.

## 1.5 Product utility over social-feed mechanics

HOOMA is built around football activity, local community coordination and real-world participation.

Do not introduce permanent follower/feed/engagement mechanics merely to imitate a social network. Shared transient features such as Whistle must keep their explicit product rules and retention boundaries.

---

# 2. Locked navigation and information architecture

## 2.1 Permanent bottom navigation

Exactly:

```text
Home | Play | Watch | HOOMA | Athletes
```

`Athletes` is the fifth permanent bottom-navigation item and routes to `/athletes`.

Pitch remains a real standalone product at `/pitch` and a Home gateway. Removing Pitch from permanent bottom navigation does not remove, merge, or deprecate the Pitch domain.

**Page return navigation.** Every secondary page shows exactly one Back arrow, in the page and never beside the app logo: the page's own named back link where it has one, otherwise the shared chevron above the content. All use the same chevron, dimmed at rest in a round chip and full strength on hover or press, tight under the top bar. Primary bottom-navigation destinations and Telegram Home show none. The shared chevron and Telegram Back dismiss the topmost open layer first, return through known app history where available, and use a safe owning route for direct entries; a page's own link keeps its named destination. The full-screen Create Match wizard uses the same chevron and returns one form step at a time.

## 2.2 Home gateway

Home contains these six primary product gateways in this exact current order:

```text
HOOMA | Teams | Pitch | Places | Ride | Requests
```

The visible Home label is `Places` for canonical Places discovery at `/places`. The source may retain an internal `spots` identifier for that gateway; that internal id does not create a second venue domain and does not make `Spots` the current visible Home label. Watch may still use `Spots` as Watch-owned product language independently.

ULTRAS, FundMe and Donations are not separate Home discovery gateways in the current IA. FundMe and Donations live inside the HOOMA Help/Requests family at `/requests/fundme` and `/requests/donations`; their richer domain behavior must still come only from their own authorized slices and must never be faked by frontend-only state.

Ride exposes its Ride-owned gateway and real frontend routes through its current vertical slice. Requests may expose only behavior actually implemented by its Requests-owned slices. FundMe and Donations may expose only behavior actually implemented by their Fundraising- and Donations-owned slices. No Help surface may fake backend completion, listings, matching, claims, contributions, payments or persistence.

## 2.3 HOOMA creation

`/hooma` is the Communities-owned product surface. It creates only canonical HOOMA neighborhood/local Communities through `/hooma/new`.

Teams and future supporter-community domains keep their own creation surfaces. Any authenticated user may create an independent Team from `/teams/new`; linking one canonical HOOMA Community is optional. When selected, the creator must be an active Founder or Coach of that Community. A valid `communityId` query parameter may preselect an eligible Community; otherwise the form defaults to an independent Team. The optional Communities-owned `/hooma/new?after=team-create` continuation returns successful Community creation to `/teams/new?communityId=<created-id>`. Team players are canonical Users and do not need to share Community membership. Future supporter-community work must ship through its own domain route when authorized.

Do not implement this as one generic database `CommunityType`, one generic creator, or a selector that calls Team or future supporter domains “Community type” options inside the HOOMA page.

After successful creation, the canonical entity is discoverable in its own product feed:

- HOOMA Community -> `/hooma` HOOMA feed;
- Team -> `/teams` Teams feed.

No flow may duplicate one created entity into another domain merely to make it appear in a feed.

Arena opens from the bottom bar and has no Home gateway of its own. FundMe is presented under Requests navigation and served by its independent Fundraising domain; Payments remains separately governed.

## 2.4 Athletes foundation

Athletes is a separate HOOMA-connected sports-community domain inside the existing HOOMA application. It uses canonical `User` identity, its own `AthletesCommunity`, `AthletesMembership` and `AthletesJoinRequest` lifecycle, and its own `/athletes` product routes.

Athletes is not a HOOMA Community subtype, not a Team subtype, not a generic creator option, and not an authorization to create `CommunityKind.ATHLETES`, `CommunityType`, `Community.type`, `GenericMembership`, `GenericCommunity`, `CreateAnythingPage`, `CreationService`, or `createEntity`.

Current Athletes behavior includes public discovery/detail, create, update/archive, join/request/cancel, manager request approval/decline, member list, direct-add by canonical username, bounded member removal, and an Athletes member Whistle Board through the shared Whistle engine. Equipment, marketplace, Payments, Ride integration, Requests integration, FundMe and ULTRAS remain separate slices unless explicitly implemented by their owning domains.

Current Photo Board behavior is member-private and Founder-curated. Only an active `FOUNDER` membership in the same active Athletes community may upload or delete Photo Board photos. Active `MODERATOR` and `MEMBER` memberships may view but may not upload or delete. Outsiders, public/anonymous users, memberships from another Athletes community, and archived Athletes communities are denied active Photo Board access. Photo Board metadata is Athletes-owned durable PostgreSQL data, image bytes use shared object storage, and accepted JPEG/PNG/WebP uploads up to 5 MiB are normalized server-side through the shared `PHOTO_STANDARD` profile to the WebP `master` variant with a maximum 2048px edge and no enlargement before durable storage. Founder deletion removes the canonical Athletes Photo Board record and queues the existing Athletes object-reconciliation cleanup path; it does not create a generic Media or social-feed authority. The current Photo Board has no captions, likes/reactions, comments/replies, albums, manual ordering, moderator/member curation, or public board.

The Athletes Calendar is member-private Athletes-owned schedule data for one `AthletesCommunity`; it does not reuse Event, Play, Watch, Pitch or Arena lifecycle state. Active same-community `FOUNDER`, `MODERATOR` and `MEMBER` memberships may list Calendar entries through bounded interval-overlap ranges of at most 45 days, while only the active same-community `FOUNDER` may create, edit or cancel entries. Calendar entries require `endsAt > startsAt`, store a valid IANA timezone, and new-entry UI defaults that timezone from `Intl.DateTimeFormat().resolvedOptions().timeZone`, using `UTC` only when the runtime cannot provide a valid IANA timezone; no GPS/location permission is required. Cancellation is one-way and idempotent, cancelled entries remain visible, and archived communities, outsiders and cross-community memberships cannot access active Calendar content. Calendar reads use ordinary active-member authorization without taking the Athletes lifecycle row lock. Founder Calendar create/edit/cancel mutations reuse the existing Athletes community exclusive `FOR UPDATE` lifecycle lock and recheck active Founder authority inside the same transaction. Active same-community members may RSVP `GOING`, `MAYBE`, or `NOT_GOING`; one response exists per User/Calendar entry and changing status updates that response. RSVP writes use a shared `FOR SHARE` Athletes lifecycle guard, recheck active membership and same-community/non-cancelled Calendar scope in the same transaction, and may proceed concurrently with other shared RSVP writers while still conflicting with exclusive archive, member-removal, and Calendar-cancellation lifecycle writes. RSVP rows remain durable after membership ends, but current Going/Maybe/Not-going aggregate counts include only current active same-community memberships. Cancelled entries reject new RSVP changes and use the same current-active-member aggregate semantics rather than pretending the retained rows are a cancellation-time snapshot. Athletes Calendar RSVP remains separate from generic Event RSVP/waitlist state.

The Founder may add, change, or clear an optional Calendar meeting point by explicitly confirming a complete point and readable label. Existing address-only plans continue to work. Active members of that Calendar can view the meeting point and open a private preview. Driving directions require an available approved provider and authorized access to the current plan. Calendar visibility grants no Ride authorization, and no location is shared automatically.

Active Athletes remains the existing active Athletes member list; WebSession activity does not filter membership. Each member row may show the canonical User avatar, display name, `@username`, Athletes role, and a text last-seen value derived only from Identity-owned `WebSession.lastSeenAt`. Identity returns the most recent `lastSeenAt` across that User's active, unrevoked, unexpired WebSessions. If no such session exists, the member remains visible with nullable activity rendered as `No recent web activity`. This feature does not create online/offline status, green/red dots, Redis presence, Telegram activity fallback, a second presence table, or a duplicate profile/card model. Clicking the member identity continues to use the canonical `/profile/:username` route.

The Athletes hub keeps its shared banner and displays **Athletes** (`/athletes?tab=athletes`), **Venues & Classes** (`/athletes/venues`, the default when the hub is opened at `/athletes`), **Communities** (`/athletes?tab=communities`) and **Gear Up** (`/athletes/gear-up`). Venues & Classes owns offers, availability, sport-specific guest and safety facts, bookings and Open Matches, and references canonical Places for physical venues. New physical venue submissions require a valid-format public business phone from Places; bookings require a valid-format private callback phone. A published physical venue may expose its existing public business phone through a Call venue action; guest contact details are never publicly projected. The ordering user is responsible for the full reservation amount including all reserved open spots; an estimated per-person share is informational and never creates a second payment or charges joining players. An Open Match is a confirmed upcoming reservation with a bounded number of seats already reserved in the same booking; concurrent joins use that reservation’s canonical lock and cannot overbook. The organizer can open or close already-reserved spots without changing the agreed total; changing the reservation capacity requires an explicit booking change. Share links expose only public match facts. Community/Athletes shares require current group membership and expire from discovery at kickoff; private booking, contact and participant sizing answers remain authorized only. Gym passes grant individual access only during the purchased term and configured access hours; they do not continuously occupy bookable rooms. A confirmed visit pack uses its purchased offer’s visit count; an authorized venue manager records each visit with idempotent, locked redemption and no negative balance. Confirmed class packs reserve their first timed session and retain the purchased remaining credits. Customers reserve later sessions against the same resource availability and canonical booking writer without another base charge; pending sessions hold credits, cancellation or refusal before the session releases them, and overlapping sessions or exhausted packs are refused. Existing purchased class credits remain available to their customer when a listing is unlisted but still eligible, and live pack terms cannot be changed to strand the purchase. An independent instructor’s class at another owner’s Place is public and bookable only while that Place’s verified owner approves it; the owner is notified of the request and the instructor of the answer. A pending booking request expires 48 hours after it is made, or at its start if sooner; while pending it holds its capacity, and an expired request holds none and cannot be decided. A customer can keep only a limited number of requests pending at one listing. Players in an Open Match are notified when its booking changes. The organizer can invite a HOOMA member by username to one match: the notification opens that match, a member is invited at most once, a match sends at most 30 invitations, and an invitation holds no spot and changes no payment. The Athletes directory lists published Athlete Passports with search and sport, country and opportunity filters.

Athletes is a permanent navigation destination at `/athletes`. It must not appear inside the HOOMA Community create section.

## 2.5 Places tabs

The Places directory exposes:

```text
LOUNGES/CAFES | PITCH | FANHUB
```

Default: `LOUNGES/CAFES`.

## 2.6 Core routes

At minimum, the product routing contract supports:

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
/arena/challenges/:challengeId
/arena/catalogue
/arena/catalogue/:challenge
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

Feature-specific child routes are added only when their actual vertical slice requires them.

---

# 3. Visual and interaction requirements

## 3.0 Global UX Remodeling — governing design standard (Rev47)

The owner-approved Global UX Remodeling & Gamification Master Booklet, Rev47 (13 December 2026, especially pp. 2, 5–10, 33, 36 and 141–142), governs visual direction for **every new feature and authorized remodeled surface**. This section supersedes conflicting legacy generic visual defaults in §§3.1–3.3 and historical examples; the latest explicit owner decision takes precedence. Specific approved artwork and protected existing compositions remain exceptions. This is a design requirement, not authorization for new feature scope, wholesale restyling, migration or release.

- **Sporting experience, fewer boxes:** premium portrait-first hierarchy; real identity, photography, crests and meaningful facts lead. Use flat surfaces, compact contextual actions and restrained decoration. Do not default to nested panels, outlined selection boxes, oversized secondary buttons or generic dashboard cards. Selected text/icons use the canonical accent plus a discreet non-color state cue. Primary commitments may use the approved filled action; inputs, warnings, destructive actions and confirmations retain meaningful boundaries. Maintain native semantics, visible focus and non-overlapping actual 48 × 48 CSS px targets even when visible paint is smaller.
- **Typography:** Saira Semi Condensed for sporting titles, names, scores and interactive labels; Source Sans 3 for supporting text. Use canonical typography roles, locally bundled licensed fonts with necessary weights/subsets, suitable fallbacks and verified Arabic glyph coverage. Use Rev47 guidance for new layouts: page titles 26–30px, section/team/player titles 18–22px, interactive labels 15–17px, scores 32–40px, match clocks 20–24px, body 14–16px, metadata 12–13px; adapt to readability and exact approved composition. The shared typography dependency belongs to Global Theme (UX01); do not introduce private product fonts or claim the roles are already implemented. Do not globally alter protected Home or card typography.
- **Discovery and creation:** search first, one filter disclosure where appropriate, results immediately; preserve effective filters, query/cursor semantics and state recovery. Profile once: reuse authorized known facts, disclose optional details progressively, retain required inputs, explicit audience/consent and consequential choices. Show one relevant next action, honest pending/error/empty/success states and confirmed readback; no fake counters, scores, rewards or authority.
- **Forms and anything a person fills in:** when no feature-specific approved design exists, new or remodeled forms follow the actual approved phone-touch-first Play + Create Match baseline (and compatible Drive/Ride mechanics) (`PlayStepFlow`, `PlayChoices`, `PlayWhenField`, `PlayStepper`, `PlaySwitch`, `RideStepFlow`), not the older boxed fields. Reuse their owning shared controls only where compatible with the governing design, and shared location mechanics where applicable; each feature retains its own behavior and data ownership. Offer choices to tap first and ask for typing only where needed, keep the main action in reach at the bottom, retain entered choices when going Back, and add a screen only when it asks something new, never as a trail of "Next" (owner direction, 24 December 2026; Create Match and Drive source references reaffirmed 31 December 2026). When a map or address resolves confirmed city/country/Houma, fill the existing editable fields where applicable without guessing or hardcoding locations; preserve Drive private exact coordinates and only its coarse public area. Reuse canonical theme and map sources, with no legacy form copy or CSS override layer.
- **The whole app moves to this style:** every page, feature and function is to be upgraded to it, page by page, with its behavior unchanged. Protected surfaces and approved artwork below change only when the owner approves that page (owner direction, 24 December 2026).
- **Approved references:** the latest exact owner-approved feature reference and explicit owner exceptions are the **visual and interaction authority** for the entire affected feature: primary and secondary screens, menus/submenus, sheets/dialogs, role-specific states, conditional questions, icons, geometry, wording, assets, entry and Back transitions. Implement the actual composition and flow rather than reinterpret it, substitute a generic layout or copy demo logic. Reuse canonical theme tokens and domain services; visual wrappers must match the reference. When no specific reference exists, the actual Play + Create Match flow ([CreatePlayGame](packages/frontend/src/events/CreatePlayGame.tsx) and [PlayStepFlow](packages/frontend/src/events/PlayStepFlow.tsx)) is the governing phone-first default for new and remodeled screens. Apply the same touch control hierarchy to business-owner, management and detail screens without forcing them into an inappropriate wizard. On approved new Tournament/Matchday layouts only canonical theme colors may adapt. Use the latest approved Profile, Passport, Athlete and Driver Card references in their authorized remodeling scope; preserve Gamer Card visual identity and existing ownership. Historical sketches are not replacement authority. Tournament V5 and subsequent owner decisions govern functional scope, not sample data or historical V3 instructions.
- **Protected surfaces:** preserve Home, gateways, HOOMA NOW, global shell/navigation, approved banners, exact five-item Teams SVG menu (including spacing, selection, routes, hit areas and real Requests count hidden at zero), current Teams search, photographic Team discovery cards, existing sporting Game cards, Coach Control Room, lineup/formation tools, Player Card and their actions. Preserve approved Pitch ticket/reservation artwork and existing Gamer Card identity. Add authorized effective sporting statistics only as subordinate sections below original cards/banners; distinguish unknown from zero and competition from lifetime records. Do not replace protected cards with generic rows. No change to protected composition without specific owner approval.
- **One Global Theme, independent products:** retain existing palettes and paired roles in all six appearances, including System. Light is not a second stylesheet. Reuse canonical presentation primitives with scoped adoption; no blanket CSS override, new theme authority, hidden legacy UI or cross-product loading dependency. All seven interface languages must fit; Arabic content reads RTL without reversing established navigation geometry. Keep device/event time semantics and existing Web/Telegram shared product.
- **Acceptance:** pin the reference, map primary and secondary screens, roles, submenus, sheets/dialogs and entry/Back transitions to owning source before coding; compare each distinct affected screen and transition against the governing reference once, preserve protected surfaces, check relevant portrait widths (320, 360, 375, 390, 393, 412, 430 CSS px), supported appearances, accessible controls, long labels and real actions. Verify route/handler/contract/authorization/persistence/readback as applicable; use targeted checks and normal exact-head CI. Distinguish fixture, local real-app, hosted and physical-device evidence. A successful single journey, build or CI run is not full visual acceptance; disclose any unverified screen. Preserve canonical ownership, security, privacy, media lifecycle and independent loading.

**Banner-first directories (owner direction, 28 December 2026):** Use the shared shell media-first presentation for Home, Play, Watch, HOOMA, Athletes, Teams, Pitch, Places, Requests (including FundMe and Donations), Gear Up and Arena’s existing shared banner frame (including its nested tab routes). The banner follows the account bar without a shell gap when no shell notice intervenes. Preserve standard spacing on ordinary details and forms, special Ride and Passport presentations, safe areas, scroll-hide navigation and the existing banner delivery system.

**Default for new controls without a specific approved design:** use the actual Play + Create Match phone-first presentation and compatible shared `hooma-touch-field` and `hooma-touch-action` styles. With a specific approved reference, use shared controls only if they match it; otherwise implement the owning presentation against canonical global tokens and accessible semantics. Keep labels, native controls and meaningful field boundaries. Use a text action for secondary choices, accent and a non-color cue for selection, and the shared primary treatment for the main commitment. Use the metallic outline only where the reference approves it. Do not copy the legacy `hooma-field` and generic outlined-button styles into new controls. Verify each distinct affected screen beside the approved counterpart and exercise its original actions and entry/return. Existing protected surfaces keep their appearance until a scoped redesign is approved.

Existing legacy defaults in the following sections describe the retained foundation and protected artwork where applicable; they must not be used to impose old boxed styling on new or remodeled surfaces contrary to §3.0. Progressively replace obsolete presentation within each authorized owning slice, not through a global restyling sweep.

## 3.1 Brand language — retained identity, subject to §3.0

HOOMA uses a classy vintage-football identity:

- almost-black/deep-black primary backgrounds;
- warm cream typography;
- muted aged-gold borders/separators;
- lime-green accents for action/status emphasis;
- strong white football iconography;
- real football, venue, supporter and player photography where appropriate;
- subtle paper/print/heritage texture;
- restrained glow/distress treatment;
- modern mobile usability despite the vintage styling.

The product must not drift into a generic SaaS/dashboard aesthetic.

## 3.2 Mobile first

Web and Telegram must work cleanly on phone-sized layouts first.

Requirements include:

- no overlapping text;
- no unintentionally clipped panels/dialogs;
- no accidental horizontal scrolling;
- safe-area support;
- keyboard-safe forms;
- usable touch targets;
- readable type scales;
- responsive images/media;
- loading, empty, error, disabled, pending and success states for interactive flows.

## 3.3 Shared visual semantics and assets

The existing Global Theme palette roles remain canonical. New or remodeled surfaces follow §3.0 for composition, typography and controls; consume shared tokens rather than invent page-local systems. The values below describe the retained palette and legacy presentation baselines, not mandatory new layout geometry:

- background `#050605`, normal surface `#0b0c0a`, raised surface `#0e0f0d`;
- structural outline `rgba(190, 180, 145, 0.22)`;
- primary readable text uses the approved near-white role `#F5F4EF` / `#F7F7F7`; descriptive/body text uses `#F7F7F7`; metadata `#B8B5AD`; placeholder `#858780`; ordinary UI icons use Brilliant Silver `#A9B0B4` unless explicitly assigned another product/semantic color;
- interactive accent `#AEF02F` by default; System (black) uses the Graphite mint accent `#65CBA5`;
- semantic state colors remain shared: positive/active green, people identity blue, warning orange, destructive/error red, and restrained gold for brand/title emphasis rather than status;
- legacy mobile typography and geometry use 24px page titles, 20px section titles, 17px card titles, 16px body text, 14px metadata, 12px eyebrows, 18px card radius and 14px control radius. Retain these only where compatible with the approved surface; new/remodeled typography follows §3.0. Actual touch targets remain at least 48 × 48 CSS px;
- pages may scroll vertically and repeatable rails may scroll horizontally; meaningful copy, controls, and cards must not be shrunk merely to fit one viewport.

The shared appearance selector exposes System (HOOMA's black default, independent of the device),
white Light, EVOLVE Green, Pillars Dark, Carbon Dark and Graphite. Graphite uses a charcoal
canvas and layered grey surfaces, neutral text, and muted semantic accents. The standalone Pitch Black / Gold
selection is retired; a saved legacy dark choice falls back to System. Palettes supply color roles,
not different layouts, content or application behavior. Legacy shared actions use transparent interiors and thin outlines. This is not the default for new or remodeled surfaces: apply §3.0 compact text/icon actions, selected accent plus a non-color cue, and approved primary commitments. Preserve visible keyboard focus and meaningful semantic danger treatment. Disabled actions use a readable
muted label and raised neutral fill rather than reducing the entire control's opacity. Shared
actions preserve native button/link behavior, and existing grouped Teams and Play navigation
remains intentionally distinct. Retained legacy search and form controls use the page canvas with paired text, hint and border
roles. Rev47 fields instead use the shared surface treatment, with paired semantic ink, hint, outline and focus roles. A compound search field paints its canvas on the
wrapper so its input and icon share one visible field. Use flat surfaces and keep the existing
48px phone target. The Teams discovery search panel
keeps its original layout and uses a football-green surface in dark appearances and a raised
neutral in Light. Its fields use the page canvas, not the panel color. Preserve existing approved Teams navigation and Play navigation until an authorized owning redesign; do not copy legacy grouped rectangular or pill styling into new controls by default. EVOLVE Green uses white labels
on green-tinted active controls, with green reserved for their accent and selected state.
All six modes must use the same component styles for ordinary controls and surfaces. Palettes
supply paired background, label, outline and focus roles; changing the palette must not change
only half of a control’s color pair. Light is a palette, not a second component stylesheet. Keep
deliberate artwork treatments with their owners and independent of the active theme.
On Light surfaces use dark readable labels, semantic icon colors, and a clearly visible gray
outline; pale foreground colors do not mark hover, selection, or event days. Ride banner actions
share the same outline treatment, while retaining their layout and approved icon artwork. The
Athletes calendar marks event days with a readable count and distinguishes today and selection
without relying on color alone.

Approved brand/home artwork is source-controlled product material. Reuse the exact approved asset or a faithful delivery derivative; do not replace it with guessed artwork. Runtime asset paths and current UI source are authoritative for what is actually shipped, while product acceptance rules belong in this file.

Pitch discovery uses the approved cream/gold football ticket: a bold serif dynamic venue name,
compact location and accurate ownership indicator, separate dark-green field-derived rate and
outlined BOOK PITCH affordance, Address/Houma/Contact columns, complete vertical Pitch artwork,
and a rounded gold-framed canonical Place photograph. The upper ticket and lower photo card
share equal widths and equal heights, growing together to fit the ticket content. The supplied HOOMA Play More logo belongs
only in the small central ticket/photo divider. Long names, multilingual addresses and contact
values wrap rather than being clipped; all facts, prices, verification and images remain dynamic.
This artwork treatment is independent of the selected application palette and preserves the
existing ticket navigation and booking behavior.

The customer day schedule opens on a single-line **AVAILABLE | RESERVED | UNAVAILABLE** tab row below the
selected date and shows one category at a time, resetting to AVAILABLE on any date or field change.
AVAILABLE lists only bookable slots; RESERVED lists occupied slots; UNAVAILABLE lists the remaining
non-bookable slots (past, closed, blocked, unavailable). The public projection exposes no
paid/unpaid or customer detail, so no finer split is shown. A compact empty state names the empty
category; slots keep chronological order.

Available customer reservation slots use the approved dark-green football-turf card with diagonal
mowing stripes, subtle upper-right pitch markings, a thin lime outline and white sporting text.
The first row pairs the actual time range with availability; the second pairs the actual hourly
rate with the bold slot total. The full-width lime **SCORE UR SPOT →** action (a button, not a link) occupies the third row
below both information rows, with a 48px minimum touch target and approximately 25–28% of the
normal card height. Its action uses bold white poster-style lettering, the slot total uses larger
crisp-white type, and Available uses bold mint lettering with a subtle ten-percent lime tint.
Text and controls remain native frontend elements; one local decorative
turf asset supplies only the background. Existing availability states, pricing and booking links
retain their owning behavior.

**Reservation card (single flow).** SCORE UR SPOT opens a bottom-sheet card on the same Pitch page that carries the whole reservation step: the server-confirmed price, the payment arrangement (Cash or Payment by phone) and the final Reserve action. The same card serves the venue calendar and the availability search, through one shared reservation flow with no second booking path. Choose another time (or Escape / the close control) closes the card on the same field and date without reserving. Choosing Payment by phone shows a **Call now** `tel:` action using the venue's registered phone. The card never states a reservation as paid or confirmed beyond the server result. A successful reservation opens the existing reservation page (`/pitch/bookings/:id`), which, for that visit only, shows a "‹ Pitch" back link to `/pitch` and a "SPOT Secured" banner that reflects the actual server payment status (unpaid until the venue owner confirms receipt; free reservations are confirmed). A guest who signs in mid-flow returns to the same field and date; the one-time idempotency key, price-change confirmation and sold-out handling are unchanged. The Telegram BackButton uses the same shared navigation: an open card registers as a dismissible layer in the shared frontend, so Back closes the card first and only navigates when nothing is open.

Customer and owner monthly Pitch calendars use the approved rounded month frame, compact
previous/month/next/Today navigation, outlined date cells and an adjacent selected-day panel.
Customer selection uses the positive palette role; owner selection uses the information role
with a clear outline. Owner month summary cards show totals of the existing server-provided
available, reserved, blocked and completed **slots**, never invented day counts or planning data.
Existing paid/unpaid/free status distinctions remain available through the legend and accessible
day labels. The owner retains the actual phone-reservation/block action and empty-schedule
message; the illustrative Add plan/Manage date actions do not create another calendar mechanism.
Dates, venue timezones, loading, availability, field selection, mutations and booking links retain
their existing authority and behavior. The approved ticket and reservation-slot artwork is preserved.

## 3.4 Telegram experience

Even though Web and Telegram currently share the HOOMA frontend tree, Telegram must still behave as a genuine Mini App where relevant:

- validated initData;
- `Telegram.WebApp.ready()` lifecycle;
- viewport/expand behavior;
- safe-area handling;
- BackButton integration;
- Telegram theme awareness where useful;
- haptics where appropriate;
- MainButton only when it improves the flow;
- Telegram-aware navigation without browser-history hacks.

---

# 4. Authentication and identity

## 4.1 Canonical User

There is one canonical `User` domain identity.

Authentication identities attach to that User; they do not replace it.

## 4.2 Web registration

Classic Web registration supports:

Required:

- login username;
- password;
- display username.

Optional/progressive presentation data may include:

- email;
- display name;
- photo;
- one profile avatar may be an existing external photo URL or a managed JPEG, PNG, or WebP upload (maximum 5 MiB). Managed uploads are optimized to one WebP master. Replacing or removing an uploaded avatar retires the previous object through the existing Outbox and Worker path;
- bio;
- location/Houma;
- favorite club;
- approved identity/presentation choices.

Login username and public/display username are conceptually distinct.

## 4.3 Password security

Passwords use **Argon2id**.

Requirements:

- appropriately tuned parameters;
- library-generated unique salts;
- no plaintext password logging;
- no reversible password storage;
- rate limiting/lockout/abuse controls on login attempts.

## 4.4 Web sessions

Web sessions use opaque random tokens.

Only token hashes persist in PostgreSQL.

Production cookies are:

- HttpOnly;
- Secure;
- configured with an appropriate SameSite policy for the actual deployment topology;
- explicitly expiring;
- revocable.

Logout revokes the session server-side. Browser state-changing requests require origin/CSRF protections.

`WebSession.lastSeenAt` is the canonical source for web-session activity, not a generic real-time presence signal. Identity updates it only at authenticated WebSession resolution and throttles the write to at most once per 60 seconds per session. Activity readers consider only unrevoked, unexpired WebSessions and may return the most recent active-session timestamp for a User or `null` when no active WebSession exists. Telegram authentication, Redis, and product-domain tables must not be used as fallback activity sources.

## 4.5 Telegram authentication

Telegram authentication must:

1. receive Mini App initData;
2. validate it cryptographically server-side;
3. reject explicitly invalid initData;
4. resolve/create `TelegramIdentity`;
5. resolve to the canonical User;
6. never trust Telegram profile fields without validated initData.

Telegram bot identity/configuration must stay in environment variables so the bot can be replaced without source-code rewrites.

## 4.6 Identity conflict

If valid Web and Telegram credentials in one request resolve to different Users:

```text
AUTH_CONFLICT
```

must be returned.

The system must never silently choose one identity.

## 4.7 No heuristic account merge

Never auto-merge accounts using name, username, email similarity, photo, Telegram handle, location, favorite club or other presentation data.

Future account linking requires an explicit authenticated workflow.

## 4.8 Web password recovery

Web password recovery is Identity-owned. A Web account may recover its password through a Telegram identity only when the existing `WebCredential` and `TelegramIdentity` already resolve to the same canonical `User`.

The public recovery-request endpoint must not disclose whether a login username exists or whether that account has a usable recovery channel. For Telegram-backed recovery, the request creates a short-lived HOOMA notification for the same canonical User. Opening that notification inside the authenticated Telegram Mini App generates a cryptographically random single-use code; only a password-strength hash of that code is persisted. Public requests are rate-limited and failed confirmation attempts are bounded.

A successful recovery replaces the Web password with a new Argon2id hash, clears failed-login lock state, revokes existing Web sessions, and consumes outstanding recovery challenges for that User.

A stored but unverified email is not password-recovery authority. Email recovery requires an explicit verified-email capability and must not be enabled merely because `WebCredential.email` is present.

---

# 5. Public/member/Admin API boundary

Privacy-safe public reads:

```text
/api/public/v1/*
```

Authenticated member/private actions:

```text
/api/v1/*
```

Global Platform Admin actions:

```text
/api/v1/admin/*
```

Every protected action must be authorized server-side. Hiding a button is never authorization.

Tests should prove forbidden callers are denied even if they manually call the API.

---

# 6. Profile requirements

Profile is the user's identity and responsibility hub. My Profile includes **Your next move**, a private section for Player Card, Athlete Passport, Arena Gladiator, Driver and Referee. Each option explains the feature, reads its saved setup status from the owning feature and opens its existing setup or management flow. The football Player Card and the multisport Athlete Passport can coexist on one account.

## 6.1 Presentation

Profile supports the canonical presentation data actually owned by Identity, including as applicable:

- photo;
- display name;
- display username;
- bio;
- approved location/Houma presentation.

Future product-specific presentation such as favorite club or ULTRAS identity may appear when those owning domains are implemented, but must not be prematurely persisted inside an unrelated profile table.

## 6.2 Responsibilities and memberships

Profile projects real canonical relationships, such as:

- My HOOMAs and Community role;
- My Teams and Team role/responsibility;
- future ULTRAS memberships/role when ULTRAS exists;
- future owned/managed Places when Places ownership exists;
- Platform Control Room entry only for an actual Platform Admin or an App Manager with at least one server-recognized delegated platform capability.

Clicking a listed entity opens the real entity page. Management entry points appear only when the user has the required server-recognized authority.

Home country and city are a private, optional pair on the member profile. Web registration and first Telegram activation can save the pair, and Edit Profile can change or clear it. Other profile writes preserve it when omitted. Web signup can continue into the existing authenticated Telegram linking flow in Settings, with an option to continue without linking.

## 6.3 Edit profile

The account menu and owner page use the label My Profile. The ordinary public page uses Profile. `/profile` shows the profile to its owner and `/profile/:username` shows it to everyone else; a person's own public address opens their own page. It links to the Player Card, Driver Card, Referee Center and, as "Athlete Passport", to the owner's Athlete Passport. Edit Profile and every other owner control appear only to the owner, and a visitor sees only cards that open for them. A driver who shows their Driver Card has the whole card on the page, and a visitor finds `Plan a Trip With Me` under it; members without a shown card have nothing in that place. Cancel discards unsaved edits. A successfully uploaded profile photo is already committed and remains visible after Cancel.

Public Profile shows active memberships only for Teams visible under the Teams public read rules. Team membership labels do not imply recruitment status. The private Profile keeps its existing memberships and responsibilities.

Profile editing updates the canonical Identity/UserPresentation source rather than duplicating page-local state.

---

# 7. HOOMA Communities

HOOMA is the neighborhood/local-community domain represented in permanent navigation.

## 7.1 Public experience

Privacy-safe public behavior includes:

- discovery;
- community detail;
- community logo;
- banner;
- name/description;
- city/Houma/local-area presentation;
- appropriate member/team counts;
- visible Join action at the protected-action boundary.

## 7.2 Membership lifecycle

Community roles:

```text
FOUNDER | COACH | MEMBER
```

Rules:

- no scoped role named Admin;
- authenticated outsider may Join and becomes MEMBER;
- a previous member may rejoin using the canonical membership identity;
- Member/Coach may Leave according to policy;
- Founder cannot silently abandon the Community through the ordinary Leave action;
- Founder may promote an existing active MEMBER to COACH;
- Founder may demote COACH to MEMBER;
- Founder may remove eligible members/coaches according to policy;
- Coach may manage ordinary members only within explicitly granted Community authority;
- Coach may not remove Founder or another Coach unless a newer explicit policy changes that rule;
- private member directory/content is not public discovery data.

## 7.3 Community HQ

Members receive a private Community HQ containing member-only modules as they are implemented.

Current Community identity should support logo/banner presentation. Managed uploads may later replace direct URL-based early-phase media without changing Community identity semantics.

## 7.4 Private HOOMA Whistle Board

Current authorized Community members can access the private HOOMA Whistle Board through the single shared Whistle engine.

Random public visitors and non-members cannot list, send or read Community Whistles.

---

# 8. Teams

Teams preserve a deep football-management experience while keeping Team identity separate from Community identity.

## 8.1 Public Team experience

Public users may access privacy-safe:

- Team discovery;
- Team profile;
- crest/photo;
- location;
- permitted roster presentation;
- public games/challenges where appropriate.

Public browsing does not require a HOOMA account.

## 8.2 TeamPlayer identity

A `TeamPlayer` is roster membership for an **existing canonical HOOMA User**.

Requirements:

- `userId` is required for TeamPlayer;
- no placeholder/offline TeamPlayer identity is created for a person without a HOOMA account;
- authentication/account creation happens before a protected join/membership action creates TeamPlayer;
- Team-specific roster data belongs on TeamPlayer;
- display name, username, photo, bio and other canonical presentation remain owned by User/UserPresentation and must not be duplicated into TeamPlayer;
- the same User must not be duplicated within the same Team roster;
- roster history uses the canonical join/leave lifecycle defined by the current model.

A Team may exist with zero players.

## 8.3 Team responsibilities

Canonical direct management responsibilities:

```text
COACH | ASSISTANT
```

Player participation is represented through TeamPlayer membership rather than turning `PLAYER` into a broad management role.

Coach has ultimate Team management authority within the Team domain.

## 8.4 Coach Control Room

Coach must be able to perform the real authorized Team-management lifecycle, including as applicable:

- edit Team details;
- manage crest/media;
- preserve existing HTTP(S) crest/banner URL support while also allowing direct JPEG, PNG, or WebP uploads;
- manage roster membership;
- open player profiles;
- appoint/revoke Assistant;
- grant/revoke Assistant capabilities;
- manage lineups;
- create challenges;
- respond to/cancel challenges according to lifecycle;
- manage Team events/games.

The management surface is **Coach Control Room**, never Admin Dashboard.

The Coach Control Room opens with a phone-first Team header: the Team's own banner (or the shared stadium artwork when the Team has none) under a dark scrim, the crest, name, city and Houma, the Managed Team switcher and a link to the public Team profile, as 48px controls. Banner media stays Team-controlled; global page banners apply to main app pages only.

Team creation never loses a created Team: if a badge or banner upload fails after the Team is created, the Team is kept, its fields lock, and the form offers to retry only the remaining uploads (or continue without an image); it never creates a second Team, and concurrent submissions are ignored.
Team management pages (settings, lineup, Coach Control Room) read the Team through the authenticated management read (`GET /api/v1/teams/:teamId/control`), authorized server-side for the Team's direct responsibility holders, Community Founder/Coach and Platform Admin. It does not use the public Team read, so a Team in a private Community stays manageable while remaining outside public discovery. A failed current-lineup read blocks the lineup board with a retry instead of offering an empty, writable board. A Team's badge and banner for its members (active players, managers and Platform Admin) are delivered through the authenticated `GET /api/v1/teams/:teamId/identity/:slot/content` (same authorization as the management read, same canonical Global Media object); the public image route keeps hiding private-Community Teams. Member reads (`mine`, `managed`, `control`) return that authenticated image path, while public reads keep the public path, so each image is requested once.

## 8.5 Assistant capabilities

Assistant authority is explicit and granular.

Canonical capability set:

```text
EDIT_TEAM
MANAGE_ROSTER
MANAGE_LINEUP
CREATE_CHALLENGE
RESPOND_TO_CHALLENGE
MANAGE_TEAM_EVENTS
```

Possessing `ASSISTANT` alone must not grant every Coach action.

## 8.6 Team lineups

Teams support:

- lineup creation;
- lineup slots;
- TeamPlayer assignment;
- formations/match formats including smaller-sided football;
- normalized pitch positioning where represented;
- server-side authority;
- public/published vs private/draft distinction where applicable.

## 8.7 Team challenges and games

Current foundation requirements include:

- challenge another Team;
- never challenge the same Team as itself;
- incoming/outgoing challenge state;
- detail;
- accept;
- decline;
- cancel under correct conditions;
- concurrency-safe lifecycle;
- accepted challenge produces/associates one canonical TeamGame;
- leader coordination appears only under its accepted-match authorization rules; each message is sent as the Team the author speaks for (stored `senderTeamId`, challenger side first when the author manages both) and shows that Team's name as the sender, with the author kept for audit;
- public Game data never leaks private leader conversation.
- an accepted challenge's saved match opens from Teams Games and from Coach Control `Open` (`/teams/games/:gameId`, `/teams/challenges/:challengeId` resolving to it) for either authorized coaching side; opening or reloading only reads the existing TeamGame, shows both Teams, scheduling (TBA when unscheduled), venue and status, and shows leader coordination only to staff authorized for it. Match-specific lineups and unpublished opponent lineups are not part of this surface.
- Game-side tactics: accepting a Challenge creates the TeamGame with `kind=CHALLENGE`, the Challenge `format`, and a squad plus published formation for each side snapshotted from that Team's published lineup for the format (a player on both lineups stays on the home side and the away formation then needs its coach to complete it). Each side's formation, starters and ordered bench are edited only by a manager with `MANAGE_LINEUP` for that Team through `PUT /api/v1/teams/games/:gameId/sides/:side/formation`; members and managers of either Team read both sides, including drafts, through `GET /api/v1/teams/games/:gameId/tactics`, and the opponent side is read-only. Game edits never change the Team-wide lineup; published versions stay as history.
- Match check-in: a participant in the game's current squad checks in through `POST /api/v1/teams/games/:gameId/check-in` (optional latitude/longitude) from 60 minutes before a confirmed kickoff until the game ends (kickoff when no end is set). It is idempotent, one record per game and User, and rejected for non-squad Users and for unconfirmed, completed or cancelled games. Members of either Team read attendance through `GET /api/v1/teams/games/:gameId/check-ins`. The timing is the shared matchday source in `@hooma/domain/matchday`, also used by Play Events.
- Squad management: a manager with `MANAGE_LINEUP` for a side adds an active Team player (`POST /api/v1/teams/games/:gameId/sides/:side/participants`) or removes one (`DELETE .../participants/:userId`) while the game is open. A removed player is restored if re-added; a starter of the current formation must be replaced in the formation before removal, and removal clears the player's bench place.
- Team discipline: only the direct Team Coach issues a Yellow Card (`POST /api/v1/teams/:teamId/players/:userId/yellow-cards`) to an active Team player. Two Yellow Cards within the same Team automatically produce a Red Card, which suspends the player from that Team's Team Room for three days. Thresholds and duration are the canonical Teams policy (`team-discipline-policy.ts`). A Red Card never restricts squad selection, match participation, check-in or any other HOOMA domain, and Team cards are independent of Identity moderation and Pitch warnings. Cards are permanent history; the Coach corrects one by voiding it (`POST /api/v1/teams/:teamId/discipline/:cardId/void`), and voiding a Red lifts its suspension, and voiding a Yellow Card that produced a Red voids that Red in the same step (the other Yellow stays on the ledger as consumed). The Coach reads the Team ledger and a player reads only their own cards (`GET /api/v1/teams/:teamId/discipline`). Issuance and automatic Red creation are atomic per player. `TeamDisciplineService.requireTeamRoomAccess` is the enforcement port for the Team Room, the permanent Team conversation on the global Whistle `TEAM` context (`/api/v1/whistles/contexts/TEAM/:teamId`, shown on the Team page). Global Whistle reaches it through a narrow Teams-provided authorizer: anyone who can view the Team (active players, managers, Platform Admin) reads and posts with the personal Whistle rules (33 graphemes, 11 a day, next-midnight expiry); everyone else gets not-found, and a player with an active Red gets `TEAM_ROOM_SUSPENDED` (403) for read and post until the suspension ends or the Red is voided. The suspension affects only this room. No expiry or reset rule exists beyond the suspension ending.
- Player Card scoring includes all unvoided coach-issued yellows and reds, including historical cards. Public profiles expose aggregate card counts and the calculated score, not the Teams ledger, issuer or reasons. A valid automatic red and its two linked yellows contribute one yellow and one dismissal to scoring, while official card counters show the actual valid cards. Voiding a card updates the next authorized read without rewriting history.
- Game scheduling: either Team's manager with `MANAGE_TEAM_EVENTS` proposes a kickoff, end and venue for a game (`POST /api/v1/teams/games/:gameId/schedule-proposals`); only one proposal is open per game and a newer one supersedes it. The other Team's manager accepts or declines, and the proposing Team withdraws (`.../:proposalId/accept|decline|withdraw`). Accepting writes the kickoff, end and venue onto the game and confirms it, which is what opens check-in on the shared matchday timing. A proposal must end after it starts and kick off in the future; accepting a stale proposal is refused. Accept and propose are serialised per game.
- Match screen: the one shared Team game page carries the matchday sections phone-first in a single column with existing 44px visible controls (new/remodeled controls require actual 48 × 48 CSS px targets under §3.0): squad add/remove on the managed side, check-in with the attendance count (squad participants, guests included, may read attendance), the schedule proposal answer/withdraw flow, and for the Coach a Team cards panel (issue Yellow, ledger, void) in the Coach control room. The server decides every capability; the UI only reflects it.
- Game lifecycle: the Coach of either Team cancels a game (`POST /api/v1/teams/games/:gameId/cancel`) only before kickoff (or while it has no kickoff); a started, completed or cancelled game cannot be cancelled. Cancelling closes the game's pending schedule proposal and pending guest invitations in the same step. A confirmed game completes automatically, by the Worker, once its canonical matchday window has closed (`matchdayChatWindow`: six hours after the agreed end, or after kickoff when no end was agreed); no separate duration is calculated. Match Whistle access follows this lifecycle when it is added.
- Team games list: everyone who can view a Team (active players, managers, Platform Admin) sees that Team's games, challenge and internal alike (`GET /api/v1/teams/:teamId/games`), as match summaries only (sides, format, status, time, venue), unscheduled games first and then latest kickoff first. Lineups, squads, attendance, discipline and the match conversation keep their own authorization; anyone else gets not-found. Owner decision INTERNAL-VIS-0: an internal game is visible exactly like a challenge game.
- Guest invitations: a lineup manager invites a HOOMA User to one side of a game by username (managers only; not on a completed or cancelled game; not while the User is already in either squad). The invitee sees pending match invitations in the Play "Waiting on you" section and accepts (joining that side's squad as a one-match guest, restored if previously removed) or declines; the manager can cancel a pending invitation. Re-inviting after a decline or cancel re-opens the same invitation. A notification for the invitation waits on the Global Notifications contract; discovery today is the invitee's Play section.
- Match Whistle: each TeamGame has a Teams-owned temporary conversation (`GET /api/v1/teams/games/:gameId/match-whistle`, `POST .../match-whistle/messages`, 1-1,200 graphemes counted by Global Whistle). It is authorised per match: squad members (accepted guests included) and the managers of either side read and post; everyone else, public users included, gets not-found. It opens six hours before the scheduled kickoff and closes six hours after the end (kickoff when no end), using the shared matchday timing; Teams applies the live window and game status on every request, so cancelling the game revokes access immediately. Global Whistle stores bodies only in Redis, expires each body at the match closing time recorded at send, and keeps only `WhistleMetadata` in PostgreSQL. When an accepted schedule moves the close later, Teams reads the committed closing time under a shared game lock and Global Whistle extends only still-live messages (never restoring expired ones; a cancelled game is never extended). The conversation is read newest-page-first (100 per page) with the canonical Whistle cursor (`?cursor=`/`nextCursor`) so older history is reachable through "Load older", and a refresh merges without dropping loaded history. Match messages do not consume the personal Whistle quota but share the account-wide `whistle-write` burst limiter. Shortening retention after an earlier reschedule and deleting bodies after cancellation are pending product decisions; access already follows the live schedule. The match conversation is independent of Team Room suspension (a Team Red does not block it), leader-only Challenge coordination and Play Event chat.
- Check-in reminder: when a confirmed Team game is within the one-hour check-in window the Worker queues one `TEAM_GAME_CHECK_IN_OPEN` notice (Global Notifications inbox view 7, destination the match page) for each active squad member, guests included, who has not checked in. The Outbox event id is derived from game, player and kickoff, so reruns do not duplicate it and a rescheduled game is reminded again; delivery re-checks that the game is still confirmed and inside the window, the player is still in the squad and has not checked in. Managers outside the squad are not reminded.
- Team game notices (inbox view 6, Teams-owned triggers through the Outbox, delivered by the Worker): a guest invitation reaches the invitee; a schedule proposal reaches the other Team's Coach and assistants granted `MANAGE_TEAM_EVENTS` (never the proposer); a Coach's cancellation reaches the game's squad and both Coaches, except the actor. Delivery re-checks that the invitation or proposal is still pending (or the game still cancelled), so a stale notice is not shown. Check-in-open reminders are a separate system notice.
- Team outcome and roster notices (inbox view 10, same Outbox/Worker path, essential, one person or one audience each): an accepted schedule proposal (confirmed reschedule) reaches both Teams' event managers and everyone in either squad except the responder; a declined one reaches the proposing Team's managers; withdrawal is silent. Squad selection and removal on a confirmed game reach only the affected player. Adding a player to the roster, making someone an Assistant and ending an Assistant role reach only that person, and only when the change actually happened (a repeated add or revoke is silent). Delivery re-checks that the state still holds. Team entry is by manager add, spot offer (a Team offers a spot to a Play player) or join request: anyone who can see an ACTIVE Team may request to join (one request per Team and player, re-sent after a decision, cancellable); the Team's roster managers (`MANAGE_ROSTER`) accept or decline; accepting makes the player active in the same transaction. A pending Team offer to the same player must be answered instead of requested; members and archived Teams take no requests. Request notices (inbox view 11): managers hear of a pending request; the requester hears the accept or decline; delivery re-checks the request state. Discipline and lineup notices (inbox view 12, same Outbox/Worker path, essential): a Yellow Card, a Red Card (including the automatic one) and a voided card (including a Red lifted by voiding its consumed Yellow) reach only the carded player and never carry the reason; a published lineup tells only players newly named a starter (drafts and unchanged starters are silent). Delivery re-checks the exact card (a Yellow stays a historical fact; a Red is announced only while it still stands; a void notice needs that card voided) or that the player is still a starter of the current published lineup in a confirmed game.
- Challenge readiness: a Team is match-ready for a format when it has at least five active players and its latest published active lineup for exactly that format fills every starter slot with distinct, currently active players of that Team (guests never count). Both Teams must be ready to create a Challenge and are re-checked in the same transaction as acceptance; if either is no longer ready the Challenge stays pending and no TeamGame is created. Discovery is never filtered by readiness. The composer offers all 5v5–11v11 formats and shows the creator's own readiness reasons but only a ready/not-ready flag for the opponent. A kickoff alone is a valid schedule; an end time requires a kickoff.

### Tracked officiating for two-Team Challenges

- One coach from each side opts in and agrees on the eligible referee and an independent reviewer. The referee accepts the appointment. A refusal or pre-kickoff withdrawal releases the opt-in. Internal games keep their existing flow.
- Team Game lineup confirmations are advisory. Rules, the actual toss and kit colours are optional: an unset item is saved as unset and shown as not set, and never blocks Save or Kick off. The accepted referee can kick off an eligible Team Game or Tournament match before or after its scheduled time without waiting for team sheets, a second coach approval or a saved toss. Keep the scheduled slot unchanged. At kickoff, lock eligible sheets that exist; a side without a sheet can record team-level events, not named attribution or substitutions. Later roster changes do not change officiated attribution.
- When Kick off is unavailable, the preparation panel names the first missing item (match context not ready, entries missing, starting players missing for a private fixture, or tournament Kick off not enabled). An active, appointed Play referee can kick off without named starters on either side. The panel follows the server's availability decision.
- In a live Play Referee Board, a side with an empty frozen sheet can record fouls and cards at team level without a player. A populated side requires an eligible player from its own frozen sheet for those events.
- A tracked Play game opens review at either final whistle. The active referee can seal the report, or the Worker seals it when review expires and recording is resolved. A draw needs no shootout. Sealing confirms the result and completes the Event together. The Event management read exposes the finalized score to authorized managers. Organizer completion and cancellation cannot bypass the Board after kickoff.
- The appointed referee's final whistle stops the clock and displays the recorded score as provisional. A two-hour review allows the assigned referee to correct recorded goal attribution with an append-only event. Ordinary play commands are closed.
- At 180 minutes from kickoff, excluding emergency pause, the Worker gives the automatic final whistle. A continuous emergency pause has its own 180-minute limit. Stoppage measurement runs alongside the match clock.
- The automatic 180-minute final whistle is terminal for live play. `START_EXTRA_TIME` is refused after that whistle; authorized post-match competition resolution may still proceed without reopening the clock. Expiration of a configured extra-time interval never starts play. The assigned referee must explicitly restart the next extra-time period after the interval expires.
- A tied knockout whistle starts a persisted 15-minute decision deadline; no two-hour review or bracket advancement begins while it is unresolved. If no continuation or penalty result is recorded by the deadline, Officiating compares current-match goals, red cards, yellow cards and fouls in order, then records a secure one-time coin toss if all are equal. The evidence, winner side and explicit advancement method stay on the official report. The recorded score is unchanged. The assigned referee may seal the report, or the Worker seals it after review; the match owner's canonical result writer records the same score and advancement method, and advances the bracket only at sealing. League draws remain draws. The competition's manual score entry remains protected.
- Referee actions are sent live to the Board whenever the device is online. When the connection is gone, each action is saved on the device in order and sent to the same live endpoint when the connection returns. Nothing needs to be prepared or recorded first, and Kick off is never held back by saved actions. Official report submission and sealing stay online-only and wait until saved actions are sent. The server keeps its own sporting and audit records; this device queue adds no evidence chain, closure or override step.
- During a penalty shootout, each newly accepted real action updates the inactivity clock. After 30 minutes without a recorded action, an incomplete shootout with positively closed device evidence is marked interrupted for organizer resolution, preserving the genuine score and partial kick history. Unresolved device evidence remains provisional. Silence, timeout and interruption never create a kick, score or winner.
- Either side's coach or the appointed referee can request abandonment during a started match before the final whistle. The designated reviewer may close it with a reason before review or official finalization. An abandoned match preserves its Board history and awards no score, winner or statistics.

---

# 9. Events and Play

Play opens on Games and offers four tabs in this order: Games, Players, Referees and Mine. Players shows player listings. Referees opens the existing opt-in directory. The separate + Referee action opens Referee Center for the signed-in account and retains its activation flow.

Play offers two compact actions below its banner. Create match opens the existing match composer. Referee enables only the caller's existing Referee identity and opens the Desk after server readback. Guests can sign in and resume the action they chose on Play. Directory visibility remains an explicit choice. The Play date strip shows numeric badges for positive confirmed counts of upcoming games that match the active filters.

Play is HOOMA's football-activity, discovery and participation product. Scheduled games remain canonical Events; player-looking posts and recruitment discovery are separate Play concepts and must not be forced into Event records.

Core Play/Event requirements include:

- public Watch discovery/detail;
- Play Open Matches discovery and match detail, for account holders and signed-out visitors alike;
- on the Play Games list, for both: a seven-day strip, size and HOOMA filters and a Show full switch; each card shows the day and time large and an "Organised by" photo, never a written name, that opens the organiser's Player card; the going count sits on the card with a bar filled from the real count and capacity (no bar without a capacity). The Play section tabs are plain labels with the chosen word underlined, with no surrounding bar (owner decisions, 28 December 2026);
- event creation;
- date/time/timezone;
- location/venue information;
- capacity;
- RSVP;
- waitlist when configured/capacity is reached;
- concurrency-safe capacity decisions;
- organizer authority;
- formation builder;
- check-in;
- completion/cancellation lifecycle;
- eventual Replay integration when Replay is implemented.

Play creation: the venue step shows the map and one Address field, with the HOOMA Pitch dropdown beside it. A fresh match has no Community by default; its signed-in creator remains its organizer, and selecting a Community still requires Founder or Coach authority. Reservation ownership, fixed venue and kickoff, and one game per reservation remain unchanged. Date and kickoff are required, end time and title are optional, and a blank title uses the chosen football format. Pitch surface is independent of the match format and RSVP capacity. Country follows the selected Pitch or an explicit country at the end of a manual address. The form does not ask for a separate country or infer it from the device or a geocoder. For a location that is not a registered Pitch, the organizer can search for an address or tap a point, on create and on edit, for public and private games. The map search runs while typing (owner decision, 23 Dec 2026): after a 1-second pause, from 3 characters, with server pacing of provider requests; the Search button and Enter still work. The single Address field does everything: typing searches, and a chosen result, a map tap or current location applies at once with no description or confirm step. A tap or current location looks up the address (restrictions removed by the owner, 23 Dec 2026); if none is found the pin stays and the organizer types the address. Editing an existing address clears the pin. Anyone who may open the match sees its map and pin; calculating a driving route needs an account; Play Again restores it. An unrecognized country does not prevent publishing. A match may record an informational free or paid pitch contribution (an optional amount per player); this does not enable paid RSVP or payment collection. Authorized Play match detail shows the creator's current portrait and username. The handle opens the existing User Card, and Whistle opens the same Card’s direct conversation for the signed-in viewer when it is not their own Card. Both surfaces use the Event-owned organizer count: only public Play matches whose scheduled start has passed and that are still published or completed, never private, cancelled, or upcoming matches. It does not certify completion. The public share and open-match list do not gain creator identity from this read. Every map picker opens on the device's location when permission allows (it moves the view only and sets no pin). Create Match is phone-first: the map is open on arrival, the location name is optional, a pin alone is a complete location, and every existing choice is kept in a guided flow of five screens (where; when; format, surface, level and players; who can join, community, title and description; match frequency, referee and pitch cost). No option is hidden behind a disclosure, and choices are tap tiles. The flow is a full-height shell with a pinned action and its own back button, following the owner's 23 Dec 2026 dark and light references (light theme uses the light one): map-first venue with a HOOMA Pitch / Other location switch; day pills with a date picker; kickoff pills with a scroll wheel; optional 60/90/120 minute or custom end; segmented referee and cost controls; switches; and a summary line above Publish. A new match starts at a 90 minute duration, which the organizer can change or clear. Picking a format fills capacity with its full roster, which the organizer can change or clear. Each screen asks one question under a tappable progress bar with a single Next that waits for that screen's required fields, Publish is the last screen's action, and a missing required field opens its own screen.

Play Again: Mine shows the signed-in organiser a "Player Record" title that opens their own Player card, then one list at a time under Upcoming, Past and Invites (owner decision, 28 December 2026). Invites holds game invitations, Team offers and Team guest invitations, and its tab is marked when any is waiting. Past lists the latest 10 published or completed Play matches the user organised, each with Play again inside its card; cancelled and future matches are excluded. A replay opens the existing Create Match form with the previously saved editable match details, including an entered venue or HOOMA Pitch. The link has only the source ID and the form loads details via the authenticated manage read. Dates/times are blank. No prior reservation, participants, invitations, assignments, share placement, or results carry over; publish creates one new game.

Create Match has one Share with picker: Everyone (normal Play publication, no group placement), one Athletes Community, or one HOOMA Community the organizer actively belongs to. A chosen group receives a shared-match item linking to the canonical Play game. Group feeds read only upcoming games for current members and honor the existing Public/Private match access. Sharing does not grant membership, a match invitation, or access to a private game. The existing copy link remains separate.

**Games on the map (owner decision, 28 December 2026).** Every new Play game needs a HOOMA Pitch or an address; the server refuses one with neither. When the organiser places no pin, the server looks the address up as the game is saved and pins it. If the address is not found it pins the HOOMA's area or city (or the last part of the typed address), marked **approximate**: shown on the map with an "Approximate area" note, never offered for directions or editing. A failed or unavailable lookup never blocks publishing; that game stays in the list and off the map. Play → Games offers **Show map**: the same games and filters on an OpenStreetMap map, games at one spot sharing a counted pin, and, when a pin is tapped, its games in a pop-up on the map with date and time, place and places taken. Each has **Join** (one tap, then "You're in"; a visitor is sent to sign in and back to the game; already joined, waiting, own and full games say so instead) and **Visit game** (the match page). Who may join is the server's answer, the same as on the match page. If the map cannot load, the games show as their usual cards. Opening the map asks the phone for the person's location (the phone remembers the permission): the map then opens on them and the closest pins, marks where they are, shows each game's distance, and offers a button back to their location. Nothing is hidden by distance, a refusal leaves the map as it was, and the position stays on the device. Play opens on the list or the map, whichever that device showed last (the list the first time). This makes the point of an `OPEN` game visible to anyone browsing, including signed-out visitors.

Play match visibility is owned by `PlayEventDetails.visibility`, not by the parent Community. `OPEN` Play matches are discoverable and viewable by HOOMA accounts, including when linked to a `PRIVATE` Community. Signed-out visitors browse the same matches through `/api/public/v1/play/*` (owner decision, 23 Dec 2026: public games have spectators) with the same content as a member: address, map pin, organizer, players, published lineup and the live score and clock on the match page. A creator who wants none of this public makes the match `PRIVATE`. `PRIVATE` Play matches are hidden from unrelated accounts and direct IDs must not bypass that policy. Creator, authorized manager, active participant and pending/accepted invitee access remains valid for Play lifecycle actions where the Play/Event policy grants it. Seeing or joining an OPEN Play match does not grant Community membership or private Community content access.

Play game sharing (G2): an organiser (creator or Community coach) may share an upcoming Play game, and a confirmed participant may share an **open** game, through a revocable link that opens a public read-only card (title, time in the game's timezone, venue name and city, format, level, spots left, and Join for an open upcoming game). The card never shows the roster, organiser, fee or exact address; an **invite-only** game can be shared only by its organiser and its card omits the game id and any Join action, so the link never grants access. Only a hash of the link token is stored, one link is active per game, creating a new link revokes the previous one, and the sharer can stop sharing at any time; unknown and revoked links look identical.

Play attendance (owner-approved rules, 9 December 2026): from the end of a Play game until 24 hours later, only its creator (the organizer) may record a confirmed player who did not check in as a **no-show**, and may correct a mistaken no-show within the same window; Community coaches and founders do not record attendance. A player who checked in (`ATTENDED`) can never be classified as a no-show, waitlisted or cancelled players are not eligible, and a recorded no-show cannot be erased by the player cancelling or rejoining. The public Player Card shows only the aggregate Play No-shows count. Each eligible recorded Play no-show contributes 5 points to the HOOMA Score average shared by public and private reads. The initial server-calculated score is displayed as 50 on the Player Card, Full Profile, and private Passport; unknown or unavailable facts are not fabricated. Individual organizer records remain private. A Play no-show carries no automatic sanction and is separate from the Pitch booker no-show warning. A cancellation less than 3 hours before kickoff is the late-cancellation threshold reserved for the later reliability read model.
Play attendance, organizer seat and community placement (owner-approved, 21 December 2026): on a Play game RSVP only confirms a spot and a player never self-marks attendance; the server refuses player check-in for Play (`EVENT_CHECK_IN_ORGANIZER_ONLY`) and other game types are unchanged. The organizer alone records **Attended** from 60 minutes before kickoff until the end of the no-show window, may correct an accidental organizer mark in that window without altering a genuine check-in record, and cannot record their own seat. The organizer takes one confirmed seat when the game is created, appears among the confirmed players, and is never marked Attended automatically. A new or rescheduled Play game must start in the future (`EVENT_START_IN_PAST`); this does not hide existing past games, and the creator's private **Mine** list shows their own upcoming and past, open, private and community games. A game may be placed in one HOOMA or Athletes community the sharer actively belongs to; a private game cannot be placed in a community, an existing placement is never silently replaced, and a failed share or load is shown, not hidden.

Attendance reconfirmation (G3, owner-approved 10 December 2026): optional per Play game, set by the game's organiser (the creator, or the Community coaches already authorized to manage it) when creating or editing the game, off by default. When enabled, a confirmed player sees "Still coming?" from 24 hours before kickoff until kickoff and can **reconfirm** or **withdraw** (the existing RSVP cancellation). Not reconfirming never cancels a spot and carries no penalty or automatic restriction; the organiser sees who reconfirmed in the attendance list. When the 24-hour window opens, each confirmed player who has not reconfirmed receives one in-app **Still coming?** notification (not the organiser, and never for a cancelled or unopted game) that opens the game. It is produced like every other notification: the Worker enqueues one Notifications Outbox event per player, game and kickoff time (idempotent; a rescheduled game is queued again once it is back inside the window, and the notification dedupe key still allows only one reminder per player and game), and a registered handler re-checks at delivery that the spot is still unconfirmed and writes `EVENT_RECONFIRMATION_REMINDER` with its dedupe key; it is served only to clients advertising inbox view 4.

Play lineup editing: the organizer may appoint one already-joined player as lineup manager in Formation Builder, and replace or remove them; there is no invitation or acceptance. The organizer and the manager each edit both teams from one shared player pool, with one slot per player, and choose draft or publish on the same whole-lineup Save. Appointment publishes nothing. It adds lineup editing and changes no other match or community permission. Leaving, removal, replacement, a no-show or a cancelled match ends the right to save, including from an open screen. A changed save based on an older record is refused and keeps the editor's changes. Community Founders and Coaches keep the save permission they already had on their Community's games.

Play game format: creating a Play game, the Formation Builder and Team challenges all offer the seven canonical formats (5 v 5 through 11 v 11) from the one football-format contract; a game keeps the format chosen at creation, including repeats and games opened on a reservation.

Play game notices (owner-approved 10 December 2026): three essential in-app notices, served only to clients advertising inbox view 5, each opening the game. **Game cancelled** (`EVENT_CANCELLED`) goes once to every confirmed or waitlisted player when the organiser cancels a Play game (not the organiser; a cancellation caused by a cancelled Pitch reservation keeps its own notice). **You are in** (`EVENT_WAITLIST_PROMOTED`) goes to a waitlisted player who is moved onto the confirmed list when someone withdraws before Play kickoff; each promotion is its own episode, so a player promoted again later is told again, while a retry never repeats a notice. **Game invitation** (`EVENT_INVITATION_RECEIVED`) goes when an invitation is created or re-opened, not when Invite is pressed again on a pending one. Events writes the Outbox row in the same transaction as the change; a registered handler re-checks at delivery that the notice is still true. They are not governed by the optional reconfirmation setting. A cancelled Play game stays readable, read-only, to its organisers and its joined players so the notice can open it; it cannot be joined, is not discoverable and is not visible to anyone else.

Match frequency (display only): Current, Weekly, Bi-Weekly, or Monthly is a label supplied by the organiser and shown on the authorised match page. Publishing creates exactly one match. The label does not schedule or create additional matches. Existing clients using the legacy weekly batch field remain compatible; the display label cannot be combined with that field.

Inviting earlier players: on an active Play game the organiser (or a Community coach who manages it) sees **Invite players from your earlier games**: players who were confirmed or attended in earlier games that the same organiser created in the same community, most games together first. No-shows, cancelled RSVPs, players already in or invited to the game and the organiser are excluded, and the server re-checks eligibility on every invitation. It uses the canonical Event invitation: the player sees it in their invitations and chooses to join or decline; nobody is enrolled automatically and a pending invitation is never repeated.
Attendance reliability (G4b): the Play Player Card shows **Attendance N% · M games**, a read model over the recorded `ATTENDED` / `NO_SHOW` outcomes of Play games (rate = attended ÷ recorded). The rate appears only after three recorded outcomes; it is never a sanction, public rating, participation restriction or Pitch reservation penalty. The Pitch no-show Yellow Card remains a separate Pitch-owned authority; the card may later show it as its own indicator, never merged into this rate. Late cancellations are not counted.

Preferred-position data, when collected for balancing/formation logic, must actually influence that logic rather than being accepted and ignored.

Play again (G6, owner correction 15 December 2026, superseding the automatic one-week prefill): a game's organiser sees **Play again** on a game that has already started. It opens the normal create-game form with the date/time picker first, leaving the new start and end unset while reusing the community, place, format, pitch type, skill level, capacity, visibility and title. The organiser explicitly chooses the new date and time in the device's local time; nothing is published until review and submission. Match frequency remains a display-only choice; existing reservation handoffs keep their booked instants and venue time zone.

## 9.1 Players looking to play

`/play` includes a public **Players** feed for people looking for football opportunities.

Requirements:

- an authenticated canonical HOOMA User may publish a player-looking post even if they belong to no Team, HOOMA Community or ULTRAS group;
- publication and intention are independent: the user publishes or withdraws the player card, and separately turns **Find a Game** and **Find a Team** on or off, so both may be active at once; turning one off never changes the other, and turning both off does not withdraw the card (a published card with neither active is neutral and offers no intention-dependent actions);
- the post belongs to the canonical User and Play discovery domain, not to a fabricated Team, Community or Event;
- public presentation uses only privacy-safe canonical User presentation data plus the deliberately published listing content;
- publishing, withdrawing and changing an intention are authenticated, owner-authorized, set per field and idempotent; the top "Your availability" container only publishes or removes the card, and the two intentions are changed with the + and − controls on the owner's own card (no Update or Remove buttons);
- absence of Team/Community membership must never block this Play discovery action.

Direct player actions from this feed preserve owning-domain authority:

- Invite is offered only for a published card whose `GAME` intention is active and Offer a spot only when its `TEAM` intention is active (both when both are active, neither when neither); the owner never sees either on their own card, and the server rejects self-actions;
- for a `TEAM` listing, Play resolves the current listing owner and hands the canonical target User to Teams; the selected Team must be one the actor can manage for roster actions, and Teams alone authorizes and persists the canonical `TeamPlayerOffer`;
- for a `GAME` listing, Play resolves the current listing owner and hands the canonical target User to Events; the selected Event must be a `PUBLISHED` `PLAY` Event the actor can manage under the existing Event organizer policy;
- sending a Game invitation never creates or changes an RSVP; Events owns the durable `EventPlayerInvite`;
- only the invited User may accept or decline an Event invitation; acceptance uses the same canonical, row-locked Event RSVP capacity/waitlist transaction as ordinary Join;
- cancelling or completing an Event closes its pending player invitations;
- pending Team offers and Event invitations are read back from their owning domains and mapped to Play listing IDs server-side; browser-local “sent” flags are not lifecycle authority;
- public Play listing projections do not expose canonical target User IDs merely to support these actions.

The Global User Card first opens from player names and handles in Play. It uses the listing's authorized Play match record and Pitch warning, then loads the existing public Profile projection for Passport details and visible Team memberships. The card links to the full public Profile, reuses direct Whistle and hands Invite or Offer a spot to the existing Play flows. Play counts recorded outcomes only and displays the existing attendance rate once it is available. Team check-ins and disciplinary records stay in their owning contexts.

## 9.2 Community and group recruitment cards

Play also supports recruitment discovery for canonical entities that are looking for members.

When the owning domain exists, authorized leadership may publish a recruitment card for:

- Team;
- HOOMA Community;
- ULTRAS group;

A recruitment card communicates at minimum:

- the canonical entity name and type;
- its mission, goal or interest;
- what or who it is looking for;
- a **Request to join** action.

The join-request lifecycle is:

```text
REQUEST TO JOIN -> PENDING -> APPROVED | DENIED
```

Rules:

- requests are tied to the canonical applicant User and canonical target entity;
- only authority recognized by the owning domain may approve or deny;
- approval must hand off to the owning domain's canonical membership/roster lifecycle rather than create a shadow Play membership;
- Team approval resolves through Team membership/TeamPlayer rules;
- HOOMA approval resolves through Community membership rules;
- ULTRAS resolves through its own membership domain once that domain actually exists;
- Play is the discovery/recruitment surface, not a generic membership database;
- ULTRAS recruitment must not create placeholder records before its canonical domain exists.

This recruitment workflow does not by itself redefine every other direct join entry point. Any change to an owning domain's general join policy must be made explicitly in that domain rather than inferred from the existence of a Play recruitment card.

## 9.3 Play communication direction

The intended Play communication mechanic is **Event Whistle Board through the shared Whistle domain**, not a conventional permanent event chat.

Legacy Temporary Event Chat may remain in source while it is deliberately removed/migrated, but:

- it is not Whistle;
- it must not be renamed to Whistle;
- it must not be used as Whistle storage;
- new Play communication work should extend the shared Whistle engine through an explicit Event authorization slice rather than deepen conventional chat architecture.

Event Whistle Board is enabled only through the existing Event member-content authorization boundary. Public visitors and callers without authorized Event participation cannot use the Event Whistle context.

---

# 10. Watch

Watch remains a dedicated permanent product.

Approved future/current product requirements include:

- `/watch` route;
- football-viewing discovery;
- canonical Place association;
- Watch-specific event information;
- going/RSVP behavior where applicable;
- Watch venue/business application;
- Platform Admin approval;
- approved Watch capability tied to canonical Place;
- collector-ticket presentation where used;
- real persisted business/application states rather than UI-only labels.

Presence in this requirements file does not imply every Watch backend slice is already implemented.

Current Watch Events support distinct Match and Cultural details over the canonical Event lifecycle.
Cultural publication and management require the Event creator to remain a verified owner of the
approved canonical Place. A Cultural Event owns one optional poster independently from the Place
gallery and the `WATCH_TOP` PageBanner. The poster may remain an existing external HTTP(S) URL or
be a JPEG, PNG or WebP upload of at most 5 MiB. New uploads use shared `PHOTO_STANDARD`
master-only processing and a configured-scope `WATCH_MEDIA` key owned by the Cultural Event.
Replacement or removal queues exact reference-safe cleanup through the existing Outbox and Worker.
Public poster delivery rechecks current public Cultural Event visibility and exposes no storage key.
Match team-logo URLs are a separate `WatchEventDetails` owner packet and are not implicitly migrated
with the Cultural poster. Match creators may keep external logo URLs or upload separate team-one and
team-two logos. Managed logos use the shared `PHOTO_STANDARD` master WebP variant, configured-scope
`WATCH_MEDIA` keys, exact pre-write intent, transactional adoption and reference-safe cleanup. The
two slots remain independent; public logo delivery is allowed only for the current public Match.

---

# 11. Canonical Places

A `Place` represents one physical location and must not be duplicated because the same venue participates in several HOOMA products.

Approved Place data includes as needed:

- name;
- address/location;
- city/Houma/geography;
- coordinates;
- media;
- opening/contact/business information;
- moderation status;
- ownership records.

## 11.0.1 External Place photo links

Place photo inputs may be direct image URLs or public web/share/result URLs that resolve to a specific image. HOOMA resolves supported public redirects and page image metadata into the existing canonical `PlaceImage` URL before persistence. Google image-result/search links may resolve to an explicit result image when one is present in the returned result document. This is photo-URL resolution only and is not a geographic dependency; no Google geographic API, SDK, key, tile, routing or directions link is permitted. Unresolvable links must fail clearly rather than persist an HTML page as an image URL.

External resolution must reject private/internal network targets and revalidate redirects so Place media cannot become an SSRF path. Spot, Watch and Pitch continue to read the same canonical Place media rather than owning parallel photo stores.

## 11.0.2 Place metadata and gallery management

Ordinary Place metadata updates preserve canonical gallery rows, including image identities, URLs and order. The metadata update contract rejects legacy `imageUrl` and `imageUrls` fields instead of treating a requested photo change as successful. Edit Place submits metadata separately from gallery actions.

Existing Place-owned media operations govern external URL addition, managed upload, removal and ordering. Verified owners and active pending OWNER submitters retain the three-photo media limit; App Admin retains six. Generic pending FANHUB submitter metadata access does not grant gallery management authority. For a newly created pending FANHUB Pitch only, the original contributor may complete its initial photo uploads and ordering up to four total images (links and files combined), without owning the venue or changing existing or approved galleries. Initial Place suggestion remains a separate creation workflow supporting up to four image URLs.

Existing gallery actions serialize per Place across API processes. Concurrent valid additions within capacity succeed; additions beyond the caller's limit and stale reorder membership fail with the existing domain errors. Historical over-limit galleries retain their images and support authorized deletion/reordering without admitting additions above the applicable limit.

Places and Pitch listing forms use the shared geographic selector and authenticated shared geolocation search. Search is explicit; the configured provider, request pacing and hashed cache are shared with existing Ride endpoints. Selecting a result or confirming map/GPS updates the venue address and coordinate pair together; editing the address clears the old point. Manual coordinates and address-only records remain supported. Places/Pitch detail map links use OpenStreetMap. Ownership, moderation and media are unchanged.

Place detail may display a shared, read-only OpenStreetMap raster map using canonical Place latitude and longitude. The map is Places-owned presentation and does not change Place coordinates, permissions, persistence, or API contracts. When a Place has valid coordinates, Place detail uses the same on-demand “Venue map and directions” control as Pitch detail: the public approved-Place read (`GET /api/public/v1/places/:placeId/directions-venue`, no-store) supplies the venue and the signed-in routing read (`POST /api/v1/places/:placeId/driving-directions`, private no-store, origin never stored or logged) supplies a genuine route only when a driving provider is configured; otherwise, and for guests, the honest “unavailable” state, the map and the OpenStreetMap link remain. Places/Spots detail places it after the upcoming Watch events section and before Place management. Pitch detail places one on-demand “Venue map and directions” control directly below the Contact venue actions. It opens the shared deferred MapLibre/OpenStreetMap renderer at the saved venue location from the public approved-Pitch read (`GET /api/public/v1/pitch/:placeId/directions-venue`, no-store); no interactive map is rendered per discovery card. GPS-first journey start is shared with Events; road distance and duration are shown only when the signed-in routing read (`POST /api/v1/pitch/:placeId/driving-directions`) returns a genuine route, and are never estimated — while no routing provider is configured, or for guests, the honest “unavailable” state is shown and the map and OpenStreetMap link remain. Missing coordinates display “Location map unavailable until coordinates are added.”; valid zero coordinates are not treated as missing. Tile attribution stays visible and map failure preserves the OpenStreetMap link. No Google API, key, tile or link is used.

Ride offer detail uses the shared deferred MapLibre/OpenStreetMap renderer through Ride-owned presentation. The public map-location projection may return an approved, non-archived canonical Place or linked Event location, or a confirmed custom offer destination; it does not add coordinates to the general public offer projection. Custom Ride destination text is not automatically geocoded. Users may select a point on a map or suggest their current location and confirm it; coordinates remain optional. Changing the destination text clears its confirmed point. A published Request's single-read detail (public, Community-audience and owner) also carries the same public destination map location under the same eligibility rules (published Event, approved non-archived Place, or a confirmed custom destination), rendered as a compact preview with a View map/Collapse map action; Request list reads never carry it. Request pickup coordinates, private GPS and route geometry are never part of that projection, and a requester's saved private pickup remains owner-only. Do not expose Ride pickup or meeting-point coordinates through the public map endpoint. When no valid public coordinates exist, or the interactive map cannot render, retain the labeled schematic public map preview. Exact meeting-point coordinates are obtained only from the existing authorized Ride API and rendered with the shared MapLibre/OpenStreetMap component.

Managed Place uploads use shared `PHOTO_STANDARD` processing and persist only its WebP `master` output under the typed `PLACE_PHOTO` namespace in the configured storage scope. `PlaceImage.objectKey` is internal, nullable compatibility metadata: new managed uploads persist their exact typed key, while historical managed rows remain readable and cleanable through the existing `place-images/{placeId}/{imageId}` fallback without a data backfill. Public Place image DTOs and canonical delivery URLs do not expose storage keys.

Managed Place gallery removal commits object-cleanup intent in the same transaction as row deletion. External URL removal does not delete storage objects. Managed uploads persist reconciliation intent with the exact planned object key before storage writes and consume that matching unexpired, never-claimed intent atomically with gallery attachment; expired, mismatched or Worker-claimed uploads cannot attach. Immediate upload-failure cleanup is best-effort only because the durable intent remains responsible for retry. The Places-owned Worker handler accepts only the exact historical key or the configured-scope typed master key for the same Place/image identity, and preserves any canonical gallery reference before deletion; failures use existing Outbox retries and identifiable terminal state.

One-for-one gallery replacement keeps the selected image's current gallery slot and cover position while publishing a new immutable image identity. Uploaded photos and validated external URLs can replace an existing image without a separate deletion, including at owner/Admin quota and in historical over-limit galleries. Replacement under the existing canonical Place lock rejects stale image selection and retains the old public image if processing, upload, or the transaction fails. Managed objects retired by replacement use the existing transactional Outbox/Worker cleanup. External URLs never trigger physical deletion. Edit Place and Pitch share the Places-owned replacement controls.

## 11.1 Place suggestion

Authenticated users may suggest a Place. Suggestion alone does not make the suggester an owner.

## 11.2 Ownership claims

Ownership claim is a separate lifecycle:

- submit claim/evidence;
- pending review;
- approve/reject;
- create verified ownership only after approval;
- audit sensitive decisions.

## 11.3 Place capabilities

One canonical Place may gain independent product capabilities/profiles such as:

- Lounge/Cafe;
- Pitch;
- Watch venue;
- FanHub-relevant discovery classification.

Do not duplicate the physical Place for each capability.

---

# 12. Pitch

Pitch is a permanent standalone route/product and a current Home gateway.

Pitch submission provenance is explicit and immutable. A new Pitch submission carries `OWNER` or `FANHUB` provenance on the canonical Place; provenance does not itself grant management authority. A new `OWNER` submission creates one pending canonical ownership claim for the submitter but no verified ownership, while a new `FANHUB` submission creates no ownership claim and remains available to the explicit claim-later flow. Canonical duplicate detection reuses the existing Place without rewriting its provenance or silently creating verified ownership/authority, and later ownership approval does not rewrite the original submission provenance. New Pitch submissions require a valid venue contact phone; the canonical physical identity match uses name and address or name and exact coordinates, not shared phone or website alone. The same physical identity rule applies to Pitch Place edits; ordinary Place and Gear Up suggestion policies are unchanged.

Places and Pitch each present one eligible directory feed. Each directory card displays one expandable badge in its top-left heading immediately before the venue category or Pitch Rental label. Photos are unobstructed and no separate badge row is rendered. Active verified ownership takes display priority; explicit unverified owner submissions show Owner Unverified; otherwise the original submission source selects the badge. Original submission provenance remains independent of ownership. Source Pending means original provenance is unknown. Owner Unverified applies only to an owner submission with an explicit negative verification result. The Pitch API keeps its existing effective source classification for search and compatibility. Verified ownership can change that classification without changing the original source or the submitter.

With no active verified owner, the original publisher may edit public Place details and the Pitch listing summary for their own approved Pitch, whether the original submission was FanHub or By Owner. This is a narrow server-authorized Pitch listing permission and remains available after approval. It does not grant resource, rate, schedule, booking, private booking-detail or payment-confirmation rights. When another active verified owner exists, only that owner controls the public listing; historical publisher attribution remains. Platform Admin permissions remain unchanged. Place identity and gallery media stay under existing Places APIs and Global Media lifecycle.

Requirements include:

- `/pitch` permanent route;
- Pitch-owned Add-a-Pitch submission at `/pitch/new`; the historical `/places/new?kind=PITCH` URL redirects to that route, while `/places/new` remains the independent Spot flow;
- Pitch owns its submission provenance, rental pricing and result orchestration while reusing the canonical Place form/media and Places-owned ownership-claim boundaries;
- the canonical Place owns nullable `countryCode` and IANA `timezone` physical-venue facts. Existing rows are not backfilled or guessed; verified owners set these values through Pitch management before schedules and availability can become active. Places owns persistence, validation, authorization and audit; Pitch owns all schedule and booking behavior;
- when a Pitch submission matches an existing approved Place, preserve that one Place and its provenance. An owner claim starts at the canonical Place route; after ownership is verified, the existing Pitch management/application flow can request Pitch capability review. Duplicate detection never grants ownership or creates an unreviewed Pitch capability;
- after a Pitch capability is approved, the original publisher may update only the public listing summary and Places metadata before an active verified owner exists; an active verified Place owner retains field and rate management (per-field pricing is the only price a Pitch has: a Pitch application and Add Pitch submit no venue-wide rate and approval never requires one; the old column is retained, unwritten, only as history until it is retired). These permissions are server-authorized and audited, and do not grant a publisher resource or booking authority;
- the public Pitch "from" price is derived only from active field pricing (the lowest field base or peak rate; mixed currencies show "Field-specific rates"; no priced field shows "Rates being set"). The legacy venue-wide hourly rate is never submitted, reviewed, shown or edited, because quotes and bookings charge field pricing only;
- On phones (≤760 px) the canonical Pitch search form is collapsed by default behind a compact “Search & filters” control (filter icon, chevron, 48 px target) that summarises active filters; opening it reveals the same form, a successful search collapses it, and edits survive collapsing and reopening because it is one mounted form. “Near me” (one explicit, unsaved GPS fix), “My bookings” and “Add a Pitch” stay visible on one single-line row of three equal-width 48 px outlined controls; one compact touch-friendly submission-source selector offers All, By Owner and By Fan and filters the same approved directory and availability search by immutable Place submission provenance. Verified ownership remains a separate badge and management authority; the Pitch cards, detail and availability views display original By Fan or By Owner attribution independently. A FanHub-origin venue may have a verified owner without disappearing from By Fan. Unknown provenance remains visible in All. Do not recreate separate source feeds or make pending/unapproved pitches bookable or public. The location privacy statement is available to assistive technology as the Near me description but is not displayed as page copy. From tablet width upward the form is always shown. There is one search implementation, state and API for every width.
- Pitch Add, Edit and Manage use the Places-owned city and explicit ISO country. Owner registration and Manage Pitch automatically initialize a missing venue time zone from the device when compatible with the explicitly confirmed country, through the existing guarded writer. No manual timezone field; missing or incompatible detection does not invent a zone or overwrite a stored zone. Device time zone does not determine venue geography. Existing venue zones and reservation protections remain in force. Registered match venues read their geography from the canonical Place. Manual Play, Team and Tournament venues carry confirmed city and country in the owning match or venue record. Legacy missing geography stays unknown.
- first-time Pitch capability onboarding remains subject to App Admin review. Existing pending/approved/rejected application rows and moderation history are retained and remain reviewable. A direct operational save is rejected while that Place has a pending Pitch application, so an older queued review cannot overwrite a newer owner save;
- Pitch discovery;
- canonical Place relationship;
- Pitch capability/profile;
- owner/business application;
- Platform Admin approval;
- approved/rejected/pending state;
- Places `PITCH` tab reads the same underlying approved Pitch data;
- no duplicate Pitch venue database.

On public Pitch detail, the venue description and any photo gallery precede the field cards and the booking calendar, which is the final section. Field cards list each bookable field with its real attributes (football format, surface, indoor/outdoor/covered, floodlit, slot length) and its starting hourly price, all from the same field projection that prices quotes and bookings; tapping a card selects that field in the booking section, and the selected card is marked with an outline and the text "Selected". The selected day's schedule remains usable if the month summary fails to load. Reserving a slot ending at venue-local midnight keeps the selected venue date and field.

Manage Pitch is a compact phone-first dashboard, not one long page: a venue overview card (cover photograph at 16:9 with the approved fallback, actual public/review status, name, location, active field count, View Pitch), the existing Needs action summary (the exact count of reservations awaiting confirmation from a Pitch-owned summary read; the dashboard never loads reservation history; opening the Reservations list pages the awaiting queue, oldest first, and all other reservations, newest first), six equal management tiles (Calendar, Reservations, Rentable fields, Pricing, Opening hours, Setup checklist) and a Venue information group (Pitch gallery, Location, Public information). Every entry opens the existing component that owns that function on demand (`?section=`, owned by the HOOMA router: opening pushes one history entry, switching sections replaces it and the Manage Pitch return link pops it, so the browser/Telegram back control returns to the dashboard without history loops); the dashboard owns no data or mutation, and owner-only sections (Calendar, Reservations, Location, Public information) stay unavailable to a view-only App Admin even by URL, with authorization remaining server-side.

Pitch customer availability uses a field selector and a phone-first one-week date strip (previous/next week, Today, and a native date input for any later date; past dates are disabled) whose day cards show the venue-local availability count from the public month projection. The Pitch Owner Calendar keeps its month grid. The public month projection exposes only date-level availability (`AVAILABLE`, `FULL`, `UNAVAILABLE`, `CLOSED`) and the count of currently open slots. Its selected-day projection lists schedule slots with privacy-safe `AVAILABLE`, `OCCUPIED`, `BLOCKED`, `ELAPSED`, `UNAVAILABLE`, or `CLOSED` states. Only currently available slots expose their resolved hourly rate, full slot price, and currency; occupied and blocked slots expose no reservation identity, payment state, or internal block reason. The selected resource is queried directly through the existing Pitch availability search rather than filtered from a bounded page of other resources. Calendar eligibility uses the existing Pitch quote policy, schedule, rates, time zone, and active conflict reads; the customer enters the existing quote and reservation flow, which continues to recalculate and require explicit booking confirmation. The Pitch Owner Calendar retains its authorized payment, booking-detail and block actions and shows both hourly rate and complete slot price for available intervals. Booked price snapshots remain authoritative for existing reservations. Booked reservations (My bookings, booking detail, the owner reservation list, shared cards) display their exact stored instant in the viewer's device time zone, with the venue time added when it reads differently; opening hours, availability, slot selection, calendar days and quotes stay in the venue time zone, and no manual time-zone control is shown.Owner calendar reads also report an additive `setupMissing` list (venue country, venue time zone, field rate, field currency, weekly opening hours) from one Pitch-owned rule; the Manage Pitch checklist uses it as guidance only. Missing rate or currency never prevents owners from recording phone reservations or blocks, which require only an approved Pitch, an active field and a venue time zone, and missing opening hours never gate booking eligibility. A venue's time zone cannot be changed to a different zone, and the Place cannot be archived, while any ACTIVE reservation has not ended (409 `PLACE_ACTIVE_RESERVATIONS`); first-time initialization and same-zone saves are unaffected. The check takes the Place row lock and then the per-field row locks used by booking creation, so a concurrent booking is either seen or waits and finds the archived venue.

A phone reservation or owner block is a Pitch-owned schedule block stored as an absolute interval on one active field of an approved Pitch, written only by a verified owner. It needs no base rate, currency or opening hours (those govern online booking only); the venue's stored time zone is needed solely to interpret the owner's local clock times,; it is set only by the automatic background initialization (no manual editor). Under the field's row lock a new block is refused with a clear conflict when it overlaps an active booking or an active block (half-open intervals, so back-to-back times are allowed); concurrent overlapping writers resolve to exactly one. Cancelling a block frees the time and emits the existing slot-released event. No customer, price or payment attaches to a block.

Pitch owns resource schedules, availability, reservations, booking payment method/status, and owner receipt confirmation. Customers may select Cash or payment by phone and settle directly with the verified Place owner outside HOOMA; Pitch does not execute or process those payments. Paid reservations begin `UNPAID`; only the server-authorized verified owner may mark an eligible booking `PAID`. Customers cannot confirm their own payment. The transition is audited and customer notification uses the existing booking notification boundary. Free bookings use `NOT_REQUIRED`.

Authenticated booking attempts retain the exact account-scoped idempotency key and request facts after an uncertain response. The customer can retry that same attempt after reload or authentication return even when the reservation has already removed the slot from public availability; the server returns the existing booking for the same key and request, without creating a second reservation.

**Reservation lifecycle (ADR-080).** The venue owner is responsible for every reservation; HOOMA does not intermediate payment. A reservation holds its slot and removes it from the public Pitch page at once, and **no future reservation is ever released automatically**. It frees only when the venue owner cancels it (for example no payment or an unreachable customer) or the customer cancels it before the start time. Each new reservation notifies the venue owner, who contacts the customer, collects payment and then **confirms** the reservation; confirmation is separate from marking it paid. A callback phone number is **mandatory** in the reservation form and is validated by the server (digits with an optional leading `+`, 7–15 digits); it is visible only to that customer and the venue owner. A customer may hold at most three unconfirmed reservations at once. After the game ends the worker closes the reservation: a confirmed one becomes `COMPLETED`; one the venue never confirmed becomes `CANCELLED` with reason `VENUE_NEVER_CONFIRMED`, is not a played game and is never a customer no-show. Only the venue owner may record a no-show on a confirmed reservation, within seven days after it ends. A no-show gives that customer a private **Previous No Show** warning in their reservation form for 28 days after the latest one; it never blocks booking and is never produced by venue inaction. Its only public surface is the Play **Player Card**, which shows a yellow-card indicator (“Yellow card · Previous no-show”) while a warning is active (Product Owner decision, 10 December 2026): the indicator is read through a narrow Pitch-owned reader, is independent of the attendance rate, and reveals no reservation, venue or date; it is not shown on public profiles or share cards and imposes no automatic sanction or restriction. The venue owner may **withdraw** the warning (for example when recorded by mistake) from the reservation; the withdrawal is audited, final, and the same reservation cannot yield a new warning. The warning is drawn as a regular soccer **yellow card** icon with the text “Previous No Show” and its end date; it appears to the customer in the reservation form, on their own reservation pages and on their own profile (never on a public profile or share card), and to the venue owner on that customer’s reservations. In Manage Pitch the owner works a **Needs action** queue (unconfirmed reservations first, oldest first, with a count): Call customer, Confirm, Mark paid, Cancel with a reason and Record no-show; the owner calendar labels reservations “Awaiting confirmation” or “Confirmed”. The customer’s My bookings has Upcoming and Past tabs and each reservation page offers Call venue and Cancel. The shared cancellation policy applies only where card payment runs through the platform, which Pitch does not. **Sharing (ADR-081).** The customer may share a live reservation as “We booked {venue} · {field} · {time}” through a revocable link that opens a read-only preview with the live state; it never shows phone, price, payment or who booked, and the customer can stop sharing at any time. A customer with a confirmed, upcoming reservation can **Open for players**: the Play game form is prefilled with the reserved venue and time and, once created, the reservation page shows **View game** (one game per reservation; the booker needs no community — they may leave the community empty and run the game themselves, while creating a game inside a community still needs Founder or Coach rights). If the reservation is cancelled by the customer or venue, or closed as never confirmed, the linked game is cancelled automatically and its joined players are notified once (ADR-082). **Group sharing (ADR-083).** The booker may also share a live reservation with groups they belong to (HOOMA Community, Team, Athletes); members of that group see a card with the venue, field, time and live state on the group page, and only while the reservation is live. Cards never show phone, price, payment or who booked. When the venue has confirmed the game (at once if it already is, otherwise at confirmation), the group's current members except the booker receive one in-app “Game booked” notification that links to the group page; it names no venue, time, price, phone or booking, is sent once per member per share through the shared Notifications Outbox delivery (large groups in bounded pages), and is never sent for an unconfirmed, cancelled or finished game. A Team coach (or a member with the Team events capability) can **pin up to three** upcoming games to the top of the Team page; a fourth needs one unpinned first, and a pin disappears with its reservation. The share preview shows **Join the game** (sign-in required) when a game is open on the reservation; exposing the game id to someone holding the link is accepted. On an **Athletes** page a shared game is a **proposal card**: any member answers Going / Maybe / Not going, and the Founder can **Add to Calendar**, which creates one ordinary Calendar entry from the reservation (venue, address, time, timezone, location point). That entry keeps the reservation’s time and place (title and description stay editable), members answer on the Calendar from then on, and it is cancelled automatically if the reservation is cancelled or never confirmed.

Pitch is **not** currently a permanent bottom-navigation item; Athletes owns that fifth navigation slot. This navigation change does not alter Pitch domain ownership or its route.

---

# 13. FanHub

FanHub is a discovery/context classification, not a user permission role.

Requirements:

- tied to canonical Place;
- surfaced from Places `FANHUB` and Watch where appropriate;
- never duplicates a physical venue;
- authorization must not depend on “FanHub” as a role.

---

# 14. Platform Admin

HOOMA requires a separate global App Admin surface.

Route:

```text
/admin
```

API namespace:

```text
/api/v1/admin/*
```

The Control Room opens on a phone-first launcher: a short Needs attention list that links to the exact queue, then one card per tool the current authority can use. Each card opens a focused workspace route under `/admin/*` with a Back action, showing only that tool's existing controls. Page Banners opens a placement list and then one placement's slide controls. An unavailable count is shown as unavailable, never as zero.

Approved Admin responsibilities include as the owning domains are implemented:

- Place suggestion moderation;
- ownership-claim review;
- Watch business/application review;
- Pitch business/application review;
- relevant content/report moderation;
- official football-entity catalog management;
- operational/audit visibility.

Sensitive Admin writes create durable audit evidence without secrets or Whistle bodies.

Platform Admin bootstrap is explicit operational configuration, never a hardcoded production user ID.

---

# 15. ULTRAS

ULTRAS is an independent supporter-community domain. It is not Team tables renamed and not generic HOOMA Community rows with a type flag.

Approved product direction includes:

- association to an approved official football entity/catalog;
- privacy-safe public group identity;
- private member HQ;
- roles such as `LEADER | MODERATOR | MEMBER`;
- member/join lifecycle;
- GameDays/attendance where implemented;
- integration with shared Whistle, Ride, FundMe and Replay only through explicit domain relationships.

Only current authorized members may access the future private ULTRAS Whistle Board. It must use the single shared Whistle engine rather than creating another messaging system.

---

# 15A. Training card

Every member has a private training card at `/arena/training`, the Training tab of Arena. Only the athlete can read, change or delete it. It has no heart rate or other sensor feature.

- Arena offers training at home, a run outdoors and two routines that are new each week. Nothing is requested until one is opened. A visitor sees the home trainings and is asked to sign in to train.
- Training at home needs no equipment. The athlete chooses who shows it (women or men), what for, how long and how hard; the phone remembers this and HOOMA never receives it. A routine starts with one tap, or opens to be changed first. An exercise can be swapped for another of the same muscles until something of it has counted.
- Pictures of one woman and one man show the exercises, in every place at the same size. An exercise without its pictures shows its name and tip. With reduced motion the start and end stand side by side.
- A run outdoors opens on the street map with the route, time, distance and pace. The athlete can change to large numbers. Without a signal the route is drawn alone.
- Building your own takes two screens, exercises then amounts, with the result always in view. A training holds 1 to 12 exercises, 1 to 20 rounds and up to 10 minutes of rest between rounds. Each exercise is counted (1 to 500), timed (5 seconds to 1 hour) or run on a stopwatch, and may be the athlete's own.
- While training, a tap counts or pauses. Finishing a counted exercise without a tap records its target; leaving an exercise early keeps what was done.
- Timers follow real time through a locked phone or a closed app. Going back never ends a training: it is offered again. A finished training is saved only when the athlete chooses to.
- A training finished without a connection stays on the phone under that account and is sent the next time that account opens training online.
- After Arena has been opened once with a signal, it opens and trains without one, for the account last confirmed on that phone. Without a signal every other page leads to Arena training, which says so plainly. Nothing is sent until HOOMA confirms that same account, and signing out forgets it. With a signal, HOOMA always opens its newest version.
- Building your own offers forty exercises.
- A member keeps up to 30 trainings and the newest 365 sessions. History keeps what was trained even after that training is changed or deleted.
- People must not be led through a run of screens without a purpose: content that can be started comes first, and a form opens only when it is wanted (owner direction, 24 December 2026).

---

# 15B. Arena challenges between athletes

Two athletes agree on a sporting contest, do it in real life and record one result (owner direction, 24 December 2026).

- The offered challenges are push-ups in 60 seconds, pull-ups, a run, a bike ride, a swim, tennis, boxing, MMA, a dance battle, football, basketball, handball, padel and badminton (owner decision, 27 December 2026). A run, ride or swim has a chosen distance; a fight or a dance battle has a chosen number of rounds; tennis, football and the other ball games are written as points or goals.
- Own challenge (same decision): "+ Your own challenge" lets an athlete name it (at most 40 characters) and say how it is won: highest score, fastest time, longest time, or the better one. Three members reporting the name of a public one remove it from public view.
- Winning rules and athletes' own rules (owner decision, 28 December 2026): every HOOMA sport shows how it is usually won, before anyone agrees. On an own challenge the athlete may write their own way to win (at most 120 characters); who won is then confirmed by both athletes or voted by the crowd. On every challenge the athlete may add up to 10 rules or notes of 120 characters each, one at a time. They are fixed once sent, read by whoever can read the challenge, and hidden from the live page with a reported name.
- "Types" in Challenges lists them all, and each has its own page: its rule, its distances or rounds, the athletes shown for that sport and its public challenges. Challenging asks one question per screen: who (already named from a card, otherwise a username), what, who decides, and when. The day and time use the same step as Create Match. Every challenge has an exact day and time (owner decision, 28 December 2026); only the place is optional. The time must be still to come, and the invitation ends when it arrives, or after seven days if that is sooner. The opponent sees all of it before accepting; accepting is the agreement.
- Expiry (owner decision, 28 December 2026): what never happened is removed once its time passes: an invitation or open post nobody agreed to, a declined or cancelled one, a live challenge neither athlete came to, and an accepted one the two decide themselves with no score 24 hours after the start. A written score, a dispute and every result stay.
- Moving the time (same decision): once accepted, either athlete may propose a new time before anyone is live or a score is written; it changes only when the other agrees, and the other may keep the old time.
- Age (owner decision, 28 December 2026): Arena is for 16 and over. The first time a phone enters Arena it asks "Confirm your age" on the owner's 16+ screen, remembered on that phone; "I’m under 16" lets them look around but not certify. Making a Gladiator card and sending or posting a challenge each need the box "I certify that I'm 16 or older", and the server refuses without it. A Passport birth date under 16 is refused a card, a challenge, a post and a yes to one, whatever was certified. This is self-certification, not age verification.
- Score (same decision): none is taken before the challenge's start time.
- Instead of accepting or declining, the invited athlete may suggest another day, time or place. This closes the first invitation and sends the same challenge back, for the other athlete to accept.
- An athlete whose challenge to that person is still unanswered can open it from the form. A refusal never says anything about the other athlete.
- Who decides (owner decision, 27 December 2026) is chosen when sending and never preselected: **The crowd, live** or **You two**. Every challenge has one winner, a draw, or no result, and says how it was decided.
- You two: one athlete writes both scores and the other confirms them. Counted challenges are won by the higher count, timed ones by the faster time, and matches by the named winner; equal scores are a draw. There is no photo proof, no upload and no admin decision. A score nobody answers within 24 hours is no result.
- Not agreeing: the only way on is to settle it live, at a time one athlete proposes and the other accepts; the crowd's result is then final. Refusing it, or 24 hours of silence, is no result and never a loss. With an athlete whose Passport says they are under 18 there is no live, so it is no result.
- Anyone in Arena can challenge anyone in Arena to anything (owner decision, 27 December 2026): neither needs to have picked that activity, and any number of challenges may be waiting between two athletes. The activities an athlete picked only decide what is offered first. A challenge the two decide themselves may stay private. How the two stand against each other, over every kind of challenge, is visible only to them and is shown with a rematch on each result.
- Every Arena form, My sports included, follows the form rule in §3.0.
- Boxing and MMA forms say to fight only in a gym, with protection, and with a coach or referee in charge.
- Whoever sends a challenge the two decide themselves chooses who can see it: "Everyone", already chosen, or "Only us". It becomes public only when the invited athlete accepts it that way; they can also accept and keep it between the two. Either athlete can take a public challenge back to private, and it stays private; one the crowd decides only once it is over. A live challenge is public and shows its day and time; no public challenge ever shows its place.
- Live (owner decisions, 26 and 27 December 2026): on a challenge the crowd decides, each athlete adds their own YouTube video link, or Twitch or Kick channel link and says "I'm live", from 30 minutes before the start. Anyone, guests included, can watch both on one page, each video loading only when tapped; one camera can show both, and it shows once. HOOMA hosts no video. A link is seen only by its athlete until they say they are live. An athlete whose Passport says they are under 18 cannot take part in a live challenge. Three members reporting a video hide it; the vote goes on.
- Not showing up: an athlete who is not live 30 minutes after the start loses. When neither is, the challenge is removed.
- Live now and notice (27 December 2026): **Live** in Challenges opens on whoever is live and lists the others, and Fight card leads with them. When the first athlete goes live, active Arena members of that sport get one in-app notice that opens the live page.
- Live vote (owner decisions, 26 and 27 December 2026): voting opens when both athletes are live. A signed-in member supports one athlete and may change it until voting closes; athletes cannot vote, and only accounts created before the challenge was accepted can. Until it closes everyone, the athletes included, sees only how many voted. It closes three hours after the start, 30 minutes after the first athlete taps **I'm finished**, or 10 minutes after both have; then the split and the winner are shown to all. A level vote is a draw. Fewer than three votes is no result. HOOMA-G cheers on the live page are not votes, are seen only by the person tapping, and always show their words.
- "Show me in Arena" is off until the athlete switches it on. Switched on, anyone, guests included, sees their Gladiator card. Switching it off or leaving Arena removes the card at once; the Passport is separate (§16). Banned and closed accounts are never shown.
- Gladiators shows the Gladiator cards of the athletes who chose to be shown, newest first, two beside each other. They can be found by name (account name, username or nickname) and by sport, chosen from a dropdown as on the Athletes page. Your own comes first and only leads to your Passport. Another's has two buttons, DUEL (a challenge) and Whistle; its photo opens the whole card with username and every sport, and from there their Passport only when they linked the two. The plus starts a challenge with anyone in Arena, in any type. A guest signs in first and continues with the athlete they chose.
- The Leaderboard orders shown athletes by the percentage of their challenges they won: wins out of all their public challenges with a result, draws included. Equal percentages are ordered by the number of wins. Top counts every such result, Rising those of the last 30 days, and New lists the shown athletes who have none yet. Results the crowd decided and wins against an athlete who did not show up count. Private and waiting challenges and those without a result never count. Each row has DUEL.
- The Challenges view holds Fight card (who is live, then open challenges, then what is coming up), Mine (your own, newest first, each with its one next step and a count of those waiting for you), Results and the types. A guest sees all but Mine. Opening one of your own shows how it stands and what you can do next. A public poster shows the two athletes, what was agreed and, once it is over, who won and how that was decided; a score still waiting is never shown.

- Open challenges (owner decision, 27 December 2026): a challenge may be sent with no opponent yet. To **Anyone**, it stands on the fight card; athletes say **I'm in** and its owner chooses one. To **a friend**, it is a link that works for 7 days; the first to accept it is the opponent, after making an account if they have none. Its owner can take it down, a member can report it, and its place is shown to nobody else until there is an opponent.
- Sharing: challenges, live pages, results and lives send a picture and their link to WhatsApp, Facebook, X, Telegram or the phone's own list, or save the picture or copy the link. A solo live is words only, so it sends the link.
- Kick and Esports (owner decisions, 28 December 2026): Kick channels play inside HOOMA with Kick's own player. Esports is a sport and a challenge: instead of choosing a challenge the athlete answers "What game?", the game names the challenge, and the higher score wins.
- Solo live (owner decision, 27 December 2026): one athlete, 18 or older, adds a YouTube, Twitch or Kick link and a name and says what it is: training, lesson, advice, Jam Cypher or other. Anyone can watch under **Live**, which filters All, Challenges and Training; Train shows the same way in. No vote, no result, nothing on the Leaderboard. It ends when its athlete says so or after three hours. Three reports hide it. In a Jam Cypher members step into the circle and out again.
- Wherever a person's face or name stands in Arena, tapping it opens their Gladiator card.
- Train on the Arena page keeps its content, order and behaviour; only its look follows Arena.

At signup a member may choose "I'm an Athlete", pick sports and agree to save them privately. They then land on Arena, and their profile shows that they are an Athlete but not their sports.

---

# 16. Arena and the Athlete Passport

Arena is part of HOOMA and opens from the bottom bar; the Athletes page has no Arena tab (owner decision, 27 December 2026; ADR-097). It replaced the former Gamers product completely: no gaming page, address, message, notice or profile badge remains, and an old `/gamers` address is not found.

- Look (owner decision, 27 December 2026): the owner's Arena v8 design governs Challenges, Gladiators and Train. Those views keep a black canvas. Leaderboard uses the approved Phase 4 light and dark competition palettes; tabs, cards, chips, fields and sheets take the colours of the chosen theme. The Passport keeps its own picture and is not part of this.
- Arena opens on Leaderboard, followed by Challenges, Gladiators and Train. Leaderboard has Matches, Table, Players and Athletes. The top 20 Team standings use completed Referee Board results only, with three points for a win, one for a draw, goal difference and goals scored as tie-breakers, and shared ranks for ties. The Players list reads the same canonical Player Card HOOMA Score, in batches; Arena must not calculate its own scores. The Teams-owned seasonal statistics projection supplies both the public Team page and the Arena Table, using completed official Team Games and Tournament results. The Athletes view browses public profiles and sport labels without a football score or invented rank; Athlete Passport scoring is deferred until the owner establishes its rules. The existing public challenge win rate remains a separate statistic. The Challenges tab groups Individual, Teams and Live. Teams shows public Team Challenge summaries and tournament fixtures from their canonical domains, including official results where available. Teams can set or clear an ISO country in the existing create and edit forms. Fixture feeds accept a UTC calendar year, Team country and football format, applied before pagination. An eligible signed-in player or athlete opening or returning to the foreground earns one 100-point HOOMA Score outcome per UTC day. The same account gets one outcome across both transports. The outcome contributes to both the existing numerator and the outcome count. Fixture broadcasts are provider links shared by eligible managers, with playback in Arena Live. The Individual view holds the existing challenge views and the nine challenge types, each with its own address. Settings → Appearance is the single theme control for HOOMA, including Arena. Nothing in Arena is reached only by a small link. Back always goes one step up, and Gladiators goes back to Athletes.
- The Gladiator card is a card, not a page: the round Passport photo (or else the account photo) standing out above it, the nickname or name, and the sports.
- The Athlete Passport at `/arena/athletes/:username` is the one page about an athlete. It keeps the approved dark and red picture in every theme. In order: photo, name, sport and disciplines, "Open to opportunities" with the city, age, height and weight, Sporting profile, Performance, Highlights, About me and Additional details. Its tabs are Overview, Stats and Media.
- Sporting profile starts with SPORT, which shows every sport of the Passport. Club, level, disciplines and languages follow.
- Name, username and photo come from the account. The athlete chooses the Passport's sports, and may give a city and a country, in "Edit Passport"; no Arena membership is needed for any of it.
- Who can see it (owner decision, 27 December 2026): "Publish my Athlete Passport" and "Link it from my Gladiator card" are both off until the athlete switches them on. Publishing needs at least one sport; linking needs publishing. A published Passport is open to anyone, guests included, and is listed on the Athletes page. Switching publishing off removes it, pictures included, at once. Athletes who were shown in Arena before this change stay published and linked. A profile and a community member row link to a Passport only while it is published.
- The Passport is purely professional and offers no challenge itself (owner decision, 27 December 2026). Below it another athlete finds "Whistle", which opens the chat only when pressed, and, when the athlete linked a card they show in Arena, "Gladiator Card", which opens it with its DUEL and Whistle. On their own Passport the athlete has "Edit Passport" instead, and edits one part at a time.
- The birth date is optional and is only ever shown to the athlete. Age, and height and weight, are each shown only when the athlete switches them on.
- Age never restricts anything (Product Owner decision, 25 December 2026). An athlete whose birth date is under 18 sees a notice that others see what they show; nothing is hidden for them. No challenge asks for an age.
- Results the athlete typed are marked "Unverified". They are not Arena results and never rank anyone.
- A highlight is a title, a cover picture and a link to YouTube, Instagram, TikTok or Facebook, up to four. HOOMA stores no video.
- Leaving Arena removes the Gladiator card only; the Passport stays as it is.

---

# 17. Requests

Requests are the canonical HOOMA Help domain for **I need something / I need help**.

Approved requirements include:

- one canonical `HelpRequest` domain owned by Requests;
- root Request Type exactly `SPORT | COMMUNITY`;
- `SPORT` Requests reuse canonical `AthletesSport`; `COMMUNITY` Requests are a parallel root and must never fake a Sport;
- SPORT taxonomy follows Sport -> Category/Subcategory -> Specific Need; Community follows Community Category -> Specific Need;
- governed `Other` Needs may allow validated per-Request `customNeed`; user text never creates a global taxonomy row;
- canonical Request taxonomy roots remain exactly `SPORT | COMMUNITY`; standalone Requests presents `All Requests | Sport | Community` and defaults to All Requests, meaning no `requestType` filter; All Requests is a presentation/query state, not a third taxonomy root;
- discovery provides real server-side text search, quick taxonomy rails and advanced filters; search/filtering must execute before cursor pagination rather than filtering a fetched page in React;
- advanced filters may include category, specific Need, city, Houma and canonical Request status where the backend query supports them;
- readable mobile cards use normal body sizes and vertical scrolling rather than compressing content; important descriptive/body text uses `#F7F7F7`;
- displayed Request cards support accessible inline expansion for fuller Request information while `/requests/:requestId` remains the canonical deep-link/full-management route;
- optional Request media remains Requests-owned metadata plus shared object-storage bytes; feed delivery must avoid eager per-card media-request storms;
- create flow preserves `Publish as`, audience, taxonomy, location privacy, optional media, timing and conditional product fields rather than dropping canonical fields for visual simplicity;
- standalone `/requests/new` and legacy `/requests/new?surface=PLAY` both use the general form, with a choice of `SPORT` or `COMMUNITY`, sign-in continuation to `/requests/new` and success navigation to `/requests`. `/requests/new?surface=ATHLETES` continues to require `SPORT` and offers the non-Football sports returned by the canonical ATHLETES taxonomy. Sign-in and success navigation preserve the Athletes context;
- an optional precise `fullAddress` may be submitted and persisted, but public/member Request read DTOs must not expose it until an explicit viewer policy authorizes precise-location readback;
- current lifecycle statuses are `OPEN | IN_PROGRESS | FULFILLED | CANCELLED | EXPIRED`;
- Request coordination uses one private `HelpRequestResponse` per responder with `PENDING | ACCEPTED | DECLINED | WITHDRAWN`; it is not a public comment/chat thread;
- accepting a canonical response moves an OPEN Request into `IN_PROGRESS`; managers may accept/decline responses and later fulfill/cancel according to service policy;
- requester/responder identity presentation comes from canonical Identity readers rather than copied profile fields;
- standalone Requests (`/requests`) is the general request discovery and creation hub. Legacy `/athletes?tab=requests` redirects there. Both legacy `surface` creation links open the full standalone form. The legacy `surface=ATHLETES` and `surface=PLAY` API contracts remain available for compatibility;
- server-side authorization and audience visibility remain authoritative for every Request read/write.

Requests remains Requests-owned. Donations is implemented in its own API, persistence, media, claim lifecycle, Worker expiry/cleanup and frontend modules as specified in §19A. FundMe is implemented as an independent Fundraising domain with its own contracts, persistence, API, media lifecycle and frontend routes. Neither domain reuses Requests persistence. Release claims require each domain's migrations, application checks and integration suite to pass.

---

# 18. Ride

Ride supports community transport coordination.

Approved requirements include:

- ride offer;
- ride request;
- matching;
- Matchday Ride and Anywhere Ride contexts in one Ride domain;
- advertised FREE/CASH Ride compensation terms;
- privacy-safe public projection;
- member/private detail;
- exact location protected from random public browsing;
- live tracking OFF by default;
- tracking, if introduced, explicit and privacy-scoped;
- ratings only when implemented as a complete lifecycle;
- future Payments integration only through explicit Payments-owned execution;
- shared Whistle only through a valid Ride relationship/context.

Phone numbers (owner decision, 24 December 2026):

- offering a Ride or answering a request needs a finished Driver Card (vehicle, agreement and the six registration photos);
- on the Driver Card form photos and details are both open from the start; only creating the card asks for everything (owner decision, 27 December 2026). A new driver can fill in a whole drive offer, and is asked for the Driver Card when they publish, with `Create account` and `Home`;
- the Driver Card needs a phone number the driver types on the registration form (owner decision, 25 December 2026); accepted passengers see it. Once WhatsApp verification is configured the driver also confirms a number once, on the Driver Card, not before each Ride, and the confirmed number is the one shown; passengers may verify;
- showing the Driver Card is one choice on the same form (owner decision, 25 December 2026): it puts the card on the driver's profile and shows it to accepted passengers. Signed-in members see the selfie, front car photo, vehicle and full plate; signed-out visitors see no plate and only photos App Admin approved. The phone number is never on the card. A driver who agreed to an earlier version agrees again before the card is on the Passport, and a new Ride Offer starts with the saved vehicle so the card follows the Ride;
- verification is free for HOOMA: the member sends HOOMA a one-time code over WhatsApp;
- after verifying, the member sees "HOOMA VERIFIED"; HOOMA's own number is not written in the app;
- once a Ride is accepted the passenger sees the driver's number, and the driver sees the passenger's only if the passenger shares it;
- only an accepted passenger sees the driver's number; a driver cannot publish it;
- a cancelled or expired Ride, or one more than a day past departure, shows no numbers;
- the number is not enforced until the WhatsApp settings are configured; the Driver Card always is.

Ride is explicitly authorized for a durable Rides-owned domain, persistence, API and frontend vertical slice. Ride has exactly one canonical domain: Matchday Ride and Anywhere Ride are user-facing contexts over the same Ride offers, requests, participation, meeting-point, waypoint and vehicle-photo model. The canonical context values are `MATCHDAY` and `GENERAL`; user-facing `GENERAL` wording is Anywhere Ride.

Ride compensation terms are advertised Ride terms only. A Ride can be advertised as `FREE` or `CASH`. Driver offers can advertise `FREE` or `CASH` with an integer minor-unit amount, ISO currency and basis such as per-seat or total. Passenger requests can advertise no cash offer (`FREE`) or a `CASH` offer with integer minor-unit amount and ISO currency. Human-entered Ride cash amounts must convert to integer minor units through a shared supported-currency exponent source; the current supported cash currency list is `TND`, `EUR` and `USD`, and `TND` uses three decimal minor-unit precision. Ride compensation terms must not create payment intents, checkout, settlement, wallet, card, provider callback, paid-status or payment-received state. Payment execution belongs to the separately governed Payments domain if implemented.

A Ride destination must use exactly one destination strategy: an owning Event reference, a canonical Place reference, or a Ride-owned custom destination label. Event and Place presentation must be read from their owning domains through narrow reference readers and must not be duplicated into Ride as canonical Event or Place truth.

Ride request and offer forms preserve their existing control layout. Secondary location actions and
Shortcut direction, role and compensation choices use paired shared palette colors, including selected,
keyboard-focus and Light states.

Ride frontend starts at `/rides`, with Ride-owned child routes for creating Ride Requests and browsing/creating/detailing Ride Offers. Opening Ride must not load Requests, FundMe or Payments behavior, and Ride request/offer actions must use the Rides API rather than fake frontend-only matching or booking state.

**Drive homepage (approved target).** The Ride gateway at `/rides` is presented to users as Drive. It is the single existing Ride homepage, not a second Ride product. Its five shortcut containers are predefined entry points into the two canonical creation workflows (Ride Offer and Ride Request) and the existing Ride discovery and management surfaces. A shortcut adds only predefined choices, guidance, destination restrictions, defaults or limited validation differences. A shortcut must not introduce its own form, API endpoint, service, controller or database model.

- The page has no top bar or bottom navigation, and starts with its own head: a small back arrow, the question "Where are you going?" and My Rides beside it, one "Where to?" entry into the ordinary request form, then the member's own past routes in one row that scrolls sideways, most recent first. Choosing a past route opens the ordinary form with its origin and destination filled in; time, seats and terms start fresh, Pick Me Up still asks for the current position, and nothing is created until the form is sent. The live accepted Ride is in My Rides, not on this page. There is no separate Browse Offers button: "View all" beside the feed tabs opens the full list.
- My Rides has one row of five sections, Active Rides, My Offers, My Requests, My Responses and My Trips, with Active Rides selected first. The row scrolls sideways when it does not fit.
- Each shortcut container shows one outline icon of about 26 CSS px, with the same structure, neutral title and smaller description. Icon colours use palette roles so every appearance mode keeps its own pair: Match Day Ride stadium in gold, HOOMA Places pin in info, and Pick Me Up GPS target in gold; Share a Seat uses the car in accent and Request a Ride the raised hand in violet. Only Match Day Ride carries illustrated artwork, a football on a lit pitch, which stays dark in every appearance mode.
- Shortcut grid: Match Day Ride (pitches and stadiums) spans the full width; then Share a Seat (the ordinary driver offer, "I'm driving") beside Request a Ride (the ordinary request form, "I need a seat"); then HOOMA Places (HOOMA destinations) beside Pick Me Up (current GPS pickup). Share a Seat and Request a Ride carry the page's scoped context. No other shortcut is shown. On My Way is retired because it duplicated Share a Seat; a driver with an already-planned journey uses Share a Seat.
- Below the shortcuts, the HOOMA RIDE road banner, then one tab row: "Leaving soon" (the default) and "Looking for a seat". Each shows its next public offer or request as one card, is read only when its tab is chosen, and says so when it is empty. "View all" opens the full list of the chosen tab.
- Per-shortcut rules, enforced by the canonical backend where a restriction applies. Match Day Ride is a request shortcut on the existing `MATCHDAY` request form with two direction choices, "To The Game" and "Off The Game". To The Game restricts the destination to one of three choices: "HOOMA Pitches", an approved registered football pitch selected from the existing public pitch list; a published Watch football Event; or "Stadium", the existing destination address input with the integrated map picker and coordinate confirmation. Pickup keeps the existing general mechanics. Off The Game restricts the pickup to three choices: a HOOMA pitch from the pitch list, a published Watch football Event, or a Stadium location through the existing pickup address and map picker. It keeps the ordinary destination mechanics. For a Stadium the passenger may also name the match, "Team A vs Team B". It is optional, never blocks the request, and is shown to the driver to make the ride easier to find (owner decision, 26 Dec 2026). A Stadium location is accepted from manual selection in this initial version without claiming verified professional-stadium eligibility; a stadium catalogue is deferred. The shortcut reuses the Ride destination and pickup fields, the approved-place selector and the existing Ride forms, and adds no separate form, stadium database or transportation engine. HOOMA Places is a request shortcut with two direction choices, "Ride To HOOMA Places" and "Pick Up From HOOMA Places". Ride To offers one destination choice of an approved HOOMA place from the existing public place list or a published Event, through a two-option switch with no separate type selector. Pick Up From replaces the free pickup area and private map picker with the same choice: an approved place, whose name, address and map point are used, or a published Event. Only approved places with a map point are offered. Pick Me Up is a request whose pickup is the requester's current device location: it has no address search, map picker or other pickup choice, and the position is stored only after the requester confirms it. Reverse geocoding is not required. Request a Ride otherwise follows the existing general request rules. Share a Seat is the existing driver offer and retains its context. Pick Me Up is a request that requires the current device location as its pickup. Its stored point is preserved on unrelated edits and is replaced only by a fresh, explicitly confirmed acquisition. The server cannot prove GPS provenance from coordinates; it enforces only the shape of the point.
- Anywhere Ride is not a separate homepage card, and the generic Request a Ride and Split Gas cards are removed. General transportation remains reachable through the Ride Requests section, the Request a Ride shortcut and `/rides/request?context=GENERAL`, and through the Share a Seat form. Both default to the `GENERAL` context and show no Matchday/Anywhere selector.
- Both sections stay below the shortcut grid, and the offer keeps its visibility and refresh behavior.
- Phone layout: the shortcut grid keeps its one and two card rows at every supported phone width, 320, 360, 375, 390, 393, 412 and 430 CSS px. Labels and descriptions wrap without horizontal overflow. The grid never collapses to one column. The grid uses the existing shell, typography and appearance tokens in all six appearance modes and does not hardcode any single mode's colors.
- Unfinished shortcuts are presentation-only and non-interactive. They keep the same card structure and icon colour, never link to placeholder routes, and show no visible development-status label or hover treatment. Their unavailable status is announced to assistive technology.
- One card style: every Ride page and subpage uses the My Rides card. Lists, forms and pages have no outer box around their cards, and a section inside a card is divided by a line, not a second box. The global `.panel` treatment is not used on Ride pages.
- Location interaction (approved target; the shared "Address or approved place" field with its integrated MAP action and the picker's current-location option already exist in the Ride frontend, so inspect current source before extending): destination and pickup selection use one input with an integrated MAP action that searches the existing text, and pickup method selection (address, map, current location) is unified. Choosing a point on the map is a location acquisition method, not a new destination type. The exact private pickup point stays separate from the coarse public pickup area, and address lookup, map pin, GPS and coordinate confirmation remain independent.

Before public release, unfinished shortcuts must not be presented as working features or as available entry points. The current non-interactive presentation is accepted for the development candidate only.

**Current implementation status.** The Drive homepage arrangement, five-card grid, page head, feeds, compact shortcut icon treatment, two-column phone layout and Ride wrapper treatment are implemented in the Ride frontend. Match Day Ride, Share a Seat, Request a Ride, HOOMA Places and Pick Me Up link to their existing Ride workflows. Match Day Ride opens the existing `MATCHDAY` request form with the To The Game / Off The Game choice. The journey direction is persisted as `matchDayLeg` (`TO_GAME` or `OFF_GAME`) on the Ride record, is set only at creation and cannot be changed or removed afterwards. The canonical backend enforces both restrictions: a To The Game destination must be a published Watch football Event, an approved registered HOOMA pitch (verified through a narrow Pitch-owned eligibility port), or a Stadium with confirmed map coordinates; an Off The Game pickup must be an approved registered HOOMA pitch, a published Watch football Event, or a Stadium with confirmed map coordinates. A pitch or Event pickup is stored as a canonical reference and re-validated whenever the journey is edited, failing closed if it is no longer eligible. The request form offers published Watch football events as To The Game destinations and as Off The Game pickups, through the shared Event selector. Ordinary GENERAL rides offer no Event destination; a stored Event destination stays visible when edited. Stadium choices are accepted only with confirmed coordinates and carry no verified professional-stadium eligibility. The Product Owner has made the generic Matchday/Anywhere Ride-type selector obsolete: no create form shows it, and a scoped or shortcut link's stored context is preserved. Only a new Share a Seat form offers exactly Free, Split Gas and Cash Offer; the edit form keeps Free ride and Charge cash. Split Gas is a form-only creation preset over the existing CASH and TOTAL terms: entering it keeps the currency, sets the TOTAL basis and clears the amount, so an explicit total must be entered before any write; re-selecting it changes nothing; leaving it for Cash Offer keeps the TOTAL basis until the user changes it; Free clears the amount and submits only FREE. A saved cash offer always reopens as Charge cash with its exact amount, currency and basis, and no subtype is stored or inferred from TOTAL. The Split Gas shortcut, Ride Offer Services and On My Way are retired: their old links open the ordinary Share a Seat or request form in the `GENERAL` context, with no role switch and no retired copy. They create no fuel calculation, payment or separate workflow. HOOMA Places uses the existing Ride request form and persists its endpoint as `endpointPolicy`: `HOOMA_PLACE_DESTINATION` for Ride To and `HOOMA_PLACE_PICKUP` for Pick Up From, with the direction fixed on edit. Its destination is validated by the canonical backend as an approved, unarchived Place. Its pickup is stored as a canonical approved-Place or Event reference, which the backend resolves to that Place's or Event venue's map point. Pick Me Up opens the existing Ride request form with its current-location shortcut and persists the restriction as `endpointPolicy` `CURRENT_LOCATION_PICKUP`. The pickup is read from the device's current position with a fresh fix; denied permission, timeout and an unavailable position each show their own message. On a new request, every "use my current location" action discards any previously confirmed or pending point. On an edit, the stored point is kept until a fresh fix is explicitly confirmed. Every acquisition requests a fresh fix without a cached position and blocks submission until that fix is confirmed. A denied, timed-out or unavailable acquisition leaves the pickup empty and never reuses an earlier point; callbacks from superseded or abandoned attempts are ignored. The position is stored only after explicit confirmation, as the same private point a manual pickup uses, and no other pickup choice is offered. Match Day Ride creation and editing of a persisted journey leg keep the `MATCHDAY` context with no context selector; the stored direction is shown read-only. Every Ride address (origin, pickup, destination, stadium and each stop) is one box with a MAP action. Typing lists approved HOOMA places, which keep their canonical references, and matching addresses; MAP opens the map with its search in the same box, where a tap, a result or the current position applies at once. Match Day Ride, HOOMA Places and Pick Me Up Requests are matched through one shared driver-response flow: a signed-in eligible driver offers a lift from the existing Request detail and sees their saved pending, accepted or declined outcome; the Request owner sees the responses and accepts or declines, where accepting selects exactly one driver, closes the other pending responses and matches the Request. Status-only Mark matched is not offered for these Requests; ordinary Requests keep it. My Rides shows the driver's response outcome separately from the Request's current state, so an accepted response on an expired Request is not shown as active. Exact pickup details stay private from responding drivers.

Ride participation starts as a passenger request for seats on a Ride Offer. The Ride Offer driver/owner accepts or rejects participation requests, accepted seats count against offer capacity, and the driver cannot join their own offer as a passenger. Offer status is `OPEN | FULL | DEPARTED | COMPLETED | CANCELLED | EXPIRED`; only an explicit driver action establishes `DEPARTED` or `COMPLETED`. `departureAt` is the advertisement and participation cutoff: query-side reads remove due `OPEN`/`FULL` Offers immediately, and the existing Worker durably expires them, except an Offer that still has an accepted seat: it stays open for the accepted pair, and the driver may then confirm departure, complete or cancel it, until one of those happens. Passing the scheduled time never implies actual departure or completion. Request status is `OPEN | MATCHED | COMPLETED | CANCELLED | EXPIRED`; requester confirmation establishes `MATCHED` or `COMPLETED`, and `MATCHED` is not successful completion. `expiresAt` filters Request discovery immediately and the Worker persists due expiry. Inactive records remain in authorized My Rides history; lifecycle closure removes them from active discovery and does not physically delete Ride or dependent records. Cancellation/expiry closes pending and accepted participations, departure closes pending requests, and completion completes accepted participations while closing pending requests atomically. Terminal participation records remain intact.

Ride origin, pickup and meeting locations use the shared geographic selector with optional authenticated address search through an OpenStreetMap-compatible Nominatim endpoint. Search runs automatically after a typing pause (owner decision, 23 Dec 2026), and Enter or Search still work; Ride uses a shared Redis request queue at a minimum 1.1-second interval and caches normalized query results by hash for 24 hours. Because every surface waits in that one queue, each member has one shared allowance for address search and reverse lookup (`API_RATE_LIMIT_LOCATION_MAX_REQUESTS`, 30 per minute by default). `RIDE_NOMINATIM_BASE_URL` selects the compatible endpoint without a code change. Search requests identify HOOMA, and Ride request logging must not record address queries or coordinates. MapLibre/OpenStreetMap tiles render interactive maps; map clicks, marker dragging, map-center selection and browser GPS do not require geocoding, and a point picked for a Ride destination or Request pickup is named by reverse lookup (owner decision, 23 Dec 2026). A Request has one pickup field, separate from the destination, entered like an address: typed, chosen from approved HOOMA places or picked on the map. Typed text is the public pickup area as written; for a chosen place or point the exact spot is stored privately and only its town or HOOMA is public, and the passenger types the area if none is known. Global Maps V4 (ADR-079, target, not yet implemented for private Ride selectors) may add an explicit, authenticated, no-store, cache-bypassing reverse resolution; it must never invent an address, must not log addresses or coordinates, and must leave an explicit valid manual fallback. Exact pickup privacy is unchanged by that target. The custom destination search starts with the entered address; private descriptions never prefill search. Selecting a search result adopts its label and coordinates together. A changed point resolves a fresh readable label; keep separate user instructions, and allow a valid explicit manual label when resolution is unavailable. A selection is saved as a readable label and complete coordinate pair; cancellation or failed/stale search cannot replace the last confirmed value. Search and GPS remain usable when MapLibre initialization fails. Descriptions are user-entered location text, not verified addresses, and retain existing field-length limits. Legacy text-only values remain valid. Public Offer origin and Request pickup labels are coarse area descriptions. Exact Offer origin is readable only by its driver and accepted passengers while the Offer is active, including actual `DEPARTED` status until completion; after closure only the driver retains access. Exact Request pickup remains requester-only except the explicit live selected-driver consent read defined below. A confirmed custom destination may be shown only through the authorized single-Request destination projection defined in §11; it is not a private pickup. Exact private values never enter public or Community projections, public maps or shared caches. A driver may create/update a meeting point for an accepted participation only while the Offer is `OPEN`/`FULL` and before departure cutoff. The driver and that accepted passenger may read it while the participation remains accepted and the Offer is eligible or actually departed. Offer closure or participation status change revokes meeting-point access, including through historical detail.

After the driver accepts a passenger, the driver (on the Offer page) and that passenger (from My Rides, which links to the Offer) see a private coordination card for that seat. It reuses the existing private Whistle conversation, one per accepted participation, visible only to the driver and that passenger. It stays available through pickup time until the driver completes or cancels the Ride, and ends when the seat is cancelled or removed; new bookings still close at pickup time. A card or chat failure never reports the acceptance as failed. Exact pickup coordinates are not disclosed by the card, and it adds no map, ETA or arrival control.

Share a Seat and Pick Me Up share one private Ride Coordination Card (header and status, pickup or requested time, the counterpart where known, the authorized meeting-point state, the existing private Whistle, and the lifecycle actions the participant already has). On a driver-selection Request (Pick Me Up, Match Day, HOOMA Places), once the owner accepts a driver, the owner and that selected driver see the card until the owner fulfils or cancels the Request; the selected driver reopens it from My Rides. A Request with a selected driver is not expired automatically at its original expiry, and the owner can still Fulfill or Cancel it afterwards; every other Request keeps its existing expiry, and expiry never reopens discovery or further acceptance. The card has a reserved route section for road distance, driving time, ETA and View journey that the shared Global Maps layer fills; it shows nothing until genuine, authorized routing data exists, and a location that is not shared is a different state from routing being unavailable. Once the owner has shared the pickup, the selected driver may request a driving route from their own current position to it: Ride authorizes it with the same live share, the driver's position is never stored or logged, the route is released only if that share is still live when the provider answers, every other caller receives the same not-found as for an unshared pickup, and the pickup is drawn on the street map. The driver of an Offer can also ask for a planned route from their own saved origin to the Offer's public destination (owner only, no coordinates from the client): its arrival time is based on the Offer's own scheduled departure while that is still ahead, otherwise on the time of calculation, never on an invented start time; ended Offers have no route and nothing is shown without a configured routing provider. On an Offer, the driver and the accepted passenger of a live participation can each ask for a driving route from their own current position to that participation's agreed meeting point (scoped to that one participation, ended by cancellation, completion or a changed meeting point); the meeting point exists only because the driver saved it for that passenger, and no other passenger of the Offer can reach it. The selected driver sees the Request's saved private pickup only after the owner explicitly chooses to share it from this card ("Share my pickup with this driver") and only while the selection is live; accepting a driver never shares it, the owner can stop sharing at any time, and changing the saved pickup, cancelling, fulfilling or expiring the Request ends the share (the owner must share a new pickup again). The pickup is never shown to other drivers, other viewers, public or Community reads, lists, notifications or the Whistle, and the driver's card says plainly when it has not been shared. The pickup renders with the existing private meeting-point map component. Private Ride maps show the same public street tiles as every other map (owner decision, 23 Dec 2026). No automatic location sharing or Whistle retention change is added.

Public Offer discovery includes only open offers before their scheduled departure, excluding full offers before pagination without removing participant access. Public Offer and Request discovery provide cursor pagination; all three My Rides collections paginate independently. `/rides/request` remains Request creation, `/rides/requests` is Request discovery, and `/rides/requests/:requestId` is authorized detail. Community Request detail requires active membership and current audience authorization. Owners and participating passengers retain read-only historical Offer details without reopening public access or private meeting-point access. Static maps prefer confirmed destination coordinates; schematic/unavailable previews are labeled and map responses revalidate after destination or lifecycle changes.

`Plan a Trip With Me` on a driver's Passport opens the Ride request form for that driver alone. Only the requester and that driver can read the request, it is in no public or HOOMA list, the driver gets a notice, and no other driver can answer. The driver is fixed once the request is sent, and one who does not show a finished Driver Card cannot be asked.

RideRequest audience choices are `Everyone`, `One of my HOOMAs`, `Selected communities`, and `All my HOOMAs`. `Selected communities` saves only the checked active HOOMA and Athletes memberships. `Everyone` is globally discoverable through normal Ride request discovery and has no Community targets. `One of my HOOMAs` requires the requester to choose exactly one active Community membership. `All my HOOMAs` is resolved by the server at create/update time into the requester's current active Community memberships; it is never persisted as an `ALL_MY_HOOMAS` flag and future joins do not expand existing requests. Community-scoped RideRequests are private to active members, excluded from public Ride discovery and public exact-ID detail, and appear in the selected Community page's HOOMA NOW only while the canonical request is `OPEN`, unexpired, explicitly targeted, and the requester remains an active member of that Community. My Rides remains the owner management surface. The audience is one labelled `Share with` select; its writable choices and the visibility rules above are unchanged. A saved Community audience is shown as retained and is never replaced by Everyone or the current membership list; a note-only edit sends no audience; while memberships are loading or cannot be read, community choices cannot be newly selected and a community audience is blocked from saving, never replaced by Everyone or another HOOMA; an ineligible chosen HOOMA is cleared and not substituted.

Ride vehicle media is Ride-owned metadata plus object-storage bytes. Binary photo bytes, base64 data and object-storage credentials must not be stored in PostgreSQL, logs, outbox payloads or generic JSON blobs. Until a separately authorized generic Media domain exists, Ride vehicle-photo metadata belongs to a single-purpose Rides-owned model and object keys use a Ride-owned namespace.

Ride vehicle photos have one current photo per Offer and can be selected, previewed, replaced or removed. Creation accepts an optional photo before submission and associates it with the resulting Offer ID. Offer creation is single-submit; a photo-upload failure preserves the created Offer and allows retry against that same ID. Upload/removal immediately refreshes the displayed image and Offer metadata. Owner-authorized uploads up to 5 MiB must pass actual JPEG/PNG/WebP format verification, declared-MIME consistency, full decoding of all retained frames and the shared 40-megapixel decoded-pixel limit before object storage or metadata adoption. Validation preserves submitted bytes and existing cleanup behavior; rejected replacement input retains the previous photo.

The Driver Card is a HOOMA member card styled like a licence and marked "not a driving license": the selfie and front car photo taken at registration (or App Admin's copy of them when there is one), name, vehicle, plate, completed rides, returning passengers and completion rate (a dash when unknown). Completion rate is completed rides against those plus rides the driver cancelled after accepting a passenger. Layout follows the owner's approved picture. It says "Verified Driver" only when the finished card may be shown, HOOMA approved the face and a car picture, and the number is confirmed.

The six private Driver Card registration photos are distinct from the optional default vehicle and Offer photos. In Driver Card registration, take each required photo with the device camera; prefer the front camera for the face and the rear camera for the vehicle and plate when supported. Show a preview with Retake and Save before uploading through the existing private registration path. If direct capture is blocked or unavailable, explain how to continue in a supported phone browser instead of offering photo-library selection. The camera stops when the session ends. A failed replacement keeps the existing saved photo. This interaction is not proof of authenticity and does not change Ride's media, authorization or disclosure rules.

Accepted Ride vehicle-photo uploads commit a delayed reconciliation intent containing the exact planned `ride-offer-vehicles/{offerId}/{photoId}` key before object storage writes. Metadata adoption consumes that pending intent in the same transaction as the one-photo transition and queues any replaced object for immediate cleanup in that transaction; deletion likewise queues cleanup atomically with metadata removal. The Ride Worker accepts only the exact key shape and matching Ride/photo identity, preserves any currently referenced object, and delegates retries and terminal failure state to the existing Outbox engine. No photo bytes or credentials enter Outbox payloads.

Current Ride Whistle authorization is implemented through the shared Whistle engine and the Ride domain's server-side read/post authorization. This does not create a Ride chat/message table or a second messaging system.

---

# 19. FundMe

FundMe is the canonical Fundraising-owned HOOMA Help domain for **I need financial support for a campaign/project/community purpose**.

Approved target requirements include:

- real fundraiser feed, search, filters, empty state, create flow, detail, supporter presentation, updates and lifecycle;
- Fundraising-owned persistence such as `Fundraiser`, `FundraiserContribution`, `FundraiserUpdate`, `FundraiserBudgetItem`, `FundraiserMedia` and network-aware `FundraiserCryptoDestination`; exact fields/migrations belong to Fundraising when that domain is implemented;
- bounded Fundraising-owned categories such as Equipment/Gear, Infrastructure, Events, Travel and Other; do not force fundraiser categories into Request taxonomy;
- campaign goal/currency stored in integer minor units, optional deadline, organizer/publisher context and audience;
- one primary campaign cover image initially, using shared object storage through Fundraising-owned media metadata/authorization;
- support methods for this FundMe implementation are **Cash and Crypto only**;
- no credit/debit-card rail, Stripe-style checkout, Visa/Mastercard/Amex flow or fake payment-success state;
- Cash contributions are coordination/accounting records and affect progress only after authorized confirmation;
- Crypto contributions use public receiving destinations that include network, token code and wallet address (plus optional memo/tag where required); HOOMA never stores seed phrases/private keys/wallet passwords;
- only `CONFIRMED` contributions affect raised amount/progress; progress is derived from confirmed contributions rather than an independently editable raised-total column;
- contribution creation is idempotent and correction/void history is auditable;
- public supporter visibility may be PUBLIC or ANONYMOUS while canonical internal actor identity remains available where needed for authorization/audit;
- campaign updates are organizer-authored records, not public threaded comments;
- manager authority follows the same live publisher/community/team/Athletes facts used by the shared Help access boundary; no generic ownerType/ownerId persistence.

FundMe is implemented as the independent Fundraising-owned domain at `/requests/fundme` with campaign detail routes beneath it. The current vertical slice includes campaign discovery and creation, publisher/audience authorization, Cash/Crypto contribution intents, organizer confirmation/void audit history, confirmed-only derived totals, campaign updates, one managed cover image, and deadline expiry. It does not execute or hold payments. Budget-item planning remains future scope; no `FundraiserBudgetItem` model is implemented.

## 19A. Donations

Donations is the canonical Donations-owned HOOMA Help domain for **I have a physical item to give away for free**.

Approved target requirements include:

- Donations visually mirrors Requests for discovery: `Sport | Community`, real search, quick taxonomy rail, advanced filters, readable feed cards and accessible detail/expansion patterns;
- Sport is the default only when no stronger incoming context exists;
- Donations remains physical-item giving only in this implementation; money support belongs to FundMe and a separate service marketplace is not created;
- canonical persistence is independent from Requests and is expected to use `DonationOffer`, `DonationClaim` and plural `DonationImage` metadata;
- Sport Donations reuse canonical `AthletesSport` and governed PRODUCT taxonomy; Community Donations use governed Community physical-product categories/Needs and never copy non-item Request concepts such as Coach, Advice or Training Partner;
- offer fields include title, description, quantity, optional size/label, actual item condition, audience/publisher context, privacy-safe location and optional exact pickup data protected by backend policy;
- item condition is actual offer condition (for example NEW/LIKE_NEW/GOOD/FAIR), not Request preference values such as ANY/NEW_ONLY/USED_OK;
- up to **four** Donation photos are supported; the server enforces the limit and the first ordered image may be used as the primary feed image;
- claims are private coordination records with requested quantity/message and lifecycle `PENDING | ACCEPTED | DECLINED | WITHDRAWN | FULFILLED`; there is no public comment thread;
- accepted/fulfilled claim quantity reserves stock; available quantity is derived transactionally and concurrent accepts must never over-reserve;
- accepted handoffs may still be fulfilled after an offer expires; expiry blocks new claims but does not erase a legitimate accepted handoff;
- exact pickup/full-address data is never public and is revealed only to authorized manager/donor and accepted claimant where the product requires it;
- Donation detail may show other visible active offers from the same donor without creating another domain/table;
- Donations does not use HOOMA tokens. `houma` continues to mean the neighborhood/location field.

Donations owns a separate `DonationOffer`, `DonationClaim` and `DonationImage` model set, API routes, media lifecycle and application service; it does not reuse Requests persistence. Its active frontend supports taxonomy-backed free-item offers, search and type/sport/city filters, detail, private claims and claim management. Exact pickup address stays out of offer DTOs and is returned only through the authorized pickup endpoint. Claim acceptance reserves quantity under a transaction-held offer-row lock. Photo storage uses master-only `PHOTO_STANDARD` processing, `DONATION_PHOTO` keys and the Donations cleanup outbox handler. FundMe is a separate Fundraising domain; Payments is not part of Donations.

---

# 20. Payments

The independent Payments domain remains separately governed for product contexts that explicitly invoke payment execution. Its historical initial rails are `CASH | TELEGRAM_STARS` unless a later explicit Payments decision changes them. No credit-card rail is introduced by implication, and domain terms such as Ride/Pitch advertised cash terms remain domain-owned until Payments is explicitly integrated.

FundMe does **not** use the Payments domain for an in-app card/provider checkout. Its target contribution coordination is Fundraising-owned Cash and Crypto accounting; that product direction does not make Crypto a Payments rail and does not authorize a card/provider checkout.

## 20.1 Cash

Cash support requires real obligation/payment state, authorized confirmation, idempotency, cancellation/void rules and reconciliation evidence appropriate to the owning context.

## 20.2 Telegram Stars

Telegram Stars requires provider-valid invoice/pre-checkout/successful-payment handling, idempotent durable state, retry-safe update processing and refund/fulfillment behavior where supported.

## 20.3 Replaceable bot configuration

These are environment-only:

```text
TELEGRAM_BOT_TOKEN
TELEGRAM_BOT_USERNAME
TELEGRAM_BOT_ID
MINI_APP_URL
```

Changing the bot later must not require source rewrites.

---

# 21. Whistle

There is exactly **one shared Whistle engine**.

Whistle is a transient football/community signal mechanic, not a permanent social feed or generic chat system.

## 21.1 Content limit

Maximum:

```text
33 Unicode grapheme clusters
```

The server-authoritative validation must use grapheme clusters rather than byte count or naive UTF-16 `.length`.

## 21.2 Global daily quota

Maximum:

```text
11 total Whistles per user per UTC calendar day
```

The quota is global across every enabled Whistle context, not 11 per Team/Event/Community.

Quota enforcement must be concurrency-safe.

## 21.3 Storage invariant

Whistle body:

- Redis only;
- never PostgreSQL;
- never AuditLog;
- never analytics payloads;
- never URLs/query strings;
- never durable notification records;
- never Outbox payloads;
- never application logs.

PostgreSQL stores metadata/quota/context/expiry information only.

## 21.4 UTC daily reset and direct visibility

Whistle operates in one UTC-day session:

```text
00:00:00 UTC -> next 00:00:00 UTC
```

Requirements:

- every Whistle expires at the next UTC midnight regardless of when during the day it was created;
- a Whistle created shortly before midnight does not receive an additional rolling 24-hour lifetime;
- the user's daily usage resets to zero at `00:00 UTC` and the next UTC day begins with all 11 sends available;
- unused sends never carry over into the next UTC day;
- previous-day Whistle bodies expire from Redis at the UTC reset and cannot be read afterward;
- expired PostgreSQL metadata is deleted by the Whistle cleanup path and must never become permanent Whistle history;
- product visibility and quota reset are effective at midnight even if physical PostgreSQL cleanup is triggered by the next Whistle list/send operation;
- after context authorization, Whistle bodies are shown directly in the authorized feed;
- there is no Reveal action, per-viewer reveal window, seen key or ability to restart a viewing timer.

- HOOMA-G sends one approved football preset through the existing Whistle path, without sending or clearing a typed draft. It uses the same allowance, authorization and expiry as plain text. The picker closes on a confirmed send. Viewers see the preset quote in their app language; older clients see the plain English fallback, and typed text is unchanged.

## 21.5 Context authorization

A Whistle is accessible only through its approved server-side authorization contract.

Context identifiers may include:

```text
COMMUNITY | EVENT | ATHLETES | TEAM | RIDE | ULTRAS | USER_DIRECT
```

The existence of an enum/context name does **not** mean the context is enabled.

Each context becomes usable only when its owning domain or direct-pair contract provides explicit authorization/lifecycle rules.

Current enabled contexts are:

- `COMMUNITY` for active HOOMA Community members;
- `EVENT` through the existing Event member-content authorization boundary;
- `ATHLETES` through active Athletes member-content authorization;
- `RIDE` through Ride-owned server-side read/post authorization for the valid Ride relationship/context;
- `USER_DIRECT` between two distinct authenticated canonical HOOMA Users through dedicated `/api/v1/whistles/users/:username` routes.

For `USER_DIRECT`:

- the caller is always the authenticated canonical User from the request auth context;
- the target username is normalized and resolved server-side to the target canonical User;
- self-Whistle is forbidden;
- the durable pair identity is the deterministic unordered pair of the two canonical User IDs;
- the client never supplies `senderUserId`, `targetUserId`, `contextId`, `pairKey`, or `contextType` for pair construction;
- `USER_DIRECT` is not accepted by the generic `/contexts/:contextType/:contextId` route;
- changing a public username does not change an already-derived canonical User pair identity;
- no DirectMessage, Conversation, inbox, pair, or parallel Whistle-body table is created for this capability.

`TEAM` and `ULTRAS` remain closed until their own authorization slices are deliberately implemented.

## 21.6 Notifications

Product Owner decision (10 December 2026): all existing notification types are essential and remain enabled. Inbox category filters organize displayed notices. Optional-delivery preferences, notification-disable switches and preference tables are not authorized at this stage.

Teams challenge creation notifies current challenged-Team holders of RESPOND_TO_CHALLENGE; acceptance and decline notify current challenger-Team holders of CREATE_CHALLENGE. Teams membership removal notifies only the removed player. Authors never receive their own notices. Metadata-only intent commits with the real business transition in the canonical Outbox, delivery revalidates eligibility in bounded pages without audience truncation, and retries preserve read state. Challenge links use the existing authorized challenge route; a removal notice links to Teams home without granting access to the former Team. These additive types are exposed from inbox view 8 while released views remain fixed.

The shared Web/Telegram inbox uses one typed list, read and action response contract. The client
validates responses before applying unread state or opening an allowlisted destination.
Whistle notices omit the conversation identifier from the
inbox and use the authorized Whistle action endpoint to resolve the conversation on demand.

Team player invitations notify the invited player when the offer first becomes pending. An
acceptance or decline notifies the offering manager if they still have roster authority when
the response commits. Notifications carry no invitation message or private Team details.
Invitation notices lead to the account's existing invitation list, which checks authorization
and status. A retry of a pending offer does not create another notice.

Existing USER_DIRECT and legacy RIDE Whistle notification intent commits in the same PostgreSQL transaction as Whistle metadata and the global quota check. The canonical Outbox Worker delivers the intent using the existing recipient/type/whistleId notification uniqueness key, retries failures and preserves read state on replay. No message body enters the intent. Delivery failure must not turn a committed send into an application failure or delete its Redis body. Product Owner decision (8 December 2026; D11/D14 target, implementation and release pending): private RIDE_PARTICIPATION (Offer-seat coordination) remains notification-silent. Private RIDE_REQUEST_RESPONSE Whistles notify only the live authorized counterpart. For an OPEN public Request, eligible drivers may post to the owner, and the owner may reply to distinct currently eligible drivers who authored a Whistle in that Request conversation during the current UTC session. No self-notice, unrelated recipients, historical fanout or Community-wide broadcast. Revalidate authorization at send, delivery and conversation opening; keep public Request ID and private accepted-response ID distinct. Reuse RIDE_WHISTLE, canonical metadata-only Outbox and existing dedup/read-state semantics; an additive notification-context enum change requires governed migration acceptance. No body, private coordinates, address or consent-protected content in notifications. UTC Whistle expiry never closes an otherwise live accepted Ride.

Redis and PostgreSQL are not a distributed transaction. Redis body storage precedes the PostgreSQL transaction; a failed or ambiguously acknowledged transaction may leave an unreferenced TTL-bound body, which is retained rather than risking deletion of committed content. Confirmed quota refusal can remove its uncommitted body. Redis loss after commit can leave metadata/quota/notification intent without a readable body; feeds omit missing bodies with no durable fallback. A lost HTTP response or commit acknowledgement remains an ambiguous send outcome; this milestone adds no client-send idempotency contract or automatic POST replay. Delayed notification delivery retains the original event timestamp and recipient even if the transient body has expired; no body is reconstructed or its UTC expiry extended.

N02 keeps the shared bell scoped to the canonical signed-in User identity through the existing shell key; the `UserNotificationControl` interface stays unchanged. Opening the bell refreshes immediately through the existing coalesced list load. The existing poll, visible-tab refresh and manual refresh cannot overlap for one control instance. The server unread total remains authoritative: a successful mark-read is reflected locally at most once and then refreshed from the server; a list response started before that mutation is discarded and reloaded. Failed actions and refreshes preserve the last known state and expose retry. Repeated mark-read and password-recovery actions cannot issue duplicate requests while pending or after success. Account switches remount the control, and stale list, mark-read and recovery completions are ignored; a stale mark-read cannot trigger navigation. Every successful recovery-code read invalidates older list responses, even when the notice was already read and no local unread decrement applies. Account generation is rechecked immediately before navigation after mark-read. N02 does not alter recovery-code lifetime or presentation. N03 keeps at most one returned plaintext recovery code in ephemeral bell state. Closing the bell, hiding the document, page hide, leaving Telegram runtime, account change or unmount clears the presentation; the server-returned expiry removes plaintext even while the bell stays open. A response from a previous presentation cannot restore the secret. Clearing a displayed code preserves successful-action deduplication and does not automatically issue a replacement; the user is directed to start a new recovery request if needed. Identity retains all challenge issuance, validity and single-use reset authority. Recovery failures use generic, non-secret UI copy.

The shared Web/Telegram inbox resolves its recipient from authenticated canonical User identity.
Clients may advertise the inbox contract version they support. The list, unread total and read
operations use that same view. Requests without a version use the original view, and an older
server returns only the types it knows when a newer client connects. A pagination cursor is valid
only in the view that issued it. Producer releases that add inbox types must preserve older views.

Inbox list and read responses are private and must not be cached. Marking a notice read applies
the same recipient, supported-context and password-recovery expiry rules as listing it. Foreign,
unknown, unsupported-context and expired recovery notices return the same not-found result.
Repeated reads of an accessible notice succeed without changing its original read timestamp.
Sanction expiry describes the sanction and does not hide its historical notification.

Identity sanction issuance and clearing commit the moderation state change, its existing audit record, and a metadata-only moderation notification intent in the same PostgreSQL transaction. The canonical Outbox Worker retries delivery and upserts by the existing recipient/type/sanction identity; replay preserves read state. Notification delivery failure never rolls back or misreports a committed moderation action. Existing sanction authority, effects, target recipient, and notification type policy remain unchanged. Outbox payloads do not copy moderation reasons or free-form notes.

Platform Admin delivery diagnostics use metadata from the existing Outbox. Diagnostics show how long
the oldest due pending notification has waited, scheduled retries and terminal failures for existing
Whistle, moderation and Pitch notification topics. Responses omit payloads and raw errors. Audited
replay remains limited to Whistle and moderation events that pass their existing eligibility checks.

A durable notification may indicate that a Whistle exists, for example “Youssef sent you a Whistle,” but must never contain the Whistle body.

Actual Telegram notification delivery, when enabled, requires real configured delivery with retry/idempotency; setting a delivered timestamp without an attempt is not sufficient.

## 21.7 Mandatory Whistle verification

Real PostgreSQL + Redis integration coverage must prove, as applicable:

- 11th send allowed / 12th denied;
- concurrent quota attempts;
- expiration is the next UTC midnight rather than a rolling 24 hours;
- a new UTC day starts with all 11 sends available and unused quota does not carry over;
- authorized readers receive the body directly without Reveal;
- the obsolete Reveal endpoint is absent;
- previous-day Whistles are unavailable after reset;
- expired metadata cleanup;
- context authorization;
- outsider denial or direct-pair isolation as applicable;
- direct contexts cannot be forged through the generic raw-context route;
- reciprocal direct participants resolve to the same server-derived pair;
- self direct-Whistle is denied;
- complex Unicode 33/34-grapheme boundaries;
- body absent from PostgreSQL;
- body absent from durable notification/outbox data.

---

# 22. Media

Managed media follows the existing storage boundary:

- PostgreSQL stores metadata/status/ownership owned by the relevant product domain unless a generic Media domain is separately authorized;
- S3-compatible object storage stores bytes;
- Worker performs transforms/cleanup where the implemented media lifecycle requires it;
- external image URLs may remain only where explicitly supported by that owning domain, not as a substitute for a designed upload system when managed upload is required.

Ride and other domains already depend on shared object-storage infrastructure for their managed media paths. That infrastructure must be configured and deployed honestly; the absence of a separately authorized generic `MediaAsset` domain is not permission to create a second storage system.

Image processing may include validation, orientation, EXIF/GPS stripping, thumbnails/card/master variants, failure state and retry where the owning media lifecycle requires those operations.

Any required external binary/runtime dependency must be explicitly provisioned and verified in deployment/preflight.

---

# 23. Outbox and Worker

Where an asynchronous side effect matters, durable business mutation and OutboxEvent creation should commit atomically.

Worker requirements:

- concurrency-safe claiming;
- retry/backoff;
- idempotent handlers;
- failure/dead-letter visibility;
- no duplicate business authorization policy;
- logging without secrets/Whistle bodies;
- health/startup verification.

Approved/current use cases may include media cleanup, Telegram notification delivery, Event cleanup, Replay generation and other explicitly implemented background jobs. A Worker package existing in source is not the same as a deployed Worker process; deployment/runtime status must be verified separately.

---

# 24. Replay

Replay is post-activity memory/content tied to an eligible completed canonical activity/event.

Requirements when implemented:

- generated from the real source activity;
- media through shared Media architecture or the then-current approved media ownership model;
- privacy inherited from the originating context;
- no permanent Whistle-body history;
- public/private presentation based on source context.

---

# 25. Discovery / HOOMA NOW

Home/discovery may aggregate useful current activity across domains but remains a **read model/projection**, never a second source of business truth.

Requirements when implemented:

- deterministic canonical inputs;
- privacy-safe projections;
- no hidden permanent social graph;
- no fake engagement counters;
- no duplicated Event/Team/Place/Community records.

The shared community board presents scheduled Play, Pitch and Ride in both HOOMA and Athletes communities. The board sits below each community header in its own content lane. Cards use a shared 3:1 banner and grow with content or text zoom. A linked Play and Pitch slide uses the Play kickoff as its headline and shows the Pitch slot and field in a compact row below it. Card Share copies the existing detail URL, retaining Ride community context and existing authorization. Clipboard confirmation follows a successful write.

Home HOOMA NOW uses the same phone-width announcement rail, swipe and keyboard navigation, copy-link control, and date/time treatment as the community boards. Upcoming timed cards are ordered by the next start; untimed discovery activity is ordered newest first. With valid device location, each Home rail groups timed cards into 15-minute windows anchored at the earliest remaining start. Within a window, cards with approved public venue pins within 15 km appear first, nearest first. Other cards retain chronological order within the window. A start exactly 15 minutes after the anchor belongs to the next window. The device position remains in page memory and is not sent to the discovery API. If a public venue photo is available, use it; otherwise use the existing HOOMA artwork for that type. Home reads Play, Watch, Teams, Arena, Ride Offers and Requests, Pitch bookings, Requests, Gear Up, Donations, FundMe, and Places from the owning features. A signed-in user also sees eligible community shares and Arena activity that belongs to them; the protected Home response is not cached. Guest Home never invokes the community or participant readers. Cards do not expose private pickup details or booking IDs. If one booking is shared in more than one community it appears once on Home. The rail uses an available, authorized photo before the type's default banner and opens the existing feature actions. Each timed card follows its owning feature's discovery cutoff. Home creates or deletes no underlying records. Play organizers can explicitly share their eligible open game to public HOOMA NOW from Create Game or the game page, including without a community. An explicit Home opt-out removes the match from guest and member Home while preserving the match and its community shares. Private games and games attached to a private community are not eligible for public placement. The existing kickoff and capacity filters still apply.

The homepage discovery feed is presented in three independent compact horizontal rails in order: MATCHDAY (Play, Team matches, Pitch bookings), HOOMA RIDE (Ride offers and requests), and HOOMA NOW (other activity). Empty rails are hidden, with a single empty/loading state when none have cards. Each rail has its own cap and retains the existing discovery timing, authorization, artwork and actions. Home calls one discovery endpoint for all rails; sections use existing source data and do not create records. Keep visible spacing from the homepage shortcuts and between rails. The homepage HOOMA NOW heading keeps the localized LIVE badge. Only its dot pulses; it stays steady when reduced motion is requested.

Community boards do not display account-wide My Rides activity outside the board. Before pagination or board limits, Play Games, homepage HOOMA NOW and community HOOMA NOW exclude full and cancelled games and games at or after kickoff; a freed spot can return a game before kickoff, and waitlisted players do not occupy spots. New Play joins and automatic waitlist promotions close at kickoff without removing existing RSVP access, withdrawals, attendance, or match history. A Pitch booking card on HOOMA or Athletes HOOMA NOW disappears at the booking start or on cancellation, without closing the booking. Linked Play and Pitch each use their own cutoff. Team booking cards and promoted Calendar entries are unchanged. Ride requests disappear from discovery when matched, fulfilled, cancelled, or expired. Drivers use the existing offer detail to share explicitly with selected active HOOMA and Athletes memberships. The HOOMA NOW rail distinguishes Ride Offered from Ride Needed and shows departure, safe area labels, and links to the existing Ride actions. The offer must be open, have seats available, and be before departure. Both driver and viewer must remain active members of the targeted community. Saving Community sharing does not change an offer's normal public Ride availability or private coordination. Open board pages remove cards on their time cutoffs without requiring a reload; lifecycle updates are read again on refresh. Discovery removal is not deletion of Ride coordination, booking/payment, or match history.

**Play history and card visibility.** Play → Mine keeps upcoming organized games uncapped and uses the same latest 10 past organized games as Play Again, ordered by kickoff and ID. At kickoff a Play card leaves active discovery and moves from Your games to Past games, even while the match is in progress; the match may take one of the 10 history spots. This kickoff rule does not apply to Team games. Private games count in the organizer's own history. The last-ten limit affects display only. The community cards are derived from existing records; their cutoff does not delete matches, reservations, rides, shares, media, or actions and does not change lifetime totals.

---

# 26. Preview Mode

If maintained/implemented, Preview Mode is frontend-only mock interception used for UI review.

It must never create:

- a production backend fake-auth bypass;
- fake production persistence;
- production builds that accidentally enable preview data.

Preview fixtures must use shared contracts/types.

---

# 27. Database requirements

HOOMA owns its target schema and migration history.

Rules:

- every durable schema change uses a committed migration;
- no production `prisma db push` replacement for migrations;
- important uniqueness/concurrency invariants belong in the service/database boundary where appropriate;
- speculative future-domain tables are not implementation;
- before first public release, any migration-history consolidation is an explicit reviewed database task proven from a clean database, not an automatic assumption that may erase working migration history;
- after release, shipped migration history is forward-only;
- historical donor data, if ever imported, uses explicit ETL/reconciliation rather than redefining the app as a migration of the donor repository.

---

# 28. Security requirements

At minimum:

- Argon2id passwords;
- opaque hashed Web sessions;
- secure production cookies;
- origin/CSRF protection for browser writes;
- Telegram initData validation;
- fail-closed invalid credentials;
- `AUTH_CONFLICT` handling;
- server-side authorization on sensitive actions;
- rate limiting/abuse control where required;
- environment-only secrets;
- no credential/Whistle-body logging;
- safe upload validation when uploads exist;
- audit trail for sensitive App Admin decisions;
- object ownership checks;
- predictable error codes without secret/internal-data leakage;
- validated internal `returnTo` to prevent open redirects.

---

# 29. Testing requirements

Testing is behavior-oriented, not file-count theater.

## Unit

Use for deterministic policies/validation.

## Repository/integration

Use real disposable PostgreSQL where behavior depends on transactions, locking, constraints, idempotency, role assignment, migrations or outbox claiming.

Use real disposable Redis where behavior depends on Whistle UTC-reset/TTL/transient semantics.

## HTTP/API

Test public/member boundaries, authentication, authorization, role/capability matrices, App Admin isolation and error contracts.

## Frontend

Test critical route/action states and Telegram-specific behavior where the platform semantics differ, even when both surfaces share the same feature tree.

## Worker

Test claim/retry/idempotency and actual configured handler side effects where implemented.

Prohibited shortcuts:

- throwaway `test.ts` files used only to satisfy a check;
- source-grep tests claimed as runtime proof;
- mocks used to claim real PostgreSQL/Redis concurrency correctness;
- “TypeScript compiles” used as proof that a feature works.

---

# 30. CI and release requirements

CI verifies the repository; CI does not repair it.

It must not regenerate/commit/push source or lockfiles.

The repository exposes verification commands including:

```text
npm ci
npm run db:generate
npm run db:validate
npm run architecture:check
npm run format:check
npm run lint
npm run typecheck
npm test
npm run test:integration
npm run build
npm run deploy:preflight
npm run security:check
npm run db:migrate:status
```

Migration-specific changes additionally prove `db:migrate:deploy` against the intended disposable/deployment database.

Release/runtime claims require exact evidence appropriate to the scope: build, migration state, startup/health, real infrastructure, and safe live behavior where applicable.

---

# 31. Environment requirements

Configuration/credentials remain external to source.

At minimum the architecture may use variables such as:

```text
DATABASE_URL
REDIS_URL
WEB_ORIGIN
API_ORIGIN
TELEGRAM_BOT_TOKEN
TELEGRAM_BOT_USERNAME
TELEGRAM_BOT_ID
MINI_APP_URL
SESSION_COOKIE_NAME
SESSION_SECRET_OR_TOKEN_PEPPER
OBJECT_STORAGE_ENDPOINT
OBJECT_STORAGE_REGION
OBJECT_STORAGE_BUCKET
OBJECT_STORAGE_ACCESS_KEY_ID
OBJECT_STORAGE_SECRET_ACCESS_KEY
```

Exact names may evolve through `packages/config`, but secrets and replaceable deployment/service identities remain environment-controlled.

---

# 32. Definition of complete for an assigned task

A task/feature may be called complete only for the **exact assigned scope**, and only when all applicable layers are implemented and proven.

Applicable evidence may include:

1. product behavior is clear in this requirements contract or a newer owner instruction;
2. canonical owning domain is clear;
3. schema/migration is correct if persistence changed;
4. contracts/validation agree;
5. server-side authorization exists;
6. application/domain service behavior exists;
7. repository/infrastructure integration exists;
8. API route exists where required;
9. real frontend action/state is connected where required;
10. loading/empty/error/pending/success states are handled where relevant;
11. Redis/Worker/media side effects are complete where required;
12. permanent regression/integration tests prove critical behavior;
13. applicable build/static checks pass;
14. exact deployment/runtime evidence is checked when deployment is part of the claim;
15. read-back/live behavior is proven when required for a 10/10 claim.

A task is **not complete** merely because:

- a Prisma model exists;
- a page exists;
- a button exists;
- an endpoint exists;
- donor code exists;
- mocks show a happy path;
- a plan says it is done;
- a container deployed successfully without proving the user flow.

Every completion report follows `AGENTS.md` and `docs/LIVING_BUILD_PLAN.md`: root cause, source trace, exact changed files, commit/head, proof, remaining risk and evidence-based score out of 10.

---

# 33. Living product-contract rule

This file should evolve when **product behavior** changes.

Do not turn it into:

- a feature progress table;
- a global freeze plan;
- a historical implementation sequence;
- a list of speculative schema details for every future idea.

For future-approved domains, this document may state product direction before implementation exists, but the text must make that distinction clear.

When the product owner makes a newer explicit decision that conflicts with this file, implementation follows the newer decision and this contract should be updated promptly so later agents do not drift back to stale behavior.

## 34. PageBanner initial product contract

PageBanner is an optional Platform Admin-managed `PAGE_TOP` banner surface for HOME, PLAY, WATCH, HOOMA, TEAMS, PITCH, PLACES, REQUESTS, GEAR_UP, RIDE, ATHLETES and ARENA (the Arena tabs under `/arena`, added by the owner on 24 December 2026). Each page has one stable placement ID formed from its page name and `_TOP`; each placement may retain zero to three ordered slides. The private Admin control toggles a placement on or off without deleting its stored slides or metadata.

**Page-top hero replacement (Product Owner decision, 2026-11-04):** The managed PageBanner is the only page-top hero on every placement; retired/native heroes are not fallbacks. During loading, disabled or empty placement, failed public reads, or failed image load/decode, the banner renders no hero, error message, shimmer or reserved placeholder, and regular page content begins without it. Page controls and actions remain independent of optional banner media. Only fully loaded/decoded managed slides may appear, displaying the entire uploaded artwork at its preserved aspect ratio without cropping, stretching or generated letterbox padding. PageBanner variants retain their existing master/display/mobile maximum bounds; existing previously padded objects require an explicit Admin artwork replacement to gain the new proportions. Manual navigation, slide order, click destinations, alt text and existing Admin/media lifecycle stay intact; automatic rotation remains off.

Each slide may be enabled or disabled, decorative or informational, and clickable or non-clickable. Informational artwork requires alt text; decorative artwork may omit it. Click targets may be internal HOOMA destinations or validated external HTTP(S) URLs. PageBanner image bytes are domain-owned object-storage media processed through the approved `PAGE_BANNER_STANDARD` variants; initial artwork is supplied separately from this backend slice. Public reads expose only enabled placement/slides. Updated clients explicitly request immutable delivery with `X-Hooma-PageBanner-Delivery: immutable` and receive stable PageBanner API artwork URLs containing the immutable media identity. Requests without this capability retain existing five-minute signed delivery so open tabs and independently rolled Web/API services remain compatible. Successful artwork delivery uses a one-year public immutable cache policy; replacing artwork changes its URL. Metadata remains authoritative for display eligibility with a 15-second frontend freshness window and HTTP `no-store`, without stale-while-revalidate. Uncached image requests check current enabled placement/slide and current media identity; disabled, deleted or replaced artwork returns a non-cacheable error. Already cached public artwork bytes cannot be recalled, but must not be displayed when current metadata excludes them. The existing bucket and reference-safe cleanup lifecycle remain unchanged. Rotation and the small pause/play control are frontend behavior, with automatic rotation disabled by default.

The Home route is eagerly imported so its canonical `HOME_TOP` owner mounts on the first React render for `/` and `/telegram`. Internal exact-root navigation and Home Gateway standard left-clicks use SPA navigation and may prefetch the matching canonical placement; anchors remain available for modified and middle clicks. A stable PageBanner API instance may synchronously expose metadata only while it is within the existing 15-second freshness window and all of its artwork descriptors remain valid. A retained decoded image may satisfy the first visible frame only when that fresh metadata still exposes the same eligible slide and selected URL. Otherwise the mounted image must complete loading and decoding before display. Metadata freshness is not extended by retaining image resources; disabled, deleted or replaced slides are never displayed from the retained-resource path.

Deleting a PageBanner slide through the existing Platform Admin control requires a trimmed, non-empty moderation reason of at most 1,000 characters. The PageBanner owner records that reason in the existing `PAGE_BANNER_SLIDE_DELETED` audit entry in the same transaction as reference deletion and the existing cleanup Outbox event; no separate moderation route or storage-deletion authority is introduced.

### 34.1 Localized PageBanner artwork sets

**Product Owner decision, 2026-12-11:** Each placement may keep, next to today's artwork, one optional artwork set per supported language: English (`en`), Arabic (`ar`), French (`fr`), Italian (`it`), Spanish (`es`), Portuguese Brazil (`pt-BR`) and German (`de`), each with up to three ordered slides. Existing slides are "Current artwork". They are never moved, relabelled, copied or reassigned to a language.

In Banner Admin the Admin chooses a placement, then a language, then uploads. Each language has a live set and a private draft set, each of up to three slides. A language upload always joins the draft. Admins preview it through an authenticated, `private, no-store` Admin route; no public URL, `?locale` parameter or shared link exposes a draft. **Publish** is one transaction: the draft becomes the live set and the previous live slides are retired through the existing cleanup Outbox. If the Admin leaves without publishing, or publishing fails, the previous live set stays live. Live language slides are read-only. **Unpublish** deliberately takes a language down by returning its live set to draft; it is refused while a draft is pending. Uploading never changes the placement On/Off, and an Off placement stays Off.

There is no separate language switch. A public read returns one set, never mixed: the visitor's published language set, else the published English set, else Current artwork (which stands in as English until English is published), else no banner. Requests without a language (existing clients) and unknown languages read as English. The placement On/Off stays the master switch: an Off placement shows nothing in any language.

The frontend caches metadata, in-flight reads and artwork preparation per placement and language. It sends only the visitor's language and warms only that language; a late response for a language the visitor has left is never painted. The visitor language is the interface language (§34.2): the explicit choice when there is one, else the Telegram user's `language_code`, then the browser's languages, matched to the seven, else English.

### 34.2 Interface language

**Product Owner decision, 2026-12-11 (updated 2026-12-27):** HOOMA's interface supports the same seven languages (`en`, `ar`, `fr`, `it`, `es`, `pt-BR`, `de`) through one shared localization module used by Web and Telegram. A signed-in person opens the avatar menu, chooses **Language** (the second row, directly below the Passport row) and picks a language by its own name. A visitor opens the same avatar trigger to get a compact menu with the language choices and Sign in, saving the choice on the device without making any account request. The screen text and that page's published banner switch together, and the choice survives reload and navigation.

- Authority order: the account's saved choice (Identity, signed-in Web and Telegram alike), else this device's explicit choice, else Telegram `language_code`, then browser languages, else English. An explicit choice always outranks detection; people who never chose keep following detection.
- Language is presentation only. It never changes the device time zone, location, nearby suggestions, event or booking times, or the words other people posted.
- HOOMA-owned text comes from prewritten catalogs, one lazily loaded chunk per language and screen namespace; English is bundled as the fallback for any missing line. No machine translation and no translation API.
- Voice: natural local phrasing, football language and casual slang where it fits; warnings, payments, errors and confirmations stay plain. BOSS's feature, function and section names (HOOMA, HOOMA NOW, Teams, Pitch, Places, Ride, Requests, Coach Control Room, My Whistle Board, Platform Control Room and the bottom-menu labels) stay exactly as written unless BOSS approves a localized name. BOSS asked for a translated menu (2026-12-28): the bottom-menu labels and the Settings page are translated. Arabic account-menu titles for Coach Control Room, My Whistle Board and Platform Control Room are localized: BOSS approved لوحة المدرّبTeams (Teams appears once in the title, not the subtitle) and لوحة صفارة; existing authority rules stay unchanged.
- Arabic text reads right to left, including mixed Arabic and Latin lines, without mirroring the layout: the document keeps a left-to-right layout, the top and bottom menus keep their layout, order, alignment and behaviour, and banners and artwork are never flipped.
- Coverage is explicit. The shared localization registry covers Home (hero, Quick actions, HOOMA NOW feed chrome), the avatar menu (signed-in and visitor), the five-item bottom navigation bar, the Settings page, Play-owned screens, Watch discovery, tickets and event details (including RSVP, not organizer tools), Teams discovery, public team profiles and join requests (not team management or shared panels), and Pitch discovery, public venue details and availability (not checkout or owner tools), and the Ride gateway and public offer/request lists (not details, creation or My Rides). Additional slices cover the Places directory and detail; Community and Requests browsing, detail and participation controls; Athletes discovery and public details; Gear Up shopping views; Profile and account-entry forms, the Challenges and Leaderboard labels; and the notification inbox and My Whistle Board interface. Owner tools, unrelated editors, embedded shared controls outside these slices and other remaining screens may still be in English. User content and raw service-provided labels are not translated. This is not app-wide coverage.

## 35. Approved current recovery targets

Global Maps V4: see ADR-079 and the shared ownership rules in structure.md. Driving only; MapLibre/OpenStreetMap/device GPS, approved OSM-compatible geocoding, and driving directions from openrouteservice (ADR-099; hosted OSRM is not set up). No Google geographic dependency. GPS selects and centers without a second tap; map/drag/GPS resolve a readable label where authorized, one confirmation, manual degraded fallback. Preserve domain-owned records and authorization. Private reverse lookups bypass cache (implemented, #577); extending them to private Ride selectors is a target; exact pickup stays requester-only except the owner's explicit selected-driver consent (ADR-075); no automatic private sharing/tracking. Live routing remains gated.

Pitch customer availability (merged into the foundation, hosted and physical-phone acceptance pending): the selected-day schedule shows a compact single-line **AVAILABLE | RESERVED | UNAVAILABLE** tab row; AVAILABLE is the default and the selection resets on any date or field change. The categories map the canonical public slot statuses (RESERVED = occupied, UNAVAILABLE = past, closed, blocked or otherwise unavailable) and add no business state; "BOOKED" is not a customer category. The detailed behavior is in §3.3. Pitch owner daily operations (merged): one shared field-list authority and narrow invalidators for Manage Pitch, plus a read-only All-fields daily view that reads the existing owner-day endpoint once per active field for the selected date; single-field operation remains the default and the only mutation surface.

Ride continuity: after confirmed driver acceptance, public advertisement leaves the authoritative public feed; authorized passenger and selected driver can find their live Ride in My Rides and use the canonical private continuation. No rejected or unrelated actor gains access. Account transitions, authorization denial and stale responses must not retain or restore another identity's protected data. These are target acceptance conditions, not a declaration that all current candidates are released. Active Ride continuity and the shared Ride eligibility module are merged into the foundation; hosted acceptance, the D11/D14 audience and notification behavior (Notifications PR still open) and the migration/release gates remain pending.

Whistle day boundary: the implemented, merged and released Whistle quota, expiry and reset (§21.2, §21.4) use the **UTC** calendar day. The Product Owner has approved a local-time direction for the Whistle day. The open, unmerged Notifications candidate (#573, head 0f60f824, exact-head CI not green at last inspection because of a shared Ride timing failure) implements a detailed version: the device IANA zone from the shared detector, the server computing each sender's next local midnight as an immutable UTC expiry shared by both participants, one account-serialized `WhistleQuota` record (zone, used, reset) replacing UTC-day metadata counting, zone changes retaining usage and choosing the first midnight in the new zone no earlier than the established reset, and a migration plus an API/Worker cutover that is not safe for mixed old/new writers. Those mechanics are that candidate's proposal: the owner approval verified here covers the local-time direction, not each detailed mechanic, and none of it is merged, migrated or released. Until #573 merges and is released, §21.2–§21.5 UTC text is current behavior. Do not describe local-day quota or expiry as live.

Appearance: the Light palette update is merged on the foundation's single Global Theme authority (`--app-*`/`--hooma-ui-*` tokens); domains consume the tokens and do not carry their own palettes. A residual Light-mode contrast pairing (selected Pitch availability tab text/fill, about 4.27:1) is assigned to the Global Appearance task, not to Pitch.

### Places & Listings account management

The signed-in profile dropdown has one **Places & Listings** destination, with separate **My Places** and **My Listings** sections. My Places lists the current account's non-archived canonical Places that it originally submitted or currently owns through active verified ownership, one row per Place ID, paginated on the server. Submitted places and owned places are independent facts; show an owned Place only once even when also submitted by that account. A contributor remains visible as the original submitter after a different owner is verified, but cannot edit an approved Pitch listing once another verified owner exists. Pending or rejected records are private to their eligible account; no public or operational link is offered unless the existing authorization allows it. Links open the existing Pitch management, Pitch listing editor, Place editor or approved detail as applicable. The list never grants permission or alters moderation, claims, booking or ownership. My Places includes football Pitches and other Places, and will also include physical gyms, courts and sporting venues through the existing canonical Place identity once Venues & Classes launches. My Venue Listings reads the Venues & Classes owner and customer workspaces through their authorized routes. A new physical venue within Add Venue uses the single approved guided journey: location, contact, gallery, activity, operating policy, safety, offer and one final review. At that final action, the canonical Places writer saves the location and gallery, then Venues saves the complete unpublished listing. The submitter may manage only their own unpublished draft without verified ownership; publication still requires the normal Place approval, ownership (where applicable) and gallery checks. The shared Create Match map picker automatically applies a resolved address, city, country and neighbourhood without a second description or confirmation. Standalone Place registration and editing use the same Places-owned question and media sources. Venue submissions never create Watch discovery. A new Venue registration requires three to six gallery photos or validated links before publication, a valid public phone, and the existing Places approval and ownership checks. The Venue-specific gallery allowance does not change the ordinary Place or Pitch limits. No demo data or duplicate Place identity or ownership records are permitted.

### Reusable Profile: verified Pitch ownership

The optional Pitch Owner section lists the current User's active verified PlaceOwnership relationships for approved, unarchived Places with an approved PITCH capability. It supports multiple locations and uses each canonical Place's existing business name, address and public contact details. Business edits and media uploads open the existing Pitch/Place editor and keep its authorization, validation and Global Media lifecycle. No Partner authority is defined or inferred. Identity persists public ownership disclosure, private by default; public Profile reads must re-evaluate current ownership and venue eligibility. Hiding the section does not change management rights. Independent Profile sections save their own fields and report their own errors.
