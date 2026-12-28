import type { PlayAttendanceSummary } from "@hooma/contracts/play";
import type { FootballFormatInput } from "@hooma/contracts";
import type { OpenPlayCalendar, PublicEvent, PublicEventPage } from "@hooma/contracts/events";

export interface PlayTeamOfferRecord {
  readonly id: string;
  readonly teamId: string;
  readonly targetUserId: string;
}

export interface PlayTeamOfferGateway {
  sendPlayerOfferToUser(
    actorUserId: string,
    teamId: string,
    targetUserId: string,
    message: string | null,
  ): Promise<unknown>;
  pendingPlayerOffersForRecruiter(actorUserId: string): Promise<PlayTeamOfferRecord[]>;
  organizerTeamPeople(userId: string): Promise<PlayTeamPerson[]>;
}

export interface PlayTeamPerson {
  readonly userId: string;
  readonly username: string;
  readonly displayName: string;
  readonly role: "PLAYER" | "COACH" | "ASSISTANT";
}

export interface PlayManagedEventRecord {
  readonly id: string;
  readonly title: string;
  readonly startsAt: string;
}

export interface PlayEventInviteRecord {
  readonly id: string;
  readonly eventId: string;
  readonly targetUserId: string;
}

export interface PlayEventGateway {
  listOpenPlay(input: {
    limit: number;
    cursor?: string;
    availableOnly?: boolean;
    from?: Date;
    format?: FootballFormatInput;
    communityId?: string;
    before?: Date;
    organiser?: boolean;
  }): Promise<PublicEventPage>;
  openPlayCalendar(availableOnly: boolean): Promise<OpenPlayCalendar>;
  getVisiblePlay(eventId: string, viewerUserId: string | null): Promise<PublicEvent>;
  invitePlayer(actorUserId: string, eventId: string, targetUserId: string): Promise<unknown>;
  pendingPlayerInvitesForManager(actorUserId: string): Promise<PlayEventInviteRecord[]>;
  listManagedPlayEvents(actorUserId: string, pastBefore?: Date): Promise<PlayManagedEventRecord[]>;
  listMinePlayEvents(
    actorUserId: string,
    cursor?: string | null,
    limit?: number,
  ): Promise<{ items: PlayManagedEventRecord[]; nextCursor: string | null }>;
  attendanceSummaries(userIds: string[]): Promise<Map<string, PlayAttendanceSummary>>;
  recentPlayParticipants(organizerId: string): Promise<PlayParticipantPerson[]>;
}

export interface PlayParticipantPerson {
  readonly userId: string;
  readonly username: string;
  readonly displayName: string;
}

/** Pitch-owned answer for Player Cards; independent of the attendance rate. */
export interface PlayPitchStandingGateway {
  playersWithActiveNoShowWarning(userIds: string[]): Promise<ReadonlySet<string>>;
}
