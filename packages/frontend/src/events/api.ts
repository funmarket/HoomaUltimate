import type { EventCreateInput, EventFormationInput, EventUpdateInput } from "@hooma/contracts";
import type {
  EventDirectionsVenue,
  EventShareCreated,
  EventShareStatus,
  EventSharedGame,
  PublicEvent,
  PlayShareGroup,
  PlayRefereeUserSearchScope,
  PublicEventPage,
} from "@hooma/contracts/events";
import {
  groupPlayBoardResponseSchema,
  groupPlayMatchesResponseSchema,
  playShareTargetsResponseSchema,
} from "@hooma/contracts/events";
import type { RefereeAppointmentSearchResult } from "@hooma/contracts/profile";
import type { DrivingDirectionsResult } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { request, requestOrGuest, requestBinary, type HoomaTransport } from "../http";

export type { PublicEvent, PublicEventPage } from "@hooma/contracts/events";
export type PublicWatchQuery = {
  cursor?: string | undefined;
  placeId?: string;
  limit?: number;
};
export type EventRsvpState = "CONFIRMED" | "WAITLISTED" | "CANCELLED" | "ATTENDED" | "NO_SHOW";
export type EventParticipationActions = {
  isCreator: boolean;
  canManage: boolean;
  canJoin: boolean;
  canCancelRsvp: boolean;
  canCheckIn: boolean;
  checkInOpensAt: string;
  attended: boolean;
  checkInUnavailableReason: string | null;
  reconfirmation: {
    enabled: boolean;
    opensAt: string;
    reconfirmedAt: string | null;
    canReconfirm: boolean;
  };
};
export type EventAttendancePlayer = {
  userId: string;
  status: "CONFIRMED" | "ATTENDED" | "NO_SHOW";
  reconfirmedAt: string | null;
  isOrganizer?: boolean;
  presentation: { displayName: string; username: string; photoUrl: string | null } | null;
};
export type PreviousPlayerForInvite = {
  readonly userId: string;
  readonly gamesTogether: number;
  readonly presentation: {
    readonly displayName: string;
    readonly username: string;
    readonly photoUrl: string | null;
  } | null;
};

export type EventAttendanceRoster = {
  window: { opensAt: string; closesAt: string; open: boolean };
  attendedWindow?: { opensAt: string; closesAt: string; open: boolean };
  players: EventAttendancePlayer[];
};
export type MyEventRsvp = {
  rsvp: { status: EventRsvpState } | null;
  actions: EventParticipationActions;
};
export type EventPlayerInvite = {
  id: string;
  eventId: string;
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED";
  createdAt: string;
  respondedAt: string | null;
  event: {
    id: string;
    title: string;
    startsAt: string;
    timezone: string;
    venueName: string | null;
    address: string | null;
  };
};
export type FormationRosterPlayer = {
  userId: string;
  status: "CONFIRMED" | "ATTENDED";
  presentation: { displayName: string; username: string; photoUrl: string | null } | null;
};
export type FormationRoster = { players: FormationRosterPlayer[] };
export type EventLineupSlot = {
  team: "A" | "B";
  position: string;
  label: string;
  x: number;
  y: number;
  userId: string | null;
};
export type EventLineup = {
  recordId: string | null;
  name: string | null;
  published: boolean | null;
  format: string | null;
  slots: EventLineupSlot[];
  players: FormationRosterPlayer[];
  editableTeams: ("A" | "B")[];
  /** Only the organizer receives it. */
  lineupManager: { userId: string | null; candidateIds: string[] } | null;
};
export type FormationRecord = {
  id: string;
  name: string;
  format: string;
  published: boolean;
  slots: {
    id: string;
    userId: string | null;
    team: "A" | "B";
    position: string;
    label: string;
    x: number;
    y: number;
  }[];
};
export type EventChatRecord = {
  id: string;
  body: string;
  userId: string;
  createdAt: string;
  isMine?: boolean;
  user?: {
    presentation: { displayName: string; username: string; photoUrl: string | null } | null;
  };
};

function publicWatchPath(query: PublicWatchQuery = {}): string {
  const params = new URLSearchParams({ type: "WATCH", limit: String(query.limit ?? 50) });
  if (query.cursor) params.set("cursor", query.cursor);
  if (query.placeId) params.set("placeId", query.placeId);
  return `/api/public/v1/events?${params.toString()}`;
}

function sharedPlayPath(group: PlayShareGroup) {
  return `/api/v1/events/shared-with/${group.kind}/${encodeURIComponent(group.targetId)}`;
}

export function createEventApi(transport: HoomaTransport) {
  return {
    playShareTargets: (signal?: AbortSignal) =>
      request<unknown>(transport, "/api/v1/events/share-targets", {
        signal: signal ?? null,
      }).then((body) => playShareTargetsResponseSchema.parse(body)),
    sharedPlay: (group: PlayShareGroup, signal?: AbortSignal) =>
      request<unknown>(transport, sharedPlayPath(group), { signal: signal ?? null }).then((body) =>
        groupPlayMatchesResponseSchema.parse(body),
      ),
    sharedPlayBoard: (group: PlayShareGroup, signal?: AbortSignal) =>
      request<unknown>(transport, `${sharedPlayPath(group)}?view=board`, {
        signal: signal ?? null,
      }).then((body) => groupPlayBoardResponseSchema.parse(body)),
    refereeCandidates: (query: string, scope: PlayRefereeUserSearchScope, signal: AbortSignal) => {
      const params = new URLSearchParams({ query });
      if (scope.eventId) params.set("eventId", scope.eventId);
      if (scope.communityId) params.set("communityId", scope.communityId);
      if (scope.pitchBookingId) params.set("pitchBookingId", scope.pitchBookingId);
      return request<RefereeAppointmentSearchResult>(
        transport,
        `/api/v1/events/referee/candidates?${params}`,
        { signal },
      );
    },
    publicWatch: (query: PublicWatchQuery = {}) =>
      request<PublicEventPage>(transport, publicWatchPath(query)),
    publicDetail: (id: string) =>
      request<PublicEvent>(transport, `/api/public/v1/events/${encodeURIComponent(id)}`),
    directionsVenue: (id: string, signal: AbortSignal) =>
      requestOrGuest<EventDirectionsVenue | null>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/directions`,
        `/api/public/v1/events/${encodeURIComponent(id)}/directions`,
        { signal },
      ),
    drivingDirections: (id: string, origin: GeographicCoordinates, signal: AbortSignal) =>
      request<DrivingDirectionsResult>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/directions`,
        { method: "POST", body: JSON.stringify({ origin }), signal },
      ),
    manage: (id: string, signal?: AbortSignal) =>
      request<PublicEvent>(transport, `/api/v1/events/${encodeURIComponent(id)}/manage`, {
        signal: signal ?? null,
      }),
    incomingInvites: () =>
      request<EventPlayerInvite[]>(transport, "/api/v1/events/invitations/incoming"),
    acceptInvite: (inviteId: string) =>
      request<{ invite: EventPlayerInvite; rsvp: { status: "CONFIRMED" | "WAITLISTED" } }>(
        transport,
        `/api/v1/events/invitations/${encodeURIComponent(inviteId)}/accept`,
        { method: "POST" },
      ),
    declineInvite: (inviteId: string) =>
      request<{ invite: EventPlayerInvite }>(
        transport,
        `/api/v1/events/invitations/${encodeURIComponent(inviteId)}/decline`,
        { method: "POST" },
      ),
    myRsvp: (id: string) =>
      request<MyEventRsvp>(transport, `/api/v1/events/${encodeURIComponent(id)}/rsvp`),
    reconfirm: (id: string) =>
      request<{ reconfirmedAt: string }>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/reconfirmation`,
        { method: "POST" },
      ),
    formationRoster: (id: string) =>
      request<FormationRoster>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/formation-roster`,
      ),
    lineup: (id: string, signal?: AbortSignal) =>
      requestOrGuest<EventLineup>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/lineup`,
        `/api/public/v1/events/${encodeURIComponent(id)}/lineup`,
        { signal: signal ?? null },
      ),
    create: (input: EventCreateInput) =>
      request<PublicEvent>(transport, "/api/v1/events", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    update: (id: string, input: EventUpdateInput) =>
      request<PublicEvent>(transport, `/api/v1/events/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    uploadCulturalPoster: (id: string, file: Blob, contentType: string) =>
      requestBinary<{ mediaId: string; imageUrl: string }>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/cultural-poster`,
        file,
        contentType,
        { method: "PUT" },
      ),
    deleteCulturalPoster: (id: string) =>
      request<{ ok: true }>(transport, `/api/v1/events/${encodeURIComponent(id)}/cultural-poster`, {
        method: "DELETE",
      }),
    uploadMatchLogo: (id: string, slot: "teamOne" | "teamTwo", file: Blob, contentType: string) =>
      requestBinary<{ mediaId: string; imageUrl: string }>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/match-logo/${slot}`,
        file,
        contentType,
        { method: "PUT" },
      ),
    deleteMatchLogo: (id: string, slot: "teamOne" | "teamTwo") =>
      request<{ ok: true }>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/match-logo/${slot}`,
        { method: "DELETE" },
      ),
    matchLogoMediaUrl: (id: string, slot: "teamOne" | "teamTwo", mediaId: string) =>
      `/api/public/v1/events/${encodeURIComponent(id)}/match-logo/${slot}/${encodeURIComponent(mediaId)}`,
    join: (id: string) =>
      request<{ status: "CONFIRMED" | "WAITLISTED" }>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/join`,
        { method: "POST" },
      ),
    cancelRsvp: (id: string) =>
      request<{ cancelled: boolean; promotedUserId: string | null }>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/rsvp`,
        { method: "DELETE" },
      ),
    cancel: (id: string) =>
      request(transport, `/api/v1/events/${encodeURIComponent(id)}/cancel`, { method: "POST" }),
    complete: (id: string) =>
      request(transport, `/api/v1/events/${encodeURIComponent(id)}/complete`, { method: "POST" }),
    appointLineupManager: (id: string, userId: string) =>
      request<{ userId: string }>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/lineup-manager`,
        { method: "PUT", body: JSON.stringify({ userId }) },
      ),
    removeLineupManager: (id: string) =>
      request<{ userId: null }>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/lineup-manager`,
        { method: "DELETE" },
      ),
    formations: (id: string) =>
      request<FormationRecord[]>(transport, `/api/v1/events/${encodeURIComponent(id)}/formations`),
    createFormation: (id: string, input: EventFormationInput) =>
      request<FormationRecord>(transport, `/api/v1/events/${encodeURIComponent(id)}/formations`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    checkIn: (id: string, latitude?: number, longitude?: number, signal?: AbortSignal) =>
      request(transport, `/api/v1/events/${encodeURIComponent(id)}/check-in`, {
        method: "POST",
        body: JSON.stringify({ latitude: latitude ?? null, longitude: longitude ?? null }),
        ...(signal ? { signal } : {}),
      }),
    sharedGame: (token: string) =>
      request<EventSharedGame>(
        transport,
        `/api/public/v1/events/shares/${encodeURIComponent(token)}`,
      ),
    shareStatus: (id: string) =>
      request<EventShareStatus>(transport, `/api/v1/events/${encodeURIComponent(id)}/shares`),
    createShare: (id: string) =>
      request<EventShareCreated>(transport, `/api/v1/events/${encodeURIComponent(id)}/shares`, {
        method: "POST",
      }),
    revokeShare: (id: string) =>
      request(transport, `/api/v1/events/${encodeURIComponent(id)}/shares`, { method: "DELETE" }),
    previousPlayers: (id: string) =>
      request<{ players: PreviousPlayerForInvite[] }>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/previous-players`,
      ),
    invitePreviousPlayer: (id: string, userId: string) =>
      request<unknown>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/previous-players/${encodeURIComponent(userId)}/invitation`,
        { method: "POST" },
      ),
    attendance: (id: string) =>
      request<EventAttendanceRoster>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/attendance`,
      ),
    setNoShow: (id: string, userId: string, noShow: boolean) =>
      request(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/attendance/${encodeURIComponent(userId)}/no-show`,
        { method: noShow ? "PUT" : "DELETE" },
      ),
    setAttended: (id: string, userId: string, attended: boolean) =>
      request(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/attendance/${encodeURIComponent(userId)}/attended`,
        { method: attended ? "PUT" : "DELETE" },
      ),
    homeNowShareStatus: (id: string, signal?: AbortSignal) =>
      request<{ shared: boolean; eligible: boolean }>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/home-now-share`,
        signal ? { signal } : undefined,
      ),
    setHomeNowShare: (id: string, shared: boolean) =>
      request<void>(transport, `/api/v1/events/${encodeURIComponent(id)}/home-now-share`, {
        method: shared ? "PUT" : "DELETE",
      }),
    placeCommunityShare: (id: string, group: PlayShareGroup) =>
      request(transport, `/api/v1/events/${encodeURIComponent(id)}/community-share`, {
        method: "POST",
        body: JSON.stringify(group),
      }),
    chat: (id: string) =>
      request<EventChatRecord[]>(transport, `/api/v1/events/${encodeURIComponent(id)}/chat`),
    postChat: (id: string, body: string) =>
      request<EventChatRecord>(
        transport,
        `/api/v1/events/${encodeURIComponent(id)}/chat/messages`,
        { method: "POST", body: JSON.stringify({ body }) },
      ),
  };
}
