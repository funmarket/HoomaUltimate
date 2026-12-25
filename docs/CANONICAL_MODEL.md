# HOOMA — CANONICAL MODEL

Status: **ACTIVE DATA + AUTHORITY CONTRACT**  
Scope: domains already implemented or currently being normalized.  
Do not add speculative future-domain models here before their owning implementation exists.

---

## 0. Purpose

This document is the canonical contract for the current HOOMA implementation.

During normalization, the following must agree with this file:

```text
Prisma schema
migration SQL
repository ports
Prisma repositories
application services
authorization policies
contracts
integration tests
Web/Telegram projections
```

If implementation disagrees with this document, implementation is wrong until this document is explicitly changed by a newer product decision.

---

# 1. Identity and authentication

## User

One canonical application identity.

```text
User
  id
  createdAt
  updatedAt
  interfaceLanguage?   en | ar | fr | it | es | pt-BR | de; null until the person chooses
```

Authentication identities attach to User; they do not replace User.

`User.interfaceLanguage` is the account's explicit interface-language choice, owned by Identity, returned with the current-account read and written only by the account holder (`PUT /api/v1/me/interface-language`). It is presentation only: it never feeds location, time zones, discovery, scheduling or other users' content. `TelegramIdentity.languageCode` stays a host hint and is never copied into it.

## UserPresentation

Canonical user-facing presentation identity.

```text
UserPresentation
  userId
  username            public/display username
  displayName
  photoUrl?
  avatarMediaId?       managed avatar identity, absent for external URLs
  avatarObjectKey?     scoped PROFILE_AVATAR master object key
  avatarContentType?   image/webp for managed avatars
  avatarSizeBytes?     managed object descriptor
  bio?
  createdAt
  updatedAt
```

Login username and presentation username are conceptually separate.

Identity owns avatar authorization, the public photo reference, and its lifecycle. Existing external `photoUrl` values remain valid. A managed avatar uses one `PHOTO_STANDARD` WebP master and a public content route; Identity prepares Outbox reconciliation before storage PUT and queues exact-key cleanup on replacement or removal. Worker deletes only unreferenced objects in the configured storage scope.

## WebCredential

```text
WebCredential
  userId
  loginUsername       unique
  passwordHash        Argon2id
  email?              unique when present
  failedLoginCount
  lockedUntil?
  lastLoginAt?
  createdAt
  updatedAt
```

## PasswordRecoveryChallenge

```text
PasswordRecoveryChallenge
  id
  userId
  codeHash
  expiresAt
  consumedAt?
  failedAttempts
  createdAt
```

Rules:

- Identity/Auth is the sole owner;
- the challenge belongs to one canonical User that already has the target WebCredential;
- Telegram-backed recovery is available only when that same User also owns the linked TelegramIdentity;
- a public request creates a short-lived PASSWORD_RECOVERY UserNotification; the linked Telegram Mini App must authenticate before it can generate and reveal the code;
- only the recovery-code hash is durable; the plaintext recovery code is returned to that authenticated Telegram session and is never stored in UserNotification;
- challenges are short-lived and single-use, with bounded failed attempts;
- successful reset replaces the WebCredential password hash, clears login lock state, revokes active WebSessions, and consumes outstanding challenges;
- unverified email is not recovery authority.

## WebSession

```text
WebSession
  id
  userId
  tokenHash           unique; raw token never persisted
  expiresAt
  revokedAt?
  createdAt
  lastSeenAt
```

Rules:

- `lastSeenAt` is Identity-owned durable web-session activity metadata, not generic online/offline presence;
- Identity updates `lastSeenAt` only while resolving a valid authenticated WebSession;
- writes are throttled to at most once per 60 seconds per session;
- activity reads consider only active WebSessions where `revokedAt == null` and `expiresAt > now`;
- the canonical user-level projection is the most recent `lastSeenAt` across that User's active WebSessions, or `null` when no active WebSession exists;
- cross-domain consumers must use the Identity-owned batched `UserLastSeenReader` application port rather than query `WebSession` persistence directly;
- Telegram authentication, Redis, Athletes persistence, and other product-domain tables are not fallback activity sources.

## TelegramIdentity

```text
TelegramIdentity
  userId
  telegramUserId      unique
  telegramUsername?
  firstName?
  lastName?
  photoUrl?
  languageCode?
  isPremium
  lastAuthenticatedAt
  createdAt
  updatedAt
```

## Auth conflict

Valid Web session -> User A plus valid Telegram initData -> User B returns:

```text
AUTH_CONFLICT
```

No heuristic merge.

---

# 2. Global platform authority

## PlatformRoleAssignment

Current global role:

```text
PLATFORM_ADMIN
```

No scoped domain role may be named `ADMIN`.

## AuditLog

Durable sensitive-operation history.

At minimum:

```text
id
actorUserId?
action
entityType
entityId?
requestId?
metadata?
createdAt
```

Never store secrets, password material, session tokens, Telegram bot token, or Whistle body content in audit metadata.

## OutboxEvent

Foundation async-delivery record.

Business mutation and outbox creation must eventually share a transaction where an async side effect is required.

---

# 3. HOOMA Community

## Community

```text
Community
  id
  slug
  name
  description?
  city?
  houma?
  logoUrl?
  bannerUrl?
  status             ACTIVE | ARCHIVED
  visibility         PUBLIC | PRIVATE
  joinPolicy         OPEN | APPROVAL_REQUIRED
  createdByUserId
  createdAt
  updatedAt
```

Privacy and join policy are Community-owned. A pending join request is not membership. Private Communities require approval; public Communities may use the configured join policy. Public discovery may expose only privacy-safe Community data and must not leak member-private child activity.

## CommunityMembership

```text
CommunityMembership
  id
  communityId
  userId
  role               FOUNDER | COACH | MEMBER
  joinedAt
  leftAt?
```

Rules:

- no scoped `ADMIN`;
- active membership means `leftAt == null`;
- one membership identity per Community/User;
- leaving/rejoining may reactivate the canonical membership record unless a future audit/history requirement explicitly changes that design;
- Founder owns ultimate Community authority;
- Coach is a Community-scoped manager, not App Admin.

## CommunityJoinRequest

```text
CommunityJoinRequest
  id
  communityId
  userId
  status             PENDING | APPROVED | DECLINED | CANCELLED
  requestedAt
  resolvedAt?
  resolvedByUserId?
  updatedAt
```

Rules:

- one canonical request identity per Community/User;
- a pending request never grants membership or member-private access;
- approval creates or reactivates canonical `CommunityMembership` under Communities-owned authorization;
- decline/cancel leave membership unchanged;
- Community membership remains the only active member/role truth.

---

# 3A. Athletes

Athletes is a separate HOOMA-connected sports-community domain that reuses canonical `User` identity and owns its own lifecycle.

## AthletesCommunity

```text
AthletesCommunity
  id
  slug                         unique
  name
  sport                        CYCLING | RUNNING | SWIMMING | FOOTBALL | BASKETBALL | TENNIS | PADEL | GYM_FITNESS | OTHER
  description?
  city?
  houma?
  logoUrl?
  bannerUrl?
  logoMediaId?
  logoObjectKey?
  logoContentType?
  logoSizeBytes?
  bannerMediaId?
  bannerObjectKey?
  bannerContentType?
  bannerSizeBytes?
  visibility                   PUBLIC | PRIVATE
  joinPolicy                   OPEN | APPROVAL_REQUIRED
  status                       ACTIVE | ARCHIVED
  createdByUserId              canonical User
  createdAt
  updatedAt
```

The logo may retain an external URL alongside one complete managed WebP descriptor (unique media ID and object key, positive byte size). The banner retains exclusive external URL or managed descriptor selection. Either slot may be empty. PostgreSQL enforces descriptor completeness independently per slot. These nullable descriptors belong to AthletesCommunity, not PageBanner, HOOMA Community, Photo Board or Calendar. Existing URLs are retained without backfill.

## AthletesMembership

```text
AthletesMembership
  id
  athletesCommunityId
  userId                       canonical User
  role                         FOUNDER | MODERATOR | MEMBER
  joinedAt
  leftAt?
```

## AthletesJoinRequest

```text
AthletesJoinRequest
  id
  athletesCommunityId
  userId                       canonical User
  status                       PENDING | APPROVED | DECLINED | CANCELLED
  requestedAt
  resolvedAt?
  resolvedByUserId?
```

## AthletesPhoto

```text
AthletesPhoto
  id
  athletesCommunityId
  objectKey                    unique internal object-storage key
  contentType
  sizeBytes
  uploadedByUserId             canonical User
  createdAt
  updatedAt
```

## AthletesCalendarEntry

```text
AthletesCalendarEntry
  id
  athletesCommunityId          canonical AthletesCommunity
  title
  description?
  location?
  startsAt                     UTC instant
  endsAt                       UTC instant; strictly after startsAt
  timezone                     valid IANA timezone captured at write time
  cancelledAt?
  createdByUserId              canonical User; internal provenance
  createdAt
  updatedAt
```

## AthletesCalendarRsvp

```text
AthletesCalendarRsvp
  id
  calendarEntryId              canonical AthletesCalendarEntry
  userId                       canonical User
  status                       GOING | MAYBE | NOT_GOING
  createdAt
  updatedAt

Unique: (calendarEntryId, userId)
```

Rules:

- Athletes records never live in `Community`, `CommunityMembership`, Team, or generic membership tables;
- creation atomically creates the AthletesCommunity and active FOUNDER membership;
- active membership means `leftAt == null`;
- active FOUNDER can manage settings, join requests, direct-adds, member removals, and moderator role changes in this foundation;
- MODERATOR authority is intentionally minimum-safe in this foundation: it may review join requests, direct-add users, and remove MEMBER records, but it may not manage settings, archive, manage founders, or manage moderators;
- MEMBER has no management authority;
- public discovery/detail is privacy-safe and independent from authenticated membership actions;
- AthletesPhoto belongs to one AthletesCommunity; PostgreSQL stores Photo Board metadata and shared object storage stores image bytes;
- only an active same-community FOUNDER may upload or delete Photo Board images;
- active same-community FOUNDER, MODERATOR, and MEMBER memberships may list/read Photo Board content; MODERATOR and MEMBER may not upload or delete; outsiders, cross-community memberships, and archived Athletes communities are denied active Photo Board access;
- accepted JPEG/PNG/WebP uploads up to 5 MiB are normalized server-side through the shared `PHOTO_STANDARD` profile to the WebP `master` variant with a maximum 2048px edge and no enlargement before object persistence, and AthletesPhoto metadata records that stored optimized descriptor;
- Founder deletion removes the canonical AthletesPhoto metadata under the Athletes lifecycle lock and creates the existing Athletes object-reconciliation OutboxEvent so Worker cleanup owns eventual object removal;
- Photo Board API metadata does not expose internal `objectKey` or `uploadedByUserId`;
- Photo Board is separate from Whistle; Photo Board bytes are never stored in Redis and Whistle body/storage behavior is unchanged;
- the current Photo Board has no captions, likes/reactions, comments/replies, albums, manual ordering, moderator/member curation, or public board;
- Founder Photo Board deletion is scoped curation authority only and does not create a generic Media ownership model or social-feed lifecycle;
- `AthletesCalendarEntry` and `AthletesCalendarRsvp` are private Athletes-owned schedule/attendance data and do not reuse Event, Play, Watch, Pitch, or Gamers lifecycle state;
- active same-community FOUNDER, MODERATOR, and MEMBER memberships may list Calendar entries; only the active same-community FOUNDER may create, edit, or cancel them;
- Calendar reads use ordinary active-member authorization and bounded interval-overlap queries without acquiring the Athletes lifecycle row lock;
- Founder Calendar create/edit/cancel mutations reuse the existing Athletes community exclusive `FOR UPDATE` lifecycle lock and recheck active Founder authority inside the same transaction;
- Athletes Calendar meeting latitude, longitude and label are stored together or all absent. The existing address stays independent. Omitted updates preserve the point and explicit null clears it inside the existing Founder transaction. Member-only directions check the current entry and membership before calculating and again before returning a route; no private point is sent as a URL parameter;
- only an active same-community Athletes member may create or change an RSVP; RSVP writes take a shared `FOR SHARE` lifecycle guard, recheck active membership and same-community/non-cancelled Calendar scope in that transaction, then upsert the one canonical row;
- independent RSVP shared guards may coexist, while archive, member removal, Calendar cancellation, and other exclusive lifecycle writers conflict with them;
- RSVP rows are retained when membership ends, but current `GOING | MAYBE | NOT_GOING` aggregate counts include only Users with an active same-community AthletesMembership (`leftAt == null`);
- cancelled entries reject new RSVP changes and use the same current-active-member count semantics; retained rows are not a cancellation-time snapshot;
- Calendar RSVP never reads from, writes to, or reuses generic `EventRsvp`/waitlist state;
- Calendar query windows are positive and capped at 45 days; list reads are additionally row-bounded with stable cursor pagination, and RSVP aggregates are computed only for entries in the returned page; `endsAt` must be later than `startsAt`;
- cancellation is one-way and idempotent: cancelled entries remain visible and cannot be edited back to active state;
- `createdByUserId` remains internal persistence provenance and is not exposed by the Calendar API projection;
- each Calendar entry stores a valid IANA timezone; frontend creation defaults to the phone/browser-resolved IANA timezone with UTC fallback when no valid device timezone is available;
- equipment, Events, marketplace, Ride/Requests/FundMe integration, ULTRAS and generic community abstractions are not part of this foundation.

## Active Athletes projection

Active Athletes is a private presentation of the existing active `AthletesMembership` list; WebSession activity never defines or filters Athletes membership.

For each member, the projection may combine:

- Athletes-owned `role` and membership identity;
- canonical Identity/UserPresentation `displayName`, `username`, and `photoUrl`;
- Identity-owned nullable user-level `lastSeenAt`, obtained only through the batched `UserLastSeenReader`.

If a User has no active, unrevoked, unexpired WebSession, `lastSeenAt` is `null` and the member remains in the list. The current UI renders that state as `No recent web activity` rather than inventing `ONLINE`, `OFFLINE`, green/red dots, Telegram-derived presence, or Redis presence. Member navigation continues to the canonical `/profile/:username` identity page; no Athletes-specific duplicate user profile/card model exists.

---

# 4. Team

## Team

```text
Team
  id
  communityId        required
  slug
  name
  motto?
  city?
  houma?
  badgeUrl?
  badgeMediaId? / badgeObjectKey? / badgeContentType? / badgeSizeBytes?
  bannerUrl?
  bannerMediaId? / bannerObjectKey? / bannerContentType? / bannerSizeBytes?
  status             ACTIVE | INACTIVE
  isPublic
  acceptingChallenges
  createdByUserId
  createdAt
  updatedAt
```

Rules:

- Team is a separate entity from Community;
- badge and banner each use exactly one source: an existing external HTTP(S) URL, one Team-owned managed image descriptor, or no image;
- `communityId` is optional; a standalone Team is represented by `communityId == null` and remains a Teams-owned entity;
- an active linked Team requires its creator to be an active Founder or Coach of that Community at creation time;
- a Community may have a maximum of one ACTIVE linked Team in V1, while multiple standalone Teams may have null `communityId`;
- persistence must not make historical/inactive Team rows impossible;
- public discovery requires `status == ACTIVE && isPublic == true`;
- Team names are presentation, never identity;
- `houma` remains the neighborhood/local-area field.

---

# 5. Team roster

## TeamPlayer

```text
TeamPlayer
  id
  teamId
  userId            required canonical HOOMA User link
  shirtNumber?
  positions[]
  joinedAt
  leftAt?
```

Rules:

- Team may exist without players;
- TeamPlayer always belongs to an existing canonical HOOMA User; no placeholder/offline roster identity exists;
- public visitors may browse Team pages without an account, but authentication/account creation is required before a protected join or membership action can create a TeamPlayer;
- `userId` is never globally unique;
- the same User may not be linked twice to the same Team roster;
- Team-specific roster data belongs on TeamPlayer; display name, username, photo, bio and other canonical presentation remain owned by User/UserPresentation and are not duplicated here;
- removal/deactivation should preserve history through `leftAt` unless an explicit delete operation is required;
- active roster membership means `leftAt == null`;
- public roster returns only data intentionally exposed by the Team public projection.

Canonical football positions should be represented by one Team player-position enum/contract, not arbitrary duplicate strings in different layers.

---

# 6. Team authority

## TeamResponsibilityAssignment

```text
TeamResponsibilityAssignment
  id
  teamId
  userId
  role               COACH | ASSISTANT
  assignedAt
  revokedAt?
```

Rules:

- only one active identical Team/User/role assignment;
- revoked history may remain;
- direct COACH has full Team authority;
- ASSISTANT role by itself grants no business capability.

## TeamCapabilityGrant

```text
TeamCapabilityGrant
  id
  teamId
  userId
  capability
  grantedByUserId
  grantedAt
  revokedAt?
```

Canonical capabilities:

```text
EDIT_TEAM
MANAGE_ROSTER
MANAGE_LINEUP
CREATE_CHALLENGE
RESPOND_TO_CHALLENGE
MANAGE_TEAM_EVENTS
```

Rules:

- only one active identical Team/User/capability grant;
- grant/revoke requires Coach-equivalent authority, never Assistant self-escalation;
- revoked history may remain.

## Effective Team authority

For an operation requiring capability `X`:

```text
Direct Team COACH
  => allowed

Active Community FOUNDER/COACH for Team.communityId
  => allowed through the explicit mature fallback policy

Direct Team ASSISTANT + active capability X
  => allowed

otherwise
  => denied
```

Community fallback authority applies only while the Team has a Community association. A standalone Team is managed through its direct Team responsibility assignments. TeamPlayers reference canonical Users and do not need Community membership in common with the Team creator or other players.

This resolution must live in one Team authorization policy/service path.

Do not use generic "managed Team" membership as proof of every capability.

---

# 7. Team lineup

## TeamLineup

```text
TeamLineup
  id
  teamId
  createdByUserId
  name
  formation
  matchFormat
  isCurrent
  isPublished
  createdAt
  updatedAt
```

## TeamLineupSlot

```text
TeamLineupSlot
  id
  lineupId
  teamPlayerId?
  role
  x                  0..100
  y                  0..100
  isStarter
  sortOrder
```

Rules:

- slots link to TeamPlayer, not directly to User;
- TeamPlayer must belong to the same Team as the lineup when assigned;
- formation is a football formation label/preset, not a replacement for actual slot coordinates;
- matchFormat supports smaller-sided football; no hardcoded eleven-player assumption;
- setting a lineup current clears prior current state transactionally;
- public API returns only `isPublished == true` lineups;
- authorized management API may return drafts/unpublished lineups;
- unpublished lineup data must not leak through public Team/Game DTOs.

---

# 8. Team challenge

## TeamChallenge

```text
TeamChallenge
  id
  challengerTeamId
  challengedTeamId
  createdByUserId
  status             PENDING | ACCEPTED | DECLINED | CANCELLED | EXPIRED
  proposedAt?
  proposedEndsAt?
  proposedVenue?
  proposedFormat?
  message?
  acceptedByUserId?
  declinedByUserId?
  cancelledByUserId?
  acceptedAt?
  declinedAt?
  cancelledAt?
  expiresAt?
  createdAt
  updatedAt
```

Rules:

- `challengerTeamId != challengedTeamId` enforced in service and database;
- only one PENDING challenge may exist for an unordered Team pair;
- challenge creation requires `CREATE_CHALLENGE` on challenger Team;
- challenged Team must be active/eligible/accepting challenges;
- accept/decline requires `RESPOND_TO_CHALLENGE` authority on challenged Team;
- cancel requires challenge authority on challenger Team;
- if `proposedEndsAt` is supplied, `proposedAt` is required and `proposedEndsAt` must be later than `proposedAt`;
- challenge timing is explicit input; Team format is never used to guess match duration;
- state transitions are atomic;
- terminal challenge states are not rewritten back to PENDING.

## Challenge visibility

Public product surfaces may show only the deliberately public match/challenge presentation required by Teams/Games.

Private management detail and leader conversation are member-authorized data.

---

# 9. Team challenge coordination

## TeamChallengeMessage

```text
TeamChallengeMessage
  id
  challengeId
  senderUserId
  senderTeamId
  body
  createdAt
```

Rules:

- available only when Challenge is ACCEPTED;
- sender Team must be one of the two participating Teams;
- sender must be Team Coach-equivalent or Assistant with `RESPOND_TO_CHALLENGE` for sender Team;
- ordinary Player/Member/public caller cannot read or write;
- message belongs to this match-coordination context only;
- no general public Team chat is implied.

---

# 10. TeamGame

## TeamGame

```text
TeamGame
  id
  kind               CHALLENGE | INTERNAL
  format             FootballFormat
  challengeId?       unique, required for CHALLENGE
  homeTeamId
  awayTeamId
  scheduledAt?
  endsAt?
  venueName?
  status             SCHEDULING | CONFIRMED | COMPLETED | CANCELLED | ABANDONED
  createdAt
  updatedAt
```

Rules:

- accepting a Challenge creates/gets exactly one TeamGame;
- creation is idempotent;
- accepted challenge timing is copied into the canonical TeamGame as `scheduledAt` and `endsAt`;
- missing or incomplete timing remains `SCHEDULING`; never invent date/time/duration/venue;
- the current challenge-acceptance path transitions a Game to `CONFIRMED` only when both explicit `scheduledAt` and `endsAt` exist;
- `endsAt` is canonical timing truth for live read models such as HOOMA NOW; consumers must not infer duration from football format;
- public Game DTO excludes private leader messages;
- public upcoming Game sorting uses scheduled date/time where present; unscheduled accepted Games are grouped as scheduling rather than assigned fake times.

- `CHALLENGE` games have a Challenge and two distinct Teams; `INTERNAL` games have no Challenge and the same Team on both sides (database check `TeamGame_kind_shape_check`); `format` is copied from the Challenge on acceptance;
- game squads are `TeamGameParticipant` rows (unique per game and User, one side only; `TEAM_PLAYER` or one-match `GUEST`), and game-scoped formations are `TeamGameFormation` with slots and bench referencing participants, at most one current editable version per game side; these never overwrite the Team-wide `TeamLineup`;
- attendance is `TeamGameCheckIn` (unique per game and User, optional coordinates), written only for squad participants inside the shared matchday check-in window;
- Team discipline is `TeamDisciplineCard` (YELLOW or RED, per Team and User, voided never deleted); a Red records `suspendedUntil` and the two Yellows it consumed. It is Teams-owned and independent of Identity sanctions and Pitch warnings;
- schedule negotiation is `TeamGameScheduleProposal` (one PENDING per game); an accepted proposal is the only writer of a game's agreed kickoff after creation;
- Teams owns TeamGame cancellation and completion. Untracked games complete through the Worker when the shared matchday closes. For a tracked game, the final whistle opens provisional review. The TeamGame completes in the transaction that seals its Officiating report and writes the official result.
- `TeamGameOfficiatingAgreement` is Teams-owned and exists only for two-Team Challenges. One authorized coach from each side consents to the same referee and independent reviewer. The referee accepts before kickoff. Teams freezes the eligible lineups under the TeamGame lock. A replacement reviewer requires approval from both sides. The reviewer can resolve an abandonment request before the final whistle.
- The assigned, accepted referee records the real pre-match toss and a supported rules selection in the canonical Officiating Board. Tournament continues to own competition resolution and extra-time rules, Team Game owns approved team sheets, and Play owns its published formation and eligible participants. Readiness never starts the clock. Kickoff revalidates the owner’s state and freezes the selected rules revision with the server clock anchor in one transaction; live Boards keep their original snapshot. Preparation retries are bound to the authenticated official and command key; they do not rewrite the toss or start play. The pre-match toss sets first-half attacking ends and kickoff, with ends and kickoff reversed for the second half. It is independent of any knockout advancement tiebreak.
- Live Board timing presents the server’s measured stoppage and announced minimum separately. An authoritative second-half restart retains actual first-half elapsed time and installs its own anchor; the public clock can display the scheduled minute plus true period overrun without carrying first-half overrun into second-half added time. Legacy boards with no second-half offset retain their cumulative clock. A timed interval may reach zero while the match stays stopped until an authorized explicit restart. Whistling full time ends play and opens review when appropriate; it does not confirm an official result.
- Officiating anchors the clock and deadlines to server time. The current announced added-time minimum resets only at an explicit period restart; nullable per-period minimums remain in the same clock row, separate from measured stoppage (forward migration `20261216130000_officiating_period_announcements`). Legacy unknown history remains null. Emergency pause freezes the clock and preserves the unused portion of the kickoff deadline. An expired playing deadline triggers the automatic final whistle. A tied knockout waits in a persisted 15-minute decision window before review; without continuation or penalties, the Worker compares current-match goals, red cards, yellow cards and fouls, then records a secure coin toss if still tied. The report preserves the genuine score, advancement winner, method and comparison evidence. The Board then persists the two-hour review deadline. Manual seal and Worker seal share the owner-first lock. Teams and Tournaments own official projections and bracket advancement, which update only at sealing. League draws remain draws.
- guest invitations are Teams-owned `TeamGameGuestInvite` (one row per game and invited User, side-scoped, `PENDING`/`ACCEPTED`/`DECLINED`/`CANCELLED`); only the invitee's acceptance creates (or restores) the one-match `GUEST` `TeamGameParticipant`, and a guest never counts toward Challenge readiness;
- REF-P07 owner decision (2026-12-16): external participants are permitted only in private referee fixtures, Play/friendly matches and explicitly enabled standalone/non-competition TeamGame squads. Official knockout and league Tournaments require registered TeamPlayers. Neither external participants nor invited guests contribute to TeamChallenge readiness. The existing registered-account `GUEST` invitation and match-specific Challenge lineup remain distinct from external participants.
- External registration is fixture-local: an authorized owner-referee records a nickname and optional shirt number, and attests pre-kickoff consent to participate and share the chosen label and recorded events with signed-in HOOMA viewers, from the participant or their guardian if a minor. The standalone roster may include an explicit, consented active HOOMA username for a new participant; attribution still uses the fixture-local identity and label, never the account's profile or Team membership. No User, UserPresentation or TeamPlayer is created. Roster adds share the fixture-first lock and close at kickoff. Goals, assists, cards, fouls and substitutions belong only to the canonical Officiating timeline/report, without public profiles, career records or cross-match aggregation. The independent random share token gives guests only Home/Away names, date, recorded score once started, and redacted `#N` labels. Authenticated viewers with the same link can see team totals and the label-only timeline. Only the owner may open the share view by internal fixture ID. Redaction clears the display name and any account link without changing the local participant ID, shirt number, score or sporting history. Never link historical external records to new accounts by name.
- Authorization and ownership: fixture creation, editing, kickoff, event recording, substitution, report sealing and participant-label redaction remain restricted to the authenticated owning referee. Share reads use a separate server-owned projection and never grant Board authority. Private scores, timelines and reports remain Officiating-owned and are excluded from Tournament brackets, League standings, TeamChallenge readiness and TeamGame projections.
- Hire on an opted-in referee's public profile or directory card hands an existing match to its canonical organizer or coach appointment flow. A request for a new private match is Officiating-owned consent between the requester and selected referee, not a fixture, fee, or venue booking. Only the selected referee can accept or decline, and only the requester can withdraw a pending request. Once accepted, the referee explicitly creates one private fixture in the same transaction that binds it to the request. Requesters see the outcome, never the internal fixture ID, share token, or Board authority. Only these two accounts can read the request.
- Private sides select a currently public Team or enter an external name, independently. Officiating saves only the Team-owned name and crest reference returned at fixture creation; it does not retain a Team relationship or import membership. Managed crest references are pinned to the version selected: if the original is replaced or no longer public, it is unavailable instead of displaying the new crest. Existing Team media retention and deletion are unchanged. The guest teaser still contains no crest or participant identity.
- Match Whistle has no Teams table: Global Whistle owns `WhistleMetadata` rows with context `TEAM_GAME` (contextId = `TeamGame.id`) and Redis-only bodies. Teams owns eligibility and the live window (`matchdayChatWindow`); `TEAM_GAME` is not exposed through the generic `/whistles` context routes.
- Team Room has no Teams table: it is the global Whistle `TEAM` context (contextId = `Team.id`, Redis-only bodies, `WhistleMetadata` in PostgreSQL). Teams owns access through `TeamDisciplineService.requireTeamRoomAccess` (Team viewers; an active Team Red suspends only this room), exposed to Whistle as a narrow authorizer port adapted in the Teams HTTP layer.
- `TeamChallengeMessage.senderTeamId` records which Team an author spoke for; historical rows stay NULL and are never inferred;
- game child rows are deleted only with their TeamGame; ordinary Team archive does not remove match history.

---

# 11. Event / Play

## Event

The current creation path supports:

```text
PLAY | WATCH
```

WATCH uses one approved canonical Place. Match details remain in `WatchEventDetails`; its optional
team logos retain independent side-specific media descriptors and cleanup references. Cultural
details remain in `WatchCulturalEventDetails`. The Cultural details row owns its optional poster,
including nullable managed-media identity and descriptor fields. Place gallery media and the
`WATCH_TOP` PageBanner remain separate owners.

Canonical Event lifecycle:

```text
PUBLISHED | CANCELLED | COMPLETED
```

Managed Cultural posters use one `PHOTO_STANDARD` WebP master under the configured-scope
`WATCH_MEDIA` namespace with Event authorization, pre-PUT reconciliation intent, transactional
adoption and reference-safe Worker cleanup. Existing external poster URLs remain compatible.
Match team-logo media remains a separate future packet rather than a generic Event-media owner.

Core Event properties:

```text
id
communityId
createdByUserId
type               PLAY | WATCH
status
title
description?
startsAt
endsAt?
timezone
venueName?
address?
capacity?
waitlistEnabled
entryFeeMinor
currency
createdAt
updatedAt
```

Current paid Event execution is not enabled until Payments exists. A request requiring unsupported payment behavior must fail explicitly rather than creating fake paid state.

## PlayPlayerListing

Player-looking discovery is a Play-owned durable concept separate from Event, Team, Community, and Gamers membership.

```text
PlayPlayerListing
  id
  userId             unique canonical HOOMA User owner
  isPublished        boolean: discoverable in public Play discovery
  lookingForGame     boolean: independent intention (Find a Game)
  lookingForTeam     boolean: independent intention (Find a Team)
  lookingFor         retired exclusive value, nullable, no longer read or written
  createdAt
  updatedAt
```

Rules:

- one canonical listing per User;
- an authenticated canonical User may create/update/remove the listing even with no Team, Community, ULTRAS, or Gamer membership;
- public discovery is privacy-safe and projects only deliberately public listing state plus canonical UserPresentation fields;
- `userId` is ownership data and is not exposed by the public listing projection;
- display name, username, photo and bio remain owned by User/UserPresentation and are never duplicated into PlayPlayerListing;
- updating reuses the same canonical listing rather than creating parallel posts; publication and each intention are set per field (never a whole-row replace), so changing one never overwrites another; withdrawing sets `isPublished = false` and keeps the intentions; a row first created by an intention change is unpublished;
- only `isPublished` listings are discoverable or resolvable as invite and offer targets; `lookingFor` is dropped together with the compatibility adapter for older cached clients (the exclusive `PUT` and the derived `lookingFor` response field);
- PlayPlayerListing does not create Event, Team, Community, GamerProfile, or shadow membership records.

## TeamPlayerOffer recruitment handoff

`TeamPlayerOffer` remains a Teams-owned durable lifecycle even when the action begins on the Play Players feed.

```text
TeamPlayerOffer
  id
  teamId
  targetUserId
  offeredByUserId
  message?
  status             PENDING | ACCEPTED | DECLINED
  createdAt
  respondedAt?
  updatedAt
```

Rules:

- Play resolves a published `PlayPlayerListing` with `lookingForTeam` active to its canonical target User and passes that target through a narrow application boundary; Teams infrastructure must not query Play-owned persistence directly;
- Teams authorizes the actor with its canonical `MANAGE_ROSTER` policy and owns offer persistence;
- one canonical offer identity exists per Team/target User and resend reuses that identity according to Team lifecycle policy;
- acceptance creates or reactivates the canonical TeamPlayer through Teams; decline does not create roster membership;
- Play persists no duplicate offer state and public Play discovery never exposes target User IDs for this workflow.

## EventPlayerInvite

Game invitations are Events-owned durable state reached through Play discovery orchestration.

```text
EventPlayerInvite
  id
  eventId
  targetUserId
  invitedByUserId
  status             PENDING | ACCEPTED | DECLINED | CANCELLED
  createdAt
  respondedAt?
  updatedAt
```

Rules:

- one canonical invitation identity exists per Event/target User;
- Play resolves only a published `PlayPlayerListing` with `lookingForGame` active and passes the canonical target User to Events through a narrow application boundary;
- only a manager authorized by the existing Event management policy may invite, and only to a `PUBLISHED` `PLAY` Event;
- sending an invitation never creates an RSVP;
- only the target User may accept or decline;
- acceptance and RSVP allocation occur in one transaction using the same row-locked capacity/waitlist policy as ordinary Event Join;
- Event cancellation or completion closes pending invitations as `CANCELLED`;
- Play persists no duplicate invitation state and maps owning-domain pending records back to current listing IDs only for authenticated action readback.

---

# 12. PlayEventDetails

```text
PlayEventDetails
  eventId
  pitchType
  skillLevel
  format
  visibility: OPEN | PRIVATE
  reconfirmationEnabled   -- organiser opt-in, default false
  lineupManagerUserId     -- optional joined player the organizer lets edit the lineup
  venueLatitude           -- optional exact pin of an Other location game; with venueLongitude or neither
  venueLongitude          -- cleared when the address changes; never present for a HOOMA Pitch game
```

Play-specific fields belong here or in the canonical Play/Event contract rather than contaminating unrelated future Watch details. `visibility` is match-owned Play policy: `OPEN` is visible through authenticated Play Open Matches, while `PRIVATE` is hidden from unrelated accounts and direct IDs. Community privacy remains Community-owned and does not decide Play match discovery or grant private Community access to match viewers.

---

# 13. Event RSVP / waitlist

## EventRsvp

```text
EventRsvp
  id
  eventId
  userId
  status
  waitlistSequence?
  checkedInAt?
  reconfirmedAt?          -- optional player reconfirmation; cleared on cancel/rejoin
  createdAt
  updatedAt
```

Current statuses must support at least confirmed/waitlisted/cancelled/attended/no-show semantics required by implemented behavior.

Rules:

- one canonical RSVP per Event/User;
- capacity decision occurs transactionally with a database row lock or equivalent safe mechanism;
- simultaneous RSVP requests cannot overbook capacity;
- leaving/cancelling promotes next eligible waitlisted participant transactionally;
- frontend going counts are projections, never concurrency authority.

---

# 14. Event Formation

## Formation

```text
Formation
  id
  eventId
  createdByUserId
  name
  format
  published
  createdAt
  updatedAt
```

## FormationSlot

```text
FormationSlot
  id
  formationId
  userId?
  team              A | B
  position
  label
  x                 0..100
  y                 0..100
```

Rules:

- Event formation is separate from Team lineup;
- coordinates are normalized;
- participant eligibility and organizer authority are server-side.

---

# 15. Event check-in

## EventCheckIn

```text
EventCheckIn
  id
  eventId
  userId
  latitude?
  longitude?
  createdAt
```

Rules:

- one check-in per Event/User;
- check-in authorization and timing follow Event service policy;
- `EventRsvp.status = NO_SHOW` is written only by the Events service when the creator or an authorized Community coach records a confirmed, not-attended player within 24 hours after the game ends (start when no end is set); the same actors may restore it to `CONFIRMED` within that window; `ATTENDED` is never overwritten and the player cannot cancel or rejoin over it; no audit row, sanction or public projection is attached;
- `EventShare` is the Events-owned, revocable share link of a Play game: `tokenHash` (SHA-256, unique; the raw token is shown once and never stored), `eventId` (cascade), `createdByUserId`, `revokedAt`. At most one active link per game; the public projection excludes roster, organiser, fee, exact address and, for an invite-only game, the game id.
- no public leakage of precise private location beyond intended product behavior.

---

# 16. Temporary Event chat

## EventChatRoom

```text
EventChatRoom
  id
  eventId            unique
  opensAt
  closesAt
  createdAt
```

## EventChatMessage

```text
EventChatMessage
  id
  roomId
  userId
  body
  createdAt
  expiresAt
```

Rules:

- Event participation/authorization gates access;
- room has an explicit temporary window;
- expired messages are excluded from reads;
- Worker owns durable cleanup of expired rows once cleanup execution is enabled;
- Events cannot be marked fully complete until cleanup ownership is implemented and tested;
- this chat is separate from Whistle and from Team challenge coordination;
- the later Play communication direction is Event Whistle Board through the shared Whistle engine; Event Chat removal is a separate cleanup/migration slice.

---

# 17. Whistle

Whistle is one shared transient signal engine. PostgreSQL owns metadata only:

```text
WhistleMetadata
  id
  authorUserId
  contextType        COMMUNITY | EVENT | TEAM | RIDE | RIDE_PARTICIPATION | RIDE_REQUEST_RESPONSE | ULTRAS | GAMER_SQUAD | GAMER_DIRECT | USER_DIRECT
  contextId
  createdAt
  expiresAt
```

There is deliberately **no body column**.

Current rules:

- body lives only in Redis transient storage;
- maximum body length is 33 Unicode grapheme clusters, enforced server-side;
- each User may create at most 11 Whistles per UTC calendar day **globally across every enabled context** (implemented behavior; an owner-approved local-time direction is implemented only in the open, unmerged Notifications candidate (#573, which adds a `WhistleQuota` record) and is not merged or released — see ADR-040);
- quota enforcement is concurrency-safe at the durable metadata boundary;
- the Whistle session is the UTC calendar day from `00:00 UTC` to the next `00:00 UTC`;
- every Whistle expires at the next UTC midnight, not 24 hours after its individual creation time;
- unused daily quota never carries over; every new UTC day begins with all 11 sends available;
- authorized context members receive Whistle bodies directly in the feed; there is no Reveal operation or per-viewer reveal/seen state;
- Redis body TTL is the remaining lifetime until the next UTC midnight;
- expired PostgreSQL metadata is deleted by the Worker Whistle cleanup path and is not permanent Whistle history;
- product visibility and quota reset take effect at UTC midnight even when physical PostgreSQL cleanup occurs later;
- `COMMUNITY` requires active Community membership;
- `EVENT` uses the existing Event member-content authorization boundary;
- `GAMER_DIRECT` uses its dedicated Gamer-specific server-derived direct-pair authorization and is never accepted through the generic raw-context route;
- `USER_DIRECT` is available only between two distinct authenticated canonical HOOMA Users through dedicated username-targeted routes;
- for `USER_DIRECT`, Identity owns username normalization and canonical User resolution, while Whistle receives only the resolved User identity through a narrow reader port;
- the `USER_DIRECT` context identity is the deterministic unordered pair of the two canonical User IDs, so reciprocal callers resolve to the same pair and username changes do not redefine that pair;
- clients never supply `senderUserId`, `targetUserId`, raw `contextId`, `pairKey`, or `contextType` for `USER_DIRECT` construction;
- `USER_DIRECT` is not accepted through `/api/v1/whistles/contexts/:contextType/:contextId`;
- no pair table, DirectMessage, Conversation, inbox, or second Whistle-body store exists for User Direct;
- `RIDE` is enabled through Ride-owned server-side read/post authorization injected into the shared Whistle service; `TEAM`, `ULTRAS`, and `GAMER_SQUAD` remain disabled until their context-specific authorization slices are deliberately implemented;
- Whistle body content must never be copied into PostgreSQL, AuditLog metadata, OutboxEvent payloads, durable notifications, analytics, URLs, query strings, or server logs;
- Redis is disposable transient infrastructure; PostgreSQL metadata remains the durable source for quota/context indexes and expiry projections.
- existing direct-user and legacy Ride notification intent is metadata-only and commits with Whistle metadata/quota enforcement in the existing Outbox; Worker retry/upsert preserves the same recipient and notification read state; private coordination contexts remain silent;
- a transaction exception can have an uncertain commit outcome: retain the Redis body until its UTC expiry instead of destructive compensation. Redis loss can leave committed metadata/quota/intent without a body, and no durable body fallback is permitted; send acknowledgement ambiguity is not solved by notification delivery deduplication.

Redis keys are infrastructure details, not canonical product identity. Losing Redis may make remaining transient bodies unavailable; it must never cause a fallback to durable body storage.

---

# 18. Public/member boundary

Public reads:

```text
/api/public/v1/*
```

Authenticated/private actions:

```text
/api/v1/*
```

API request throttling is an infrastructure boundary over both public and member API route groups. Counters live in Redis so limits are shared across API instances. The API must not add PostgreSQL rate-limit tables or process-local `Map` counters as the limiting authority.

Global Platform Admin:

```text
/api/v1/admin/*
```

Rules:

- public Team DTO never includes unpublished lineup;
- public Game DTO never includes leader coordination messages;
- member management DTO may expose only data the authenticated principal is authorized to manage;
- Whistle Community, Event, Gamer Direct, and User Direct reads/sends are authenticated and server-authorized operations;
- UI hiding is not authorization.

---

# 19. Gamers current vertical-slice boundary

Gamers is an implemented independent domain. Current source includes the persisted game catalog, game-specific GamerProfile identity, privacy-safe discovery/HUD presentation, human challenge lifecycle, canonical Match Cards, global Arena projection, direct Gamer Whistle authorization, and the bounded EA SPORTS FC Mobile match-session bridge without coupling Gamers to football Team/Play challenge models.

Current canonical ownership is:

```text
Gamers domain
  -> GamerGameRepository port
  -> GamerProfileRepository port
  -> GamerChallengeRepository port
  -> GamerService
  -> Gamer public/member routers
  -> PrismaGamerGameRepository
  -> PrismaGamerProfileRepository
  -> PrismaGamerChallengeRepository
  -> PostgreSQL
  -> shared Web/Telegram Gamers frontend projection
```

## GamerGame

```text
GamerGame
  id
  slug              unique
  name
  normalizedName    unique
  status            ACTIVE | INACTIVE
  createdByUserId?
  createdAt
  updatedAt
```

G1 rules remain canonical:

- PostgreSQL is the only game-catalog source of truth; there is no hardcoded bootstrap catalog or frontend game array;
- the launch catalog is persisted by migration and currently seeds `EA SPORTS FC Mobile` and the generic canonical `Ludo` entry;
- public clients may list active games and read an active game by slug under `/api/public/v1/gamers/*`;
- authenticated Users may contribute a missing game through `/api/v1/gamers/games`;
- user-created games remain the same canonical `GamerGame` entity as seeded games; there is no parallel community-game table;
- obvious duplicate names are normalized before creation and rejected, with a database unique constraint providing concurrency-safe protection;
- ambiguous or merely similar names are never silently fuzzy-merged;
- `createdByUserId` records the contributing User when applicable without making that User the owner of catalog truth;
- Platform Admin may later curate, rename, merge or deactivate catalog spam through its own authorized slice; G1 does not create an Admin catalog UI;
- the shared `/gamers` page is used by both Web and Telegram delivery and reads/writes only through the canonical Gamers API.

## GamerProfile

```text
GamerProfile
  id
  userId
  gameId
  handle
  openToChallenge
  createdAt
  updatedAt

Unique: (userId, gameId)
```

G2/G3 profile rules:

- one canonical HOOMA `User` may have at most one GamerProfile for a given GamerGame;
- GamerProfile is game-specific identity and participation state, never a second User identity;
- the game handle belongs to GamerProfile, while canonical username, display name, photo, and bio remain owned by User/UserPresentation;
- the same User may have separate GamerProfiles and handles for different games;
- only profiles with `openToChallenge == true` appear in public player discovery, shown as open to Whistle;
- public Challenger cards expose only GamerProfile `id`, game `handle`, and the canonical public presentation required by the card;
- Gamers discovery uses the shared Gamer HUD card rather than a second Gamer-specific public profile system; canonical HOOMA identity remains available through `/profile/:username` where navigation is provided;
- neither public projection exposes canonical `userId`, internal `gameId`, GamerProfile timestamps, login credentials, email, sessions, or other private account data;
- authenticated member routes may read/update only the current User’s GamerProfile for the requested game;
- profile/discovery operations require an ACTIVE GamerGame; missing or inactive games are rejected rather than creating orphan/hidden profile state;
- handle input is normalized for Unicode compatibility, trimmed, and internal whitespace collapsed before persistence;
- public discovery never invents `ONLINE` presence or other telemetry HOOMA does not own.

## GamerChallenge

```text
GamerChallenge
  id
  gameId
  challengerProfileId
  challengedProfileId
  pairKey
  status             PENDING | ACCEPTED | DECLINED | CANCELLED
  createdAt
  respondedAt?
  cancelledAt?
  updatedAt
```

G3 challenge rules:

- GamerChallenge belongs only to Gamers; it never reuses TeamChallenge, TeamGame, Play Event, Team membership, Team authority, or football challenge tables;
- challenger and challenged identities are GamerProfile records in the same ACTIVE GamerGame;
- self-challenge is forbidden in service policy and by a PostgreSQL check constraint;
- creation is closed (ADR-094): the create route answers 410 `GAMER_CHALLENGES_CLOSED`. Existing rows keep every rule below;
- `pairKey` is derived from the two GamerProfile ids in deterministic sorted order and therefore represents an unordered pair;
- PostgreSQL owns concurrency safety through a partial unique index on `(gameId, pairKey)` while `status == PENDING`, so same-direction and reverse-direction simultaneous requests cannot create two unresolved challenges;
- only the challenged GamerProfile’s canonical User may accept or decline a PENDING challenge;
- only the challenger GamerProfile’s canonical User may cancel a PENDING challenge;
- repeating the same already-completed action is idempotent; incompatible terminal rewrites are rejected;
- G3 challenge status transitions remain `PENDING -> ACCEPTED | DECLINED | CANCELLED`. Accepted EA SPORTS FC Mobile challenges may additionally enter the implemented match-session verification bridge described below; this does not create a second challenge identity.

## Match Card and Arena

- The new sporting Arena is a separate domain from this historical Gamers Arena projection. `/gamers` is its direct entry point and opens on HOOMA Arena. The four primary sections are Gladiators, Challengers, Arena and Champions Board. Private enrollment lives in Gladiators. A separate Gaming history & games link opens the legacy views, and existing game and challenge URLs continue to resolve. Global navigation stays hidden by product direction.
- `ArenaEnrollment` persists only explicitly consented sport preferences and an optional nickname, private unless `shownAt` is set. `shownAt` is the athlete's own choice to be listed in Gladiators; empty means hidden. Enrollment does not establish ATHLETE identity, sporting affiliation, eligibility, ranking, or result. Withdrawal clears the nickname, sport preferences and `shownAt`, and makes the member's public challenges private. Signing up as an Athlete makes two separate writes: this enrollment, and the ATHLETE identity through Identity.
- `ArenaChallenge` holds what two athletes agreed on: `ruleSet`, `amount` (metres or rounds, when the rule set has a choice) `startsAt` and `place`. `ARENA_RULE_SETS` in `@hooma/contracts/arena` is the one owner of each rule set's sport, measure and offered amounts. A rule set never changes once used; a different rule is a new version.
- `ArenaChallenge.visibility` is `PRIVATE` unless both athletes chose `PUBLIC`: one when sending, the other when accepting. It only ever moves from `PUBLIC` to `PRIVATE`. A challenge that is `PUBLIC` but not yet accepted is an offer and is not public.
- `ArenaPublicService` is the only reader for people who are not party to the data (`/api/public/v1/arena`). It returns what athletes chose to show, never a User id, time or place. Identity's `readPublicAthletes` supplies names and photos and leaves out banned and closed accounts.
- Suggesting another time closes the PENDING challenge as DECLINED and creates a new one with the two athletes exchanged, in one transaction. A challenge is never edited.
- `ArenaChallengeResultProposal` stores one score per athlete in the measure of the rule set: a count, seconds, or 1 for the winner of a match. The columns keep their first names, `challengerRepetitions` and `challengedRepetitions`; the code calls them scores. Head-to-head records compare only the same pair, rule set and amount.
- Keep `GamerChallenge`, `GamerMatchSession`, EA SPORTS FC Mobile verification, and all historical Gamer results within Gamers. They are not sporting challenges, sessions, or achievements. MIZAN's Tournament facts remain read-only and Tournament-owned.
- Public sporting participant presentation must use an Identity-owned read that enforces visibility server-side. `IdentityService.publicProfile()` currently looks up by username and returns presentation data without applying a profile-wide visibility preference, so it is not sufficient authorization for Arena discovery or opponent presentation.

- an ACCEPTED GamerChallenge is the canonical G3 Match Card; there is deliberately no `GamerMatch` table or duplicate accepted-match identity;
- Arena is a member projection of the current User’s GamerChallenges for the selected game, not a persistence table;
- incoming PENDING challenges expose Accept/Reject actions to the challenged User; outgoing PENDING challenges expose Cancel to the challenger;
- accepted challenges render as Match Cards linking both public Gamer profiles;
- actual gameplay remains external to HOOMA; HOOMA does not claim game-server telemetry or presence;
- SQUADS and RANKINGS remain unavailable until their dedicated slices are implemented truthfully;
- generic ranking calculation, GamerSquad, Gamer Squad Whistle authorization, and global Gamer chat/feed remain future work.

## Training card

- Training is its own domain, separate from Arena, Gamers and Officiating. It owns `TrainingSet` and `TrainingSession`; no other domain reads or writes them, and they create no result, ranking or public record.
- `TrainingSession` copies the name, exercises and rounds it was trained with, so it does not refer to a `TrainingSet`. `(userId, idempotencyKey)` stores a repeated save once. The newest 365 per athlete are kept; older ones go in the transaction that adds one.
- A run result may carry `distanceMeters` and `splitSeconds`. They are totals: the route is never sent to the server, and the contract drops any position that comes with them. `packages/frontend/src/training/run-track.ts` owns distance, splits and pace, and uses the shared `geographicDistanceKm`; `run-plan.ts` owns the "First 5 km" plan.
- The client names a new `TrainingSet` with a UUID, so its save can be repeated. An id that belongs to another athlete reads as not found. An athlete-scoped transaction lock holds the limits of 30 sets and 365 sessions.
- Times come from the athlete's phone. A session that ends before it starts or lasts over 24 hours is refused. One from a clock that runs ahead is moved back to the present and keeps its length.
- The training in progress and unsent saves live in the browser's storage under the account id.
- `packages/frontend/src/training/exercises.ts` owns the built-in exercises and `routines.ts` the routines made from them. The contract holds only the exercise ids. `figure/poses.ts` owns which pictures show an exercise; the files are in `apps/web/public/training`, and a changed picture gets a new name because phones keep the ones they have shown.
- The browser also keeps the id of the last account the server confirmed (`hooma-offline-owner`). While the server cannot be reached it names whose training this is. It is not a session: no request carries it, and unsent saves go out only once the server confirms that account.

## EA SPORTS FC Mobile match-session bridge

For accepted EA SPORTS FC Mobile challenges only, the live implementation adds one `GamerMatchSession` keyed one-to-one by the canonical accepted `GamerChallenge`.

```text
GamerMatchSession
  id
  challengeId          unique
  status               WAITING_FOR_CODE | IN_PROGRESS | PENDING_VERIFICATION | VERIFIED | DISPUTED | VOIDED
  roomCode?
  submissionDeadline?
  finalChallengerScore?
  finalChallengedScore?
  winnerSide?
  resolution?
  resolvedAt?
  moderatorNotes?
  createdAt
  updatedAt

GamerMatchSubmission
  id
  matchSessionId
  side                  CHALLENGER | CHALLENGED
  challengerScore
  challengedScore
  proofObjectKey
  proofContentType
  proofSizeBytes
  submittedAt
  updatedAt

Unique: (matchSessionId, side)
```

Rules:

- only participants in the accepted EA FC challenge may access the match session;
- the challenger is the room host and is the only participant allowed to publish the room code;
- each participant submits a score from their own perspective; the API converts it to canonical challenger/challenged coordinates;
- proof accepts JPEG/PNG/WebP up to 5 MiB and stores bytes in object storage, with only object metadata in PostgreSQL;
- aligned scorecards reconcile to `VERIFIED`; conflicting scorecards become `DISPUTED`; a single scorecard may verify after the implemented timeout;
- only `PLATFORM_ADMIN` may resolve or void disputes, with durable audit evidence;
- the bridge does not claim to create the external game lobby or retrieve authoritative gameplay telemetry from EA.

---

# 20. Pitch canonical Place capability

Pitch is an implemented current product over canonical Place.

Canonical Pitch ownership is:

```text
Place
  -> physical identity, country/timezone, contact, and PlaceImage[]
  -> PlaceOwnership / PlaceOwnershipClaim
  -> PlaceCapability(kind=PITCH)
       = current approved/public Pitch profile and hourly pricing
  -> PlaceCapabilityApplication(kind=PITCH)
       = verified-owner proposed Pitch profile/pricing update
```

Rules:

- `Place` is the only physical venue record;
- `Place.countryCode` and `Place.timezone` are nullable canonical physical-venue facts. They are set only from an explicit verified-owner update, never inferred from locale, coordinates, or device settings; historical Places stay null until supplied;
- the Places-owned venue-location update validates assigned uppercase ISO 3166-1 alpha-2 and a runtime-supported IANA time-zone identifier, locks and rechecks active approved Place ownership, and audits the before/after values. Pitch management initiates this update; generic Place editing does not acquire a second location workflow;
- a Pitch without both venue fields remains discoverable but is not ready for schedule or availability calculations. Booking-local time calculations use the venue's IANA time zone, not the device zone; the booking schedule layer must define DST gaps, overlaps, and cross-midnight behavior before availability is enabled;
- `Place.phone`, `Place.email`, and `Place.websiteUrl` are the single contact authority for Pitch;
- `PlaceImage[]` is the runtime image authority; nullable internal `PlaceImage.objectKey` records the exact typed key for new managed uploads and is absent from public Place image DTOs;
- existing-gallery mutations acquire the canonical Place row lock before gallery reads and hold it through transaction completion; the existing unique `(placeId, sortOrder)` constraint and two-phase ordering remain intact;
- new managed Place uploads use shared `PHOTO_STANDARD` master-only processing and typed configured-scope `PLACE_PHOTO` object keys; historical nullable-key rows retain the exact `place-images/{placeId}/{imageId}` delivery and cleanup fallback without backfill;
- managed Place image cleanup uses `place.image.reconcile-object` OutboxEvent payloads containing `placeId`, `imageId`, and the exact persisted typed key or historical fallback key;
- upload intents use image ID as event ID and a one-hour reconciliation grace period; gallery attachment consumes an unexpired PENDING intent with zero prior retry attempts and an exactly matching key payload in the same transaction as insertion, while failed/abandoned writes retain cleanup ownership;
- atomic one-for-one replacement creates a new immutable `PlaceImage.id` at the previous image's sort position inside the canonical Place lock and commits the old managed-object cleanup intent with that transition; upload replacement consumes an unexpired unclaimed prepared intent inside the transaction and rejects a stale target without retiring the old image;
  - managed gallery deletion atomically creates the cleanup event; external URLs do not create physical cleanup;
- the Places Worker handler accepts only the exact historical key or configured-scope typed `master.webp` key for the same Place/image identity, refuses mismatches, and skips objects still referenced by persisted key, canonical gallery identity or delivery URL; existing Outbox leases, backoff and FAILED records retain retry/recovery semantics;
- `PlaceCapability(kind=PITCH)` owns the current approved Pitch summary; prices belong only to field pricing (`PitchResource.baseRateMinor` + `PitchRateRule`). The capability/application `hourlyRateMinor`/`currency` columns are retained, unwritten legacy history pending a separately authorized drop;
- a Pitch suggestion creates pending Place + pending PITCH capability (no price is submitted);
- approval of a community suggestion does not grant Place ownership to the suggester;
- first-time capability onboarding on an existing Place requires verified Place ownership and App Admin review through `PlaceCapabilityApplication(kind=PITCH)`;
- once a Pitch capability is approved on an active Place, only an active verified Place owner may directly update the Pitch-owned summary/hourly price/currency; the operation is transactionally authorized and audited, and App Admin profile access stays read-only;
- `PlaceCapabilityApplication(kind=PITCH)` contains Pitch-owned first-capability or historical review data only and must not duplicate Place contact; existing pending/approved/rejected rows and moderation metadata are immutable history;
- a pending Pitch application blocks direct owner updates for that Place until review resolves; direct updates never create a parallel application or allow a stale pending review to overwrite a newer owner change;
- public Pitch projection requires complete supported hourly pricing and never invents fallback pricing.
- `submissionOrigin` and `suggestedByUserId` remain immutable provenance. The effective directory source is derived from active `PlaceOwnership` first and falls back to the original origin; a By Owner origin alone is not evidence of verified ownership. Directory, detail, and availability search use this same current-ownership projection;
- before any active verified owner exists, Places permits the original publisher to edit public Place metadata, and Pitch permits that publisher to edit only the approved Pitch summary. Each domain enforces its own write under the Places-owned ownership-lifecycle row lock; publisher access does not grant Pitch resource, rate, schedule, booking, private booking read, or receipt authority. When another verified owner exists, publisher edits are rejected and attribution is retained;
- public Pitch month calendar returns per-date open-slot count/status; its selected-day calendar is a Pitch-owned schedule projection with `AVAILABLE`, `OCCUPIED`, `BLOCKED`, `ELAPSED`, `UNAVAILABLE`, and `CLOSED` states. Only available selected-day slots expose resolved hourly rate, full slot price, and currency. Neither public projection exposes booking IDs, customer identity, payment facts, or internal block reasons. Both derive eligibility from current Pitch schedules, rate rules, active conflicts, venue timezone, and the canonical quote policy; selected-resource availability search constrains the repository query to that resource. Calendar reservation still uses the existing quote and booking authority, while booked amounts remain persisted quote snapshots.

`PitchBooking` is the single authority for Pitch reservation and manual receipt state. A positive
server-quoted booking records one supported arrangement
(`CASH` or `PAY_BY_PHONE`) and starts
`UNPAID`; zero-price bookings have no method and are `NOT_REQUIRED`. Payment happens directly
between customer and verified Place owner outside HOOMA. Only that verified owner may assert
`PAID`; the customer cannot change receipt status. Pitch does not create payment intents,
transactions, provider callbacks, settlement records or a duplicate Payments ledger. Only unpaid
no payment arrangement releases a slot automatically. Lifecycle: a new booking is `ACTIVE` with `confirmedAt` null (awaiting the venue); only the verified Place owner confirms it (`confirmedAt`, `confirmedByUserId`), independently of `paymentStatus`. `callbackPhone` (E.164-style, required for new bookings) is the customer's callback number, readable only by that customer and the verified owner. The customer may cancel until `startsAt`, the owner until `endsAt` (`cancelReason`, `cancelledAt`, `cancelledByUserId`); a customer holds at most three unconfirmed future bookings. After `endsAt` the worker sets confirmed bookings `COMPLETED` (`completedAt`) and unconfirmed ones `CANCELLED` with `cancelReason = VENUE_NEVER_CONFIRMED`. The owner may record `noShowAt` on a confirmed booking within seven days after it ends, which creates one `PitchNoShowWarning` (Pitch-owned, separate from platform moderation cards; `issuedAt`, `expiresAt = issuedAt + 28 days`, `withdrawnAt`, set once by a verified Place owner through an audited withdrawal and never re-issued for the same booking), shown only to that customer and the venue owner. `Event.pitchBookingId` (Events-owned, nullable, unique, a plain column with no database foreign key; the reservation is validated through the Events-owned `EventPitchBookingReader` port, and Pitch reads which game is open on a reservation only through the Pitch-owned `PitchPlayLinkReader` port that Events implements) links a PLAY event to the Pitch booking that hosts it; it is cleared when the organiser cancels the game, and a booking cancellation cancels the linked game through the `pitch.booking.released-for-play` outbox event. `PitchBookingShare` (Pitch-owned; `bookingId`, `createdByUserId`, `tokenHash` = SHA-256 of a random token, `revokedAt`) backs the booker’s revocable share link; at most one live row per booking, the raw token is never stored, and the public projection excludes phone, price, payment, customer identity and booking id. `PitchBookingShareTarget` (Pitch-owned; `bookingId`, `targetType`, `targetId`, `createdByUserId`, `revokedAt`; ids only) records a group share; membership is answered by Communities, Teams and Athletes through the `PitchShareTargetMembership` port (Team uses active members), and legacy group cards appear only while the booking is ACTIVE and not ended. On HOOMA and Athletes HOOMA NOW, the rented-Pitch card drops at booking start; the booking and promoted Calendar entry are unaffected. `pinnedAt` on a TEAM target marks a coach pin (at most three live pins per Team, serialized by an advisory lock; permission answered by Teams through `canManageTeamEvents`). `promotedEntryId` (id only) records the Athletes Calendar entry the Founder created from an ATHLETES proposal through the Athletes Calendar owner’s own create path; `PitchShareTargetRsvp` (Pitch-owned; GOING | MAYBE | NOT_GOING, unique per card and user) holds proposal answers until promotion. The worker cancels a promoted entry when the booking is released, and the Athletes service refuses time/place edits of such an entry through its narrow `AthletesReservationEntries` port. Booking cancellation, confirmation and Booking cancellation, owner receipt confirmation
and that policy remain Pitch-owned, preserve the shared PitchResource lock for conflict arbitration,
and use the shared audit/notification capabilities. The temporary manual receipt state does not
create a PaymentIntent, settlement ledger, provider integration or second payment authority. It is
not the permanent Global Payments model: the separately approved Payments migration and domain
reconciliation remain a release gate, and this temporary state must not be expanded or removed
before that migration strategy is approved.

Pitch suggestion, provenance, pricing, and ownership-claim rules are consolidated in `docs/DECISIONS.md`.

---

# 21. Authorized Ride and Requests concepts

Ride, Requests and Donations are separate domain-owned vertical slices. The canonical models below describe current source-backed ownership. Fundraising and Payments remain separate owners and are not implied by Ride, Requests or Donations persistence.

RIDE-002 establishes the core Ride-owned canonical persistence:

```text
RideOffer
RideRequest
RideParticipation
RideMeetingPoint
RideOfferWaypoint
RideOfferVehiclePhoto
```

Private location fields are nullable for legacy compatibility. `RideOffer` owns exact origin label/coordinates, `RideRequest` owns exact pickup label/coordinates, and `RideMeetingPoint` owns a participation-specific point. API contracts and PostgreSQL constraints require complete coordinate pairs. Public and Community projections omit private fields. Owner reads may return Offer origin and Request pickup; accepted passengers may read Offer origin only while the Offer is eligible or actually departed and before completion. Request pickup stays requester-only. Authorized historical Offer reads include no private location data.

A verified phone number is Identity-owned: `UserPhone` holds one number per User and one User per number, proved by a signed Meta WhatsApp webhook delivery of a short-lived code (`UserPhoneChallenge`, stored as a hash). Rides read it through a narrow port and decide who sees it: an accepted passenger alone sees the driver's number (`RideOffer.showPhone` is retired and unread), and `RideParticipation.passengerPhoneSharedAt` and `RideRequestDriverResponse.passengerPhoneSharedAt` record the passenger's. Numbers never appear on Ride projections; they are read only from the authenticated, uncached contacts routes.

Publishing is idempotent per attempt. `RideOffer` and `RideRequest` carry a nullable `creationKey`, unique per driver or requester, and a `creationFingerprint` of the submitted details. Resending an attempt returns the Ride already posted; the same key with different details is refused (`RIDE_ALREADY_POSTED`). Rows from clients that send no key keep nulls, with no backfill.

Match Day journey provenance is Ride-owned and additive. `RideOffer` and `RideRequest` carry a nullable `matchDayLeg` (`TO_GAME | OFF_GAME`), valid only with `MATCHDAY` context and immutable once set. Pickup/origin provenance is held as nullable canonical references: `RideOffer.originPlaceId`/`originEventId` and `RideRequest.pickupPlaceId`/`pickupEventId`, each with at most one reference and only together with the stored private coordinates. Foreign keys are `ON DELETE RESTRICT`. Legacy rows keep null leg and reference values with no backfill. An unrelated edit leaves the origin or pickup untouched, so the references and coordinates persist. An explicit origin or pickup change replaces the coordinates and clears the obsolete reference. The references are provenance for editing and eligibility re-checks; they do not replace the private coordinate contract, and they are never exposed on public or Community projections. Pitch eligibility remains owned by the Pitch domain and is read through a narrow port.

Match Day teams are Ride-owned and additive. `RideRequest.teamAName` and `teamBName` are nullable typed names (60 characters each), stored together or not at all under a CHECK constraint. They are accepted only when the Match Day venue is a stadium: a custom To The Game destination or a manual Off The Game pickup. An unrelated edit keeps them, and moving the ride to a pitch or a watch Event clears them. They are public on every Request read, are never matched to a HOOMA Team, and give no Team authority. Legacy rows keep nulls with no backfill. The API accepts a stadium Request without teams until the request form collects them.

Journey endpoint policy is Ride-owned and additive. `RideRequest` carries one nullable, immutable `endpointPolicy` (`HOOMA_PLACE_DESTINATION`, `HOOMA_PLACE_PICKUP` or `CURRENT_LOCATION_PICKUP`). It restricts only the endpoint that a HOOMA Places or Pick Me Up journey cannot express through its canonical references and coordinates. `matchDayLeg` remains the sole owner of Match Day direction, so a policy and a leg never coexist, and a policy is valid only on `GENERAL` requests. Database CHECK constraints enforce those exclusivities and the reference shape: a HOOMA destination or pickup needs a canonical Place or Event reference, and a Pick Me Up pickup carries private coordinates with no reference. The application validates Place and Event eligibility on creation and edit under the same canonical rules as Match Day, and re-checks the stored endpoint on every journey edit. The policy is never accepted on update. Presentation-only shortcuts (create presets, Create another, the Pick Me Up on-screen flow) are not persisted. Legacy rows keep a null policy with no inferred classification and no backfill. An unrelated edit keeps the stored pickup; a Pick Me Up point is replaced only by a fresh, explicitly confirmed device acquisition. Partial updates never inherit create defaults, so an edit cannot rewrite stored context, compensation, audience or waypoints. The server cannot prove that coordinates came from a device GPS fix: the current-location rule is a client acquisition policy, and the server enforces only the shape of the point.

Ride context values are:

```text
MATCHDAY
GENERAL
```

`MATCHDAY` means football/event transportation. `GENERAL` is the canonical value behind user-facing Anywhere Ride. Matchday Ride and Anywhere Ride are contexts/views over the same Ride domain, not separate durable domains or duplicate backend systems.

Ride compensation terms are advertised Ride terms only:

```text
FREE
CASH
```

Driver offers may advertise `FREE` or `CASH` with positive integer minor-unit amount, ISO currency and basis. Passenger requests may advertise no cash offer (`FREE`) or a `CASH` offer with positive integer minor-unit amount and ISO currency. Human-entered cash amounts must convert through the shared supported cash-currency exponent source before becoming canonical minor units; current supported cash currencies are `TND`, `EUR` and `USD`, with `TND` using three decimal minor-unit precision. Ride contracts/domain policy reject payment-processing state such as payment intents, checkout, settlement, wallet, card/provider callbacks, paid status or payment-received status; payment execution belongs to the separately governed Payments domain if implemented.

Ride destination uses exactly one strategy: owning Event reference, canonical Place reference, or Ride-owned custom destination label. The database enforces this for `RideOffer` and `RideRequest`. Optional confirmed custom destination coordinates are stored as a Ride-owned pair and never copied from Place or Event. Event and Place display data remains owned by those domains and is read through narrow reference ports. The Ride-owned public Offer map-location projection may return an approved canonical destination Place, an Event's linked Place, or a confirmed custom Offer point; coordinates do not enter the ordinary public Offer projection. Confirmed custom Request destinations may be projected only through the authorized single-Request destination read; exact pickup remains private except explicit live selected-driver consent. Address search uses the authenticated Ride API and configured OpenStreetMap-compatible Nominatim endpoint, with shared Redis pacing and hashed-result caching. Global Maps V4 resolves fresh readable labels for map/GPS selection where authorized; explicit manual fallback remains valid and stale or cancelled candidates cannot overwrite confirmed coordinates/labels. Private reverse lookups must not read or write shared caches. Existing label limits and complete coordinate-pair contracts remain authoritative. Geographic maps use confirmed coordinates where available; schematic and unavailable previews are identified. Exact meeting-point coordinates are read through authenticated no-store Ride transport and rendered by the shared MapLibre/OpenStreetMap frontend; Offer closure revokes access.

Ride owns `RideOfferCommunityAudience`, keyed by `(rideOfferId, communityId)`. The driver replaces the selected memberships under the canonical Offer lock. The board reads the currently eligible Offer with those targets, active memberships for both parties, and capacity from accepted participations. The relation stores IDs only. Discovery time and status checks never remove audience rows or write to the Offer or a participation.

Athletes targets use `RideOfferAthletesAudience` and `RideRequestAthletesAudience`, keyed by the Ride ID and existing `AthletesCommunity` ID. These additive relations keep referential integrity and preserve the older HOOMA targets. Both owner and viewer must have active `AthletesMembership` in a selected active community to see the public Ride announcement there. The existing request Whistle context is still keyed by RideRequest. The detail read checks the selected group and the room authorizes the current audiences across both community types.

RideRequest audience scope is Ride-owned. `GLOBAL` requests have zero Community targets and are public through normal Ride request discovery. `COMMUNITY` requests persist exact `RideRequestCommunityAudience` target rows and are excluded from public Ride request list/detail. User-facing `All my HOOMAs` is a write-time command that resolves current active memberships into exact target rows; there is no durable `ALL_MY_HOOMAS` state. Community HOOMA NOW composes active/open/unexpired canonical RideRequests for explicitly targeted active Communities where the requester and viewer are active members. HOOMA NOW does not own, copy, or mutate RideRequest lifecycle, and the same RideRequest ID appears in every targeted Community feed. One Ride-owned rule (`communityRequestAudienceWhere`, `rides/infrastructure/ride-community-audience.ts`) decides Community Request access for the Community feed, Community detail, the Community interaction read, Whistle access and driver responses: the Request is `COMMUNITY`-scoped, `OPEN` and unexpired, and one targeted ACTIVE Community holds both the viewer and the requester as active members. Belonging to two different targeted Communities does not satisfy it. The selected driver's access to the private coordination card is separate and does not depend on this rule.

Driver responses to Requests are Ride-owned in `RideRequestDriverResponse` (`OFFERED | ACCEPTED | REJECTED`), one per Request/driver User, and apply only to driver-selection Requests: those whose stored `matchDayLeg` or `endpointPolicy` is set (Match Day Ride, HOOMA Places, Pick Me Up). Ordinary Requests take no responses and keep manual matching. The server derives the responding driver, rejects the Request owner, allows a reply only to an open Request the driver can already see, by reusing the existing Request visibility rule inside the write transaction under the Request lock (for a Community Request the existing audience predicate; there is no separate response-specific membership rule, no new membership record and no membership lock), and requires the Request to be `OPEN` and unexpired at write time under the Request row lock; a repeated submission returns the saved response and never reopens a declined one. The Request owner accepts or declines under the same lock with fresh expiry and without rechecking either person's Community membership, so a saved reply can still be accepted after the driver or requester leaves a Community; accepting atomically records the selected driver, rejects every competing pending response and sets the Request `MATCHED`. A partial unique index allows at most one `ACCEPTED` response per Request. Status-only matching is refused for driver-selection Requests, and historical `MATCHED` rows without a driver stay historical. A driver reads only their own response, outcome and the public Request fields, which include the stored `matchDayLeg` and `endpointPolicy` enums as the journey direction (never pickup place, event or coordinates); the owner reads responses, oldest first, through a stable `cursor` page with the existing passenger-style presentation fields, so no reply is hidden by a fixed cap. A driver's response history carries a server-decided `detailHref`: only an open Request links, a Global one to its public detail, a Community one only with a Community in which both the driver and the requester are active members, and otherwise no link (nothing is guessed or broadened). The one exception to pickup privacy is explicit owner consent stored on the same row: `meetingPointSharedAt` (nullable; additive migration; null = not shared; existing rows stay not shared). Accepting never sets it. Only the Request owner sets or clears it, under the Request row lock, and only for the live selection (response `ACCEPTED`, Request `MATCHED`) with a saved pickup; revoking is always allowed. It is cleared in the same transaction as every transition out of `MATCHED` (cancel, complete, expire) and whenever the saved pickup is written, so a changed pickup always needs fresh consent. The selected driver reads the saved pickup label and coordinates only through their own response state while consent is set and the selection is live (one repeatable-read snapshot); owner lists, driver history, public and Community reads, notifications and diagnostics carry only the boolean `meetingPointShared`, never the pickup. No accepted-driver cancellation, automatic reopening, driver replacement or expiry change is defined, so none can bypass the clearing rules; a future one must clear consent in its own transaction.

Ride participation uses a separate `RideParticipation` record rather than passenger arrays. Persistence enforces one participation identity per `RideOffer`/passenger User, while passenger requests still require driver/owner acceptance before they consume accepted capacity. Drivers cannot join their own Ride Offers as passengers. Offer statuses are `OPEN | FULL | DEPARTED | COMPLETED | CANCELLED | EXPIRED`; Request statuses are `OPEN | MATCHED | COMPLETED | CANCELLED | EXPIRED`. `departureAt` and Request `expiresAt` are enforced by query-side discovery filters and the existing Worker. Scheduled time never implies actual departure/completion; `MATCHED` is requester-confirmed but incomplete. Transitions atomically reconcile dependent participation statuses. Historical records and dependent rows are retained; active discovery and private access close according to lifecycle policy. An Offer with an `ACCEPTED` seat is not expired by the Worker at `departureAt`; it remains `OPEN`/`FULL` until the driver confirms departure, completes or cancels it. Private coordination for an accepted seat (meeting point and the `RIDE_PARTICIPATION` Whistle context keyed by `RideParticipation.id`) is live exactly while the participation is `ACCEPTED` and the Offer is `OPEN`, `FULL` or `DEPARTED`. Whistle bodies stay in Redis only; Ride persists no message content. `RideOffer.departedAt` records the actual first departure once, inside the locked transition; it is null for Offers that never departed and for Offers that departed before it existed (never backfilled). Pickup confirmation is two independent facts on `RideParticipation`, `driverConfirmedPickupAt` and `passengerConfirmedPickupAt`: each party writes only its own, once, and may clear only its own while the participation is live; either one means the passenger is on board, and only the driver's can later support reliability credit. They are retained on cancelled and completed participations, and historical rows stay null. A cancelled seat (the passenger's own cancel, or the driver removing an accepted seat) may be requested again while the Offer is still bookable: the one row per Offer/passenger reopens as a fresh `REQUESTED`, resetting its private meeting point and pickup confirmations; a driver ending a still-`REQUESTED` seat is recorded as `REJECTED`, and `REJECTED` is never reopened. Completion facts are Ride-owned and write-once: `RideOffer.completedAt` is the instant the Offer reached `COMPLETED`, and `endedEarlyAt` is set only by the explicit End ride early action, in the same write; it is never inferred from unboarded seats and never applied to an Offer that already completed (a repeated completion changes nothing). Both stay null for history. After departure a boarded passenger ends their own journey (`COMPLETED`, own `completedAt`) instead of cancelling; before departure a seat may still be cancelled, even after pickup was confirmed. Driver completion completes boarded accepted seats and closes the rest as `CANCELLED` with reason `RIDE_ENDED`, but only for an Offer with a recorded `departedAt`; an Offer without one has no boarding evidence and completes its accepted seats as before, and nothing is inferred from missing pickup facts. `RideParticipation.cancelReason` (`PASSENGER | DRIVER | RIDE_ENDED | EXPIRED`) records why a seat was cancelled; null means not recorded. None of these values is a fault judgement, and no reliability score is derived from them here. Pick Me Up carries the same two confirmations on the selected-driver `RideRequestDriverResponse` (Request owner = passenger, responder = driver), written under the Request lock and only while the selection is live (response `ACCEPTED` on a `MATCHED` Request). When a CANCELLED seat is reopened as a fresh REQUESTED, the superseded attempt's facts (seat count, request/response/cancel times, cancel reason and both pickup confirmations) are first appended to the Ride-owned `RideParticipationAttempt` history in the same transaction. It stores no location, no Whistle content and no scoring; attempts overwritten before it existed are not reconstructed. **Agreed drop-off and terms version (M4):** `RideOffer.termsVersion` starts at 1 and is bumped inside the locked update whenever a real terms change is saved (destination, origin, area, departure, context, compensation, vehicle text or stops); unchanged resubmitted values do not move it, and a seat request names the version it saw (`RIDE_OFFER_TERMS_CHANGED` if stale). While a `REQUESTED` or `ACCEPTED` seat exists those terms are locked (`RIDE_OFFER_TERMS_LOCKED`); appending stops stays allowed. The canonical Ride repository serializes Offer edits and booking/rebooking on the Offer row and advances `termsVersion` for every real terms change, including appended stops. The M4 API must be deployed with every pre-M4 API process drained; stale clients that omit the reviewed version fail closed at the current API. This is an application-owned invariant, not a PostgreSQL trigger; the migration retains database shape, range, nullability and uniqueness constraints. `RideOfferWaypoint` may carry its own point (latitude/longitude, custom stops only; Place stops use the Place). Each new or reopened booking snapshots the chosen drop-off (a stop, or the Offer destination) on `RideParticipation` under the Offer lock; legacy rows stay null and mean unknown, never backfilled. `RideParticipation.attemptNumber` is a monotonic per-seat counter archived with each `RideParticipationAttempt` (which keeps only `dropoffLabel`, no coordinates). Public and `REQUESTED` viewers see stop labels and order only; exact stop points are served by `GET /offers/:offerId/stops` to the driver and to `ACCEPTED`/`COMPLETED` passengers, and participation payloads carry the agreed drop-off label only. Ride history is deliberately not written to `AuditLog`, which is an administrative-accountability store without a typed, journey-scoped read model.

Ride waypoints are ordered `RideOfferWaypoint` records with optional canonical Place references and Ride-owned area labels; no JSON route blob or geospatial-route provider dependency is part of the current core persistence.

Ride vehicle-photo bytes belong in object storage. `RideOfferVehiclePhoto` is a single-purpose Ride-owned metadata record for the managed object key, content type, size and lifecycle fields until a separately authorized generic Media domain exists. PostgreSQL must not store photo bytes, base64 payloads, storage credentials or polymorphic generic media ownership for this slice.

New Ride vehicle-photo uploads are decoded and format/MIME/pixel-limit validated through shared mechanics before any object write. The canonical Ride record continues to describe the submitted bytes and normalized original MIME; inspection does not transform the image or change the one-photo relation, key convention or cleanup ownership. Invalid input cannot replace the existing record. Historical stored photos retain their existing read behavior.

Each accepted upload records a delayed Ride-owned Outbox reconciliation intent for the exact planned `ride-offer-vehicles/{rideOfferId}/{photoId}` key before PUT. Publication consumes the matching pending intent in the same transaction as `RideOfferVehiclePhoto` adoption and schedules any replaced key there; deletion schedules the removed key in its metadata transaction. The Ride cleanup Worker validates the exact key and payload identity and refuses physical deletion while any canonical metadata row still references the object. Existing historical cleanup payloads remain consumable without changing stored-photo reads or requiring a backfill.

`RideDriverProfile` is Ride-owned and has one optional row per User (`userId` primary key, `ON DELETE CASCADE`) for reusable default vehicle details. Its `vehicleYear` is also retained independently on each `RideOffer`; copying a default photo into an Offer runs the existing owner-authorized Offer photo writer and creates a distinct `RideOfferVehiclePhoto` object/key. Profile vehicle images use the shared `RIDE_VEHICLE` Global Media namespace, `PHOTO_STANDARD` master-only processing and unique UUID media ids/object keys. Database checks require non-empty bounded make/model, bounded optional color/year and either fully absent or complete UUID/key/WebP/positive-size metadata; service validation enforces current-year bounds and processing limits. A delayed pre-write Outbox intent is transactionally consumed at adoption; replaced/deleted images receive durable cleanup intents, and the Ride Worker reconstructs the exact configured-scope key and checks active profile references before deletion. Identity owns separate, false-by-default preferences for public Driver status and vehicle presentation; Ride public profile and photo routes enforce those preferences and send `no-store`. Driver presentation means durable Ride activity (an Offer or accepted response to a GLOBAL Request, including retained accepted responses after terminal Request transitions); it does not certify a licence or grant a Ride permission. No account-deletion endpoint currently exists. Future canonical Lifecycle deletion must arrange Ride photo cleanup before the cascading User FK removes this metadata; this slice does not add an account-deletion subsystem.

Driver Card registration extends that same row with private country/plate and versioned safety acceptance. It also holds `contactPhone`, the number the driver types (stored in international form, not unique, not proof of ownership); completion requires it, only accepted passengers read it, and a WhatsApp-confirmed `UserPhone` takes its place when one exists. Changing it does not reset the agreement or approved photos. Six `RideDriverRegistrationPhoto` references are unique by driver and slot (front, rear, left, right, plate and face). The six slots share the transactional upload intent, object storage and cleanup machinery; none reuse or replace the legacy default photo used by public opt-in or Offer snapshots. Only an authenticated owner can load their registration and evidence. Completion requires the vehicle details, six saved slots and current agreement; it never verifies identity or changes Ride authorization. The canonical Lifecycle deletion responsibility covers the registration evidence as well as the legacy photo.

Driver Card disclosure remains Ride-owned and separate from registration evidence. A driver must accept the versioned display policy; that consent is not verification. `RideDriverDisplayPhoto` stores a new App Admin-approved derivative per passenger-visible slot, processed by the shared `PHOTO_STANDARD` pipeline in `RIDE_VEHICLE`; originals and their object keys remain private. Admin review requires a complete, consented registration and uses a revision derived from its identity, consent and original media. Approval checks the same revision under the registration lock. Replacing an original removes the corresponding approved derivative and queues cleanup of all its variants. Under display policy `driver-display-v3` the Card is also on the driver's Passport: a signed-in member gets the same Card as a matched passenger, and a signed-out visitor gets no plate and only approved derivatives, which must have the plate masked before approval. The driver's phone number is never part of a Card. A Ride's own Driver Card read requires the authenticated passenger to own the accepted/completed `RideParticipation` or the selected accepted Request response. It is private/no-store; the matched passenger receives the full registration plate, the driver's registration selfie and front photo (App Admin's derivative when one exists) and any other approved display images; consent to `driver-display-v2` is enough here, but not for the Passport. A Request submission alone grants no access. Passenger and public display photo delivery rechecks its current authorization and the approved media after reading from object storage. Revoking consent immediately removes every Card projection; the other registration photos are never delivered. `RideRequest.audienceScope = DRIVER` with `invitedDriverUserId` asks one driver whose Card is on their Passport: only the requester and that driver read it, and only that driver may respond.

Driver reports are Ride-owned, private allegations associated with a completed Offer participation (including its current `requestedAt` attempt snapshot) or the selected completed Request response. One reporter may submit one report per completed commitment; database uniqueness and the locked Ride authorization check enforce this. The Ride Admin review queue requires Platform Admin authority and exposes only submitted allegations; marking a report `REVIEWED` is triage, not a disciplinary finding. No public projection, strike, ban, warning, eligibility restriction, reporter-facing evidence disclosure or automatic consequence is derived from an allegation. Confirmed safety discipline, appeals, corrections and treatment of already-accepted Rides remain a future policy-governed capability. `RideParticipationAttempt` archives only superseded cancelled attempts; those attempts cannot be reported because reporting requires a completed commitment. A current completed participation cannot be reopened, so its participation ID plus immutable `requestedAt` identifies the reportable attempt without making unfinished M4 work a prerequisite.

Driver activity reads use a bounded Ride-owned SQL aggregate: completed Offer rows and completed selected Request rides count once per Ride; returning passengers require pickup confirmation evidence on more than one distinct Ride ID. If no qualifying boarding evidence exists, returning passengers are unavailable. Completion rate is completed rides divided by completed rides plus Offers the driver cancelled after accepting a passenger; it is unavailable when neither exists (ADR-088 amendment, 25 December 2026). Pickup confirmation and Ride completion do not imply safety confirmation; safety-confirmed rides remain unavailable until a separate explicit fact exists. Driver Card code, data and images load only on demand and Whistle links reuse the existing Ride participation/selected-response conversation.

Requests owns one canonical `HelpRequest` domain. The model below describes current source-backed Request truth. FundMe/Fundraising and Donations remain separate owners and are not implied by the Requests model.

```text
HelpRequest
  createdByUserId
  publisherCommunityId?
  publisherTeamId?
  publisherAthletesCommunityId?
  audienceScope                 PUBLIC | HOOMA_COMMUNITY | ATHLETES_COMMUNITY
  audienceCommunityId?
  audienceAthletesCommunityId?
  legacy compatibility          category, itemKind
  requestType?                  SPORT | COMMUNITY
  sport?                        canonical AthletesSport; SPORT corrected taxonomy only
  subcategoryId?
  needId?
  customNeed?
  title
  description
  quantityNeeded?
  sizeLabel?
  conditionPreference?          ANY | NEW_ONLY | USED_OK
  placeId?
  city?
  houma?
  fullAddress?                  private write/persistence data
  locationNote?
  neededByAt?
  expiresAt?
  status                        OPEN | IN_PROGRESS | FULFILLED | CANCELLED | EXPIRED
  fulfilledAt?
  cancelledAt?
  image?                        one HelpRequestImage
  createdAt
  updatedAt

HelpRequestResponse
  requestId
  responderUserId
  message
  status                        PENDING | ACCEPTED | DECLINED | WITHDRAWN
  acceptedAt?
  declinedAt?
  withdrawnAt?
  createdAt
  updatedAt
  UNIQUE(requestId, responderUserId)

HelpRequestImage
  requestId                     UNIQUE
  source                        UPLOAD | EXTERNAL_URL
  objectKey?
  externalUrl?
  contentType?
  sizeBytes?
  createdAt
  updatedAt
```

`HelpTaxonomySubcategory` belongs to exactly one Request root. SPORT subcategories carry canonical `AthletesSport`; COMMUNITY subcategories carry no Sport. Corrected selections require matching Request Type/subcategory and Need/subcategory relationships; SPORT additionally requires the Request sport to match the selected SPORT subcategory at the database boundary.

Current Community categories in the clean branch include Lost & Found, Questions & Advice, Personal & People Needs, Local Help & Services, Community Activities, Borrow & Share, Information & Notice, and Other. Custom Need text is stored on the HelpRequest only when the selected Need allows it; user text never creates a new global taxonomy row.

`fullAddress` is optional precise location owned by HelpRequest persistence and remains omitted from current public/member Request DTOs. City and Houma are the privacy-safe location projection until an explicit precise-location viewer policy is authorized.

Request coordination is private `HelpRequestResponse` state, not a public comment thread. Accepting a response moves an OPEN Request to `IN_PROGRESS`; fulfillment/cancellation remain Request-owned service transitions. Requester/responder display data comes from canonical Identity presentation readers rather than copied profile columns.

Current Request media is one optional Request-owned metadata record. Uploaded bytes live in shared object storage; external URLs remain explicitly validated Request media input. Media delivery remains authorization-aware and cleanup uses the existing Worker/outbox pattern.

Requests does not own Ride, Fundraising, Donations, Payments or generic action state. FundMe and Donations are Help navigation siblings with independently owned state.

## Donations

Donations persists free physical-item offers, claims and ordered images in its own domain tables. It shares only the canonical Help taxonomy, Identity presentation, object storage/media processing and Outbox/Worker infrastructure.

```text
DonationOffer
  createdByUserId
  publisherCommunityId? / publisherTeamId? / publisherAthletesCommunityId?  at most one
  audienceScope                 PUBLIC | HOOMA_COMMUNITY | ATHLETES_COMMUNITY
  audienceCommunityId? / audienceAthletesCommunityId?
  donationType                  SPORT | COMMUNITY
  sport?                        canonical AthletesSport for SPORT
  subcategoryId + needId        active DONATIONS taxonomy; PRODUCT only
  title / description
  quantityOffered
  sizeLabel? / condition         NEW | LIKE_NEW | GOOD | FAIR
  city? / houma? / fullAddress? / locationNote?
  status                        OPEN | FULFILLED | CANCELLED | EXPIRED
  expiresAt?

DonationClaim
  donationOfferId
  claimantUserId
  quantity / private message
  status                        PENDING | ACCEPTED | DECLINED | WITHDRAWN | FULFILLED
  acceptedAt? / declinedAt? / withdrawnAt? / fulfilledAt?
  UNIQUE(donationOfferId, claimantUserId)

DonationImage
  donationOfferId
  sortOrder                     0..3, unique per offer
  source                        UPLOAD | EXTERNAL_URL
  objectKey? / externalUrl?
  contentType? / sizeBytes?
```

Only ACCEPTED and FULFILLED claim quantities reserve stock. Acceptance locks the owning offer row and checks the aggregate reserved quantity before changing claim state. Exact `fullAddress` is excluded from public/member offer DTOs and is exposed only through the Donations-owned pickup authorization endpoint to an offer manager or accepted/fulfilled claimant. Uploaded photo bytes use master-only `PHOTO_STANDARD` processing and typed `DONATION_PHOTO` keys; a Donations Worker validates cleanup identity and current references before removing storage objects.

---

# 22. Fundraising

Fundraising stores campaigns, network-aware public crypto destinations, contribution records, immutable contribution transition events, organizer updates and one managed campaign cover. Campaign and contribution amounts use integer minor units and the campaign currency. Raised totals and supporter counts are derived from `CONFIRMED` contributions; there is no editable raised-total column. Idempotency is scoped by campaign, supporter and idempotency key. Only an authorized campaign manager confirms or voids a contribution, with a reason recorded in the event history. `FundraiserBudgetItem` is not implemented in this slice.

```text
Fundraiser
  createdByUserId
  publisherCommunityId? / publisherTeamId? / publisherAthletesCommunityId?  at most one
  audienceScope                 PUBLIC | HOOMA_COMMUNITY | ATHLETES_COMMUNITY
  audienceCommunityId? / audienceAthletesCommunityId?
  category                      EQUIPMENT_GEAR | INFRASTRUCTURE | EVENTS | TRAVEL | OTHER
  title / summary / description
  goalAmountMinor / currency    TND | EUR | USD
  status                        ACTIVE | PAUSED | COMPLETED | CANCELLED | EXPIRED
  deadline?

FundraiserCryptoDestination
  fundraiserId                  unique
  network / tokenCode / address
  memo?

FundraiserContribution
  fundraiserId / supporterUserId
  amountMinor / currency
  method                        CASH | CRYPTO
  status                        PENDING | CONFIRMED | VOIDED
  visibility                    PUBLIC | ANONYMOUS
  idempotencyKey / cryptoReference?
  UNIQUE(fundraiserId, supporterUserId, idempotencyKey)

FundraiserContributionEvent
  contributionId / actorUserId
  eventType                     CREATED | CONFIRMED | VOIDED
  fromStatus? / toStatus / reason?

FundraiserUpdate
  fundraiserId / authorUserId
  title / body

FundraiserMedia
  fundraiserId                  unique
  objectKey / contentType / sizeBytes
```

Fundraising never holds or processes the contribution itself and has no card/provider checkout. Crypto records expose only public network, token and destination data; secrets are rejected. Campaign manager authority follows current publisher roles. Managed cover bytes use master-only `PHOTO_STANDARD` processing, a Fundraising-owned key namespace and reference-checked Worker cleanup. Fundraising does not reuse `HelpRequest` or Donations persistence.

Other future domains or capabilities must be added only when their owning source, contracts, persistence and authorization are explicitly implemented. Do not pre-create speculative canonical models here.

---

# 23. Migration requirement

HOOMA owns its migration history. Every durable schema change uses a committed migration; production `prisma db push` is not a substitute. Before first public release, any migration-history consolidation is a separate explicit reviewed database task proven from a clean database rather than an automatic requirement. After release, shipped migration history is forward-only.

---

# 24. Completion rule

A model is not considered correct because this file exists.

Normalization for a current domain is complete only when:

```text
CANONICAL_MODEL
      =
schema.prisma
      =
initial migration result
      =
repository fields/constraints
      =
service policy
      =
contracts
      =
integration test behavior
      =
public/private UI projection
```

Any mismatch is a blocker, not a reason for a compatibility patch.

## PageBanner canonical model

`PageBannerPlacement` is the canonical owner of the approved page placement IDs and Admin-controlled enabled state. `PageBannerSlide` owns ordered slide metadata, click destination policy and enabled/decorative state. `PageBannerSlideVariant` owns processed object descriptors; image bytes remain in S3-compatible object storage. Placement and slide mutations are authorized by Platform Admin and audit through the canonical AuditWriter. Public metadata filters disabled placements/slides. Updated clients negotiate `X-Hooma-PageBanner-Delivery: immutable` to receive stable `/api/public/v1/banners/:placementId/artwork/:mediaId/:filename` URLs without exposing storage keys. PageBanner resolves the active canonical variant descriptor and reads bytes through the existing ObjectStorage port; no public bucket or second media owner is introduced. Successful bytes use `public, max-age=31536000, immutable` and a content-derived ETag. Metadata varies by the explicit delivery capability and, like errors, uses `no-store`. Existing clients without the capability retain five-minute signed descriptors during rolling deployment. Disabled/deleted/replaced identities are refused on requests reaching the API; browser-cached public bytes may persist after removal.

Localized artwork sets: `PageBannerSlide.locale` is nullable. NULL marks Current artwork, and existing rows keep NULL. A locale (`en`, `ar`, `fr`, `it`, `es`, `pt-BR`, `de`) marks a language slide. For a localized slide, `enabled` means live and disabled means the language's private draft; each holds up to three slides, and partial unique indexes keep order unique for Current artwork and per (locale, enabled). Uploads always create drafts. Publish atomically retires the live slides (cleanup Outbox) and makes the draft live; Unpublish returns the live set to draft and is refused while a draft exists. Live language slides are read-only. The public read serves the requested published set, then published English, then Current artwork, then none, with no per-placement mode. Public artwork bytes are served only for enabled slides; Admin preview bytes stream through an authenticated Admin route with `private, no-store`. Storage stays in the existing `page-banner/` Global Media path and cleanup lifecycle.

The public slide projection exposes `artworkVersion` from the existing owning `mediaId`. Replacing artwork changes this version even when the slide ID is retained. Frontend resource reuse requires a matching artwork version, slide, placement, variant, dimensions and content type, plus the original signed URL remaining outside the 60-second expiry margin. Retaining a resource never extends its signature's original expiry or grants stale metadata authority. Missing artwork versions disable signed-URL retention. Immutable delivery is explicit (`delivery: IMMUTABLE`, `expiresAt: null`), has no signature-expiry refresh, and still obeys current metadata eligibility; signed descriptors retain expiry safety checks. Relative API artwork URLs resolve against an explicit frontend API transport origin when configured.

## Current Athletes WebSession activity projection

The merged foundation keeps `WebSession.lastSeenAt` under Identity ownership and exposes only the narrow batched `UserLastSeenReader` to Athletes. Athletes preserves its canonical active membership list and projects nullable Identity activity alongside canonical UserPresentation fields; a missing active WebSession produces `lastSeenAt == null` rather than removing the member or fabricating online/offline state. No presence table, Redis presence layer, Telegram fallback, or duplicate user identity model is introduced by this slice.

## Moderation notification delivery

Identity owns sanction issuance, clearing, enforcement state, audit records and the existing recipient policy. `PrismaIdentityAdminRepository` commits each successful moderation mutation, its audit row and one metadata-only Outbox event in the same PostgreSQL transaction. The Worker validates the typed intent and upserts the existing UserNotification by `(recipientUserId, type, sanctionId)`, so delivery replay is idempotent and does not reset `readAt`. Notification payloads carry no free-form moderation reason. Delivery failure is retried independently and cannot turn a committed sanction change into a failed response.

## Profile Pitch ownership disclosure

`UserPresentation.showPitchOwnershipOnPublicProfile` is an Identity-owned non-null Boolean with default false. It is the only new persistence in this slice; existing User FK/cascade and visibility defaults remain in force. Existing rows receive false, and both old and new application revisions remain compatible with this additive column. No index is needed for a preference read through the existing username/userId unique indexes.

Places projects active `PlaceOwnership` rows only for APPROVED, unarchived Places with APPROVED PITCH capability. The existing `(userId, revokedAt)` / `(placeId, revokedAt)` ownership indexes and `(placeId, kind)` capability uniqueness serve the reader. One User may have many venues and a venue may have several verified owners; no new relationship, location, contact, business or media row is created. Revocation, archive or capability withdrawal removes the affected venue on the next read, even if disclosure remains enabled. Private reads use the authenticated User; public reads resolve Identity's current opt-in and never return ownership verification metadata. Visibility PATCH applies only supplied fields to avoid overwriting another section's preferences. The Ride client sends both Ride flags together (excluding Pitch preferences) so it also remains safe with the previous API revision, which defaulted omitted Ride flags. Place business editing and media lifecycle retain their current owner-controlled paths.

## Football Tournaments

Ordinary authenticated viewers read only a server-aggregated fixture projection of canonical confirmed/live team facts; no per-player identifiers or records are exposed by that projection. Tournaments retains the separate organizer/fixture-coach-authorized individual fact read. Team-level goals, fouls, cards and substitutions use the effective Officiating event ledger when a tracked Board exists, including unattributed events. Metrics absent from the available canonical source remain null/untracked. Referee controls and commands remain owned by Officiating and use its server permissions. Authorized organizers (or both Team Game coaches through the existing agreement) may appoint or replace an opted-in directory referee, match-associated coach, manager or player, or any active HOOMA username before kickoff. The canonical username resolver and owner-first transaction revalidate authority and eligibility; kickoff permanently closes reassignment. Play retains Event identity and binds one optional Officiating Board. An eligible tracked game has one Events-owned `PlayOfficialResult`, keyed by Event and linked to the exact Officiating report. Under Event → Board locking, sealing confirms that report, writes the finalized score and effective frozen-lineup facts, and completes the Event in one transaction. The authorized Event management read exposes the finalized score only. A legacy Full Time Board without a review report has no official result. The appointment command resolves and revalidates consent server-side, storing the existing pending assignment for the selected canonical User; only that User may accept or decline. Play creation and pre-kickoff setup allow bounded username/display-name searches of active public identities, subject to the current Community coach, eligible booking owner, or Event appointment authority. Selection grants no permission and does not replace the existing appointment transition. Self-officiating remains supported. The private Referee Center is a read-only projection of the signed-in user's current Officiating assignments and owned private fixtures. Lifecycle, calendar window, and kickoff-plus-ID pagination apply to those canonical rows before delivery; Center cards route to the same owning Board as direct entry. Confirmed competition report counts and privately confirmed reports are separate. The signed-in player’s private Passport records read includes provisional Play facts from their frozen Board lineup and replaces them with that Event’s finalized facts at seal. The private Passport calculates HOOMA Score from the current eligible Play outcomes with one 50-point seed, rounding the final average once. The score uses effective attributed goals and cards, recorded attendance and no-shows, and organizer credit for completed games with at least the scheduled formation size minus one other player marked Attended. A second caution contributes one yellow and one red. Organizer attendance credit is counted once without changing attendance records. The public Player Card retains its existing projection. Report sealing uses the online period command and validates the existing recording closure; it never opens a new epoch. Optional home and away kit colours are fixture-local facts saved in the existing revisioned Officiating preparation record by the assigned official before kickoff. Legacy records and older writers may omit colours; an omitted update leaves any saved colours intact.

Tournaments owns `Tournament` (organizer, name, `FootballFormat`, `maxTeams` 2-64, organizer-chosen IANA `timezone` with no implicit default, status `REGISTRATION_OPEN | IN_PROGRESS | COMPLETED | CANCELLED`, nullable `championEntryId`), `TournamentEntry` (one row per Tournament and Team; `INVITED | PENDING | ACCEPTED | REJECTED | WITHDRAWN`; `seed` assigned at start) and `TournamentMatch` (single-elimination slot identified by round and position; nullable home/away entry, optional `scheduledAt` and a venue selection (`venueLabel` remains a legacy free-text fallback), integer scores, optional penalty scores, `winnerEntryId`, `completedAt`). Teams are referenced by id only and Team name/crest come from Teams' own public projection; a Team that is not publicly visible cannot enter. Every transition runs under a row lock on the Tournament. A first-round bye is stored as a completed match without scores, and winners are advanced into the next slot in the same transaction as the result; a stored result is never overwritten and an identical repeat is idempotent. The public view shows accepted entries only; a registrant also sees their own entry and the organizer sees all live entries. Withdrawn entries are retained but not shown. Organizer-created `INVITED` entries use the same row but cannot be decided as self-registration `PENDING` requests. Only the invited Team's current `MANAGE_TEAM_EVENTS` manager may respond, with the entry revision checked under the Tournament lock. Acceptance consumes capacity; an unanswered invitation neither reserves a place nor enters the draw. The response and its notification intent commit together on the existing Outbox, keyed to the entry revision and using the same notification inbox and an exact entry link.

An organizer can choose an approved HOOMA Pitch, an explicit pitch address or a public HOOMA Community when creating the Tournament. The start transaction copies that default venue into played fixture slots as a match-local starting value; individual fixture edits retain their own venue. Saved selections retain only the scope, the canonical Pitch/Community identifier and its public name at selection, or the entered address. Community names are not addresses. Pitch selection grants no availability, reservation, or payment and never writes to Pitch. Venue-only PATCH requests omit kickoff and preserve its exact stored timestamp.

Entry visibility and presentation follow canonical Teams authority: the organizer, accepted entries and any current manager of the entry's Team see an entry, and `canWithdraw` is true for the organizer or a current Team manager (the same rule the withdraw command applies). An entry whose Team is no longer publicly identifiable stays in the bracket with `team: null`; Tournaments never stores Team identity, fabricates one, or exposes private Team data.
`TournamentMatchResultRevision` is Tournaments' append-only result history (revision 1 original, later revisions authorized corrections with a required reason, recorder user id kept server-side; nullable, so results recorded before revisions existed are backfilled as revision 1 with no invented recorder, and deleting the recorder's account keeps the history and only releases the identity). The `TournamentMatch` row holds the current result; a corrected winner replaces the advanced entry in the next slot (or the champion of the final) only while that next match has no result. Migration `20261212220000_tournament_result_revisions`.
`Tournament.competition` is `KNOCKOUT` (default) or `LEAGUE` (ADR-088). A League is a single round robin of up to 16 accepted Entries; `TournamentMatch.round` holds the matchday. A confirmed League draw is a completed match with equal scores, no penalties and a null `winnerEntryId` (migration `20261214130000_tournament_league_draw` relaxes the result check for that case only). League standings are never stored as truth: they derive from completed official matches, ordered by points (3/1/0), goal difference, then goals scored, with shared rank for full ties. `championEntryId` is set only when every match is completed and exactly one Entry holds rank 1. Migration `20261214120000_tournament_points_league`. Ownership: Teams owns TeamGame identity, lifecycle and official results; Officiating owns assignments, clock, live events and official reports; Tournaments owns competition results, advancement, standings and its confirmed-facts projection.

Officiating also owns `OfficiatingDeviceRecording` epochs and append-only `OfficiatingDeviceCommandReceipt` rows. A command receipt and its sporting write commit under the same owner-first transaction. The authenticated device token is stored only as a digest; the IndexedDB outbox is isolated by signed-in account and fixture. Explicit empty-outbox acknowledgement records a synchronization watermark, while closure is a separate receipt bound to epoch, final sequence and Board revision. Unresolved evidence blocks Worker finalization, report sealing and advancement; an audited organizer override invalidates the epoch. A Play seal requires resolved recording evidence even when an epoch was overridden. `OfficiatingMatch.lastShootoutActivityAt` tracks accepted real shootout actions and `shootoutInterruptedAt` records the approved 30-minute inactivity resolution without inventing an outcome. Forward-only migration: `20261215130000_officiating_device_recording`.

Officiating owns `OfficiatingRefereeInvite` (migration `20261221120000_officiating_referee_invite`). Publishing a Play game with a valid referee handle that no account holds saves the game and one open invite in the same transaction; an existing account gets the ordinary pending assignment. The invite stores the handle and SHA-256 hashes of the links issued to the organizer (the 50 newest), never a raw token. The token travels in the URL fragment and request bodies. The signed-out preview returns only the invited handle and state. Claiming requires an eligible account holding the exact normalized handle, creates the ordinary pending assignment, and resumes it for that account on repeat; the referee still accepts explicitly. An unclaimed invite ends at the game's start or kickoff, and any appointment or revoke on the board ends it. The organizer may sign the invited person up on the same device, which replaces the organizer's session there.

## Community cards and Play history

HOOMA NOW cards are read-only views of authorized Play, Pitch and Ride data, not separately stored cards. The API filters by the owning record's visibility and timing rules; an open board stops rendering a card at its cutoff. This does not delete or cancel the underlying match, booking, ride, share, or media. Play → Mine keeps all upcoming organized games available through pagination. Past games and Play Again share one latest-ten list of started games the user organized, sorted by kickoff and ID. This limit only affects the reads, not saving, attendance, or lifetime totals.
