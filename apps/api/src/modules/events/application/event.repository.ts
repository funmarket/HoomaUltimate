import type { MatchLocation, MatchLocator } from "./match-location.js";
import type {
  EventCreateInput,
  EventFormationInput,
  EventUpdateInput,
  FootballFormatInput,
} from "@hooma/contracts";
import type {
  GroupPlayBoardMatch,
  GroupPlayMatch,
  OpenPlayCalendar,
  PlayShareGroup,
  PlayShareTarget,
  PublicEvent,
  PublicEventPage,
} from "@hooma/contracts/events";

export interface EventPublicListInput {
  readonly type?: "PLAY" | "WATCH";
  readonly communityId?: string;
  readonly placeId?: string;
  readonly from: Date;
  readonly limit: number;
  readonly cursor?: string;
  readonly viewerUserId?: string;
}

export interface EventOpenPlayListInput {
  readonly placeId?: string;
  readonly availableOnly?: boolean;
  readonly from: Date;
  readonly limit: number;
  readonly cursor?: string;
  readonly format?: FootballFormatInput;
  readonly communityId?: string;
  /** Only games starting before this instant. */
  readonly before?: Date;
  readonly organiser?: boolean;
  /** Adds each game's map point. */
  readonly located?: boolean;
}

export interface EventAccessRecord {
  readonly communityId: string | null;
  readonly placeId: string | null;
  readonly type: "PLAY" | "WATCH";
  readonly playVisibility: "OPEN" | "PRIVATE" | null;
  readonly playFormat: FootballFormatInput | null;
  readonly playReconfirmation: boolean;
  readonly watchKind: "MATCH" | "CULTURAL" | null;
  readonly createdByUserId: string;
  readonly status: "PUBLISHED" | "CANCELLED" | "COMPLETED";
  readonly startsAt: Date;
  readonly endsAt: Date | null;
  readonly entryFeeMinor: bigint;
}

export type EventRsvpState = "CONFIRMED" | "WAITLISTED" | "CANCELLED" | "ATTENDED" | "NO_SHOW";

export interface SharedPlayBoardRead {
  readonly match: Omit<GroupPlayBoardMatch, "availability" | "joinStatus">;
  readonly capacity: number | null;
  readonly occupiedSeats: number;
  readonly waitlistEnabled: boolean;
  readonly isCreator: boolean;
  readonly hasEntryFee: boolean;
  readonly viewerRsvp: EventRsvpState | null;
}

export type EventPlayerInviteState = "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED";

export interface EventPlayerInviteRecord {
  readonly id: string;
  readonly eventId: string;
  readonly targetUserId: string;
  readonly invitedByUserId: string;
  readonly status: EventPlayerInviteState;
}

export interface PreviousPlayerForInvite {
  readonly userId: string;
  readonly gamesTogether: number;
  readonly presentation: {
    readonly displayName: string;
    readonly username: string;
    readonly photoUrl: string | null;
  } | null;
}

export type FormationSaveOutcome =
  { readonly record: unknown } | { readonly refused: "FORBIDDEN" | "STALE" | "PLAYER_NOT_JOINED" };

export interface LineupFormation {
  readonly id: string;
  readonly name: string;
  readonly published: boolean;
  readonly format: FootballFormatInput;
  readonly slots: readonly {
    readonly team: "A" | "B";
    readonly position: string;
    readonly label: string;
    readonly x: number;
    readonly y: number;
    readonly userId: string | null;
  }[];
}

export interface FormationRosterPlayer {
  readonly userId: string;
  readonly status: "CONFIRMED" | "ATTENDED";
  readonly presentation: {
    readonly displayName: string;
    readonly username: string;
    readonly photoUrl: string | null;
  } | null;
}

export interface AttendancePlayer {
  readonly userId: string;
  readonly status: "CONFIRMED" | "ATTENDED" | "NO_SHOW";
  readonly reconfirmedAt: Date | null;
  readonly presentation: FormationRosterPlayer["presentation"];
}

export type ReconfirmOutcome = "RECONFIRMED" | "ALREADY_RECONFIRMED" | "NOT_CONFIRMED";
export interface AttendanceTally {
  readonly attended: number;
  readonly noShow: number;
}

export type NoShowOutcome = "MARKED" | "ALREADY_MARKED" | "ATTENDED" | "NOT_ELIGIBLE";
export type NoShowClearOutcome = "CLEARED" | "NOT_MARKED";
export type AttendedMarkOutcome = "MARKED" | "ALREADY_MARKED" | "NOT_ELIGIBLE";
export type AttendedClearOutcome = "CLEARED" | "NOT_MARKED" | "CHECKED_IN";

export interface EventRepository {
  listPlayShareTargets(userId: string): Promise<PlayShareTarget[]>;
  listSharedPlay(userId: string, group: PlayShareGroup, now: Date): Promise<GroupPlayMatch[]>;
  listSharedPlayBoard(
    userId: string,
    group: PlayShareGroup,
    now: Date,
    placement?: "HOME",
  ): Promise<SharedPlayBoardRead[]>;
  listPublic(input: EventPublicListInput): Promise<PublicEventPage>;
  listOpenPlay(input: EventOpenPlayListInput): Promise<PublicEventPage>;
  openPlayCalendar(availableOnly: boolean): Promise<OpenPlayCalendar>;
  getPublic(
    eventId: string,
    includeCancelled?: boolean,
    includePlayCreator?: boolean,
  ): Promise<PublicEvent | null>;
  getPlayOfficialResult?(eventId: string): Promise<{ homeScore: number; awayScore: number } | null>;
  access(eventId: string): Promise<EventAccessRecord | null>;
  /** What to look up for a Play game that has no point of its own; null when it has one. */
  unpinnedMatch(eventId: string): Promise<Parameters<MatchLocator>[0] | null>;
  setMatchLocation(eventId: string, location: MatchLocation): Promise<void>;
  /** The exact map pin of an Other location game; null when none is stored. */
  manualVenuePin(eventId: string): Promise<{ latitude: number; longitude: number } | null>;
  /** `null` is a signed-out visitor: only an `OPEN` game is accessible. */
  canAccessPlay(eventId: string, userId: string | null): Promise<boolean>;
  /** Organisers and players of a cancelled Play game may read it as history; nobody else. */
  canViewCancelledPlay(eventId: string, userId: string): Promise<boolean>;
  getRsvp(
    eventId: string,
    userId: string,
  ): Promise<{ status: EventRsvpState; reconfirmedAt: Date | null } | null>;
  reconfirm(eventId: string, userId: string): Promise<ReconfirmOutcome>;
  formationRoster(eventId: string): Promise<FormationRosterPlayer[]>;
  attendanceRoster(eventId: string): Promise<AttendancePlayer[]>;
  attendanceTallies(userIds: string[]): Promise<Map<string, AttendanceTally>>;
  markNoShow(eventId: string, targetUserId: string): Promise<NoShowOutcome>;
  clearNoShow(eventId: string, targetUserId: string): Promise<NoShowClearOutcome>;
  markAttended(eventId: string, targetUserId: string): Promise<AttendedMarkOutcome>;
  clearAttended(eventId: string, targetUserId: string): Promise<AttendedClearOutcome>;
  placePlayCommunityShare(userId: string, eventId: string, group: PlayShareGroup): Promise<void>;
  playHomeShare(
    userId: string,
    eventId: string,
    shared?: boolean,
  ): Promise<{ shared: boolean; eligible: boolean }>;
  listMinePlayEvents(
    userId: string,
    query: { cursor?: { startsAt: Date; id: string } | null; limit: number },
  ): Promise<{ items: PublicEvent[]; nextCursor: string | null }>;
  /** Confirmed or attended players of Play games the organizer hosted or played in, started inside the window. */
  recentPlayParticipants(
    organizerId: string,
    window: { from: Date; to: Date },
  ): Promise<PlayParticipantPerson[]>;
  create(
    userId: string,
    input: EventCreateInput,
    location?: MatchLocation | null,
  ): Promise<PublicEvent>;
  /** Creates the game and its later weekly copies atomically; returns the first game. */
  createWeekly(
    userId: string,
    input: EventCreateInput,
    later: ReadonlyArray<{ startsAt: Date; endsAt: Date | null }>,
    location?: MatchLocation | null,
  ): Promise<PublicEvent>;
  update(eventId: string, input: EventUpdateInput): Promise<PublicEvent>;
  cancel(eventId: string): Promise<unknown>;
  complete(eventId: string): Promise<PublicEvent | null>;
  join(
    eventId: string,
    userId: string,
  ): Promise<{ status: "CONFIRMED" | "WAITLISTED"; promotedUserId?: string }>;
  cancelRsvp(
    eventId: string,
    userId: string,
  ): Promise<{ cancelled: boolean; promotedUserId: string | null }>;
  listManagedPlayEvents(userId: string, pastBefore?: Date): Promise<PublicEvent[]>;
  /** Players of the organiser's earlier games in this community who are not yet in or invited to `eventId`. */
  previousPlayersForInvite(input: {
    eventId: string;
    organiserUserId: string;
    communityId: string | null;
    targetUserId?: string;
    limit: number;
  }): Promise<PreviousPlayerForInvite[]>;
  upsertPlayerInvite(
    eventId: string,
    targetUserId: string,
    invitedByUserId: string,
  ): Promise<unknown>;
  listIncomingPlayerInvites(targetUserId: string): Promise<unknown[]>;
  listPendingPlayerInvitesForManager(userId: string): Promise<EventPlayerInviteRecord[]>;
  getPlayerInviteForTarget(
    inviteId: string,
    targetUserId: string,
  ): Promise<EventPlayerInviteRecord | null>;
  acceptPlayerInvite(
    inviteId: string,
    targetUserId: string,
  ): Promise<{ invite: unknown; rsvp: { status: "CONFIRMED" | "WAITLISTED" } } | null>;
  declinePlayerInvite(inviteId: string, targetUserId: string): Promise<unknown | null>;
  /** Saves under the event lock; authority, roster and the base record are checked there. */
  createFormation(
    userId: string,
    eventId: string,
    input: EventFormationInput,
    asLineupManager: boolean,
  ): Promise<FormationSaveOutcome>;
  lineupManager(eventId: string): Promise<string | null>;
  appointLineupManager(eventId: string, userId: string): Promise<boolean>;
  removeLineupManager(eventId: string): Promise<void>;
  canViewMemberContent(eventId: string, userId: string): Promise<boolean>;
  listFormations(eventId: string, includeDrafts: boolean): Promise<unknown>;
  latestFormation(eventId: string, includeDrafts: boolean): Promise<LineupFormation | null>;
  checkIn(
    eventId: string,
    userId: string,
    latitude?: number | null,
    longitude?: number | null,
  ): Promise<unknown>;
  listChat(eventId: string, userId: string): Promise<unknown | null>;
  postChat(eventId: string, userId: string, body: string): Promise<unknown | null>;
}

export interface PlayParticipantPerson {
  readonly userId: string;
  readonly username: string;
  readonly displayName: string;
}
