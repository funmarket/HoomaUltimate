import type {
  InterfaceLanguageResponse,
  InterfaceLanguageUpdateInput,
} from "@hooma/contracts/interface-language";
import {
  legacyNotificationInboxView,
  notificationInboxClientView,
  notificationReadAllSchema,
  notificationReadSchema,
  userNotificationPageSchema,
  type NotificationListQuery,
} from "@hooma/contracts/notifications";
import { whistleNotificationActionSchema } from "@hooma/contracts/whistle";
import type { WhistleBoardPage, WhistleBoardQuery } from "@hooma/contracts/whistle";
import { createAthletesApi } from "./athletes/api";
import { createPageBannerApi } from "./page-banner/api";
import type { AthletesPublicDetail, AthletesPublicSummary } from "@hooma/contracts/athletes";
import type {
  LoginInput,
  MeResponse,
  ProfilePresentationUpdateInput,
  RegisterInput,
  TeamCapabilityInput,
  TeamChallengeCreateInput,
  TeamCreateInput,
  TeamLineupInput,
  TeamUpdateInput,
} from "@hooma/contracts";
import type {
  PasswordRecoveryCodeResponse,
  PasswordRecoveryConfirmInput,
  PasswordRecoveryRequestInput,
} from "@hooma/contracts/auth-recovery";
import type {
  CommunityCreateInput,
  CommunityJoinRequest,
  CommunityJoinRequestForFounder,
  CommunityJoinResult,
  CommunityPublicDetail,
  CommunityPublicSummary,
  CommunityRole,
  CommunityUpdateInput,
  CommunityVisibility,
} from "@hooma/contracts/communities";
import { HoomaApiError, request, requestBinary, requestBlob, type HoomaTransport } from "./http";

export { HoomaApiError, request, requestBinary, requestBlob } from "./http";
export type { HoomaTransport } from "./http";
export type {
  CommunityCreateInput,
  CommunityJoinRequest,
  CommunityJoinRequestForFounder,
  CommunityJoinResult,
  CommunityRole,
  CommunityUpdateInput,
  CommunityVisibility,
};

export type PublicProfile = {
  presentation: {
    username: string;
    displayName: string;
    photoUrl: string | null;
    bio: string | null;
  };
  teams: {
    id: string;
    name: string;
    slug: string;
    badgeUrl: string | null;
  }[];
};
export type PublicCommunitySummary = CommunityPublicSummary;
export type PublicCommunityDetail = CommunityPublicDetail;
export type PublicCommunityList = {
  items: PublicCommunitySummary[];
  nextCursor: string | null;
};
export type PublicAthletesSummary = AthletesPublicSummary;
export type PublicAthletesDetail = AthletesPublicDetail;
export type PublicAthletesList = {
  items: PublicAthletesSummary[];
  nextCursor: string | null;
};
export type CreatedCommunity = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  city: string | null;
  houma: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  visibility: CommunityVisibility;
  joinPolicy: "OPEN" | "APPROVAL_REQUIRED";
  status: "ACTIVE" | "ARCHIVED";
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
};
export type CommunityMember = {
  userId: string;
  role: CommunityRole;
  joinedAt: string;
  presentation: {
    displayName: string;
    username: string;
    photoUrl: string | null;
  } | null;
};
export type WhistleListItem = {
  id: string;
  authorUserId: string;
  body: string;
  createdAt: string;
  expiresAt: string;
  author?: {
    presentation: {
      displayName: string;
      username: string;
      photoUrl: string | null;
    } | null;
  };
};
export type WhistleList = {
  serverNow?: string;
  items: WhistleListItem[];
  remainingToday: number;
  resetsAt: string;
  nextCursor: string | null;
};
export type PublicTeamSummary = {
  id: string;
  slug: string;
  name: string;
  motto: string | null;
  city: string | null;
  houma: string | null;
  badgeUrl: string | null;
  bannerUrl: string | null;
  communityId: string | null;
  _count: { players: number };
  /** Photos of the first active players, never names. */
  memberPreview: { photoUrl: string | null }[];
};
export type PublicTeamList = {
  items: PublicTeamSummary[];
  nextCursor: string | null;
};
export type ManagedTeam = {
  id: string;
  name: string;
  slug: string;
  badgeUrl: string | null;
  bannerUrl: string | null;
  communityId: string | null;
  city: string | null;
  houma: string | null;
};
export type TeamRosterPlayer = {
  id: string;
  userId: string;
  joinedAt: string;
  user: {
    presentation: {
      displayName: string;
      username: string;
      photoUrl?: string | null;
    } | null;
  };
};
export type TeamLineupSlotView = {
  id?: string;
  teamPlayerId: string | null;
  position: string;
  x: number;
  y: number;
  isStarter: boolean;
  sortOrder: number;
};
export type TeamLineupView = {
  id: string;
  name: string;
  formation: string;
  matchFormat: string;
  published: boolean;
  isCurrent: boolean;
  updatedAt?: string;
  slots: TeamLineupSlotView[];
};
export type TeamControlDetail = {
  id: string;
  communityId: string | null;
  slug: string;
  name: string;
  motto: string | null;
  city: string | null;
  houma: string | null;
  badgeUrl: string | null;
  bannerUrl: string | null;
  community: { id: string; name: string; slug: string } | null;
  players: TeamRosterPlayer[];
  responsibilities: {
    userId: string;
    role: "COACH" | "ASSISTANT";
    user: { presentation: { displayName: string; username?: string } | null };
  }[];
  lineups?: TeamLineupView[];
};
export type TeamGamePlace = {
  id: string;
  name: string;
  address: string;
  city: string | null;
  houma: string | null;
};
export type TeamChallengeSummary = {
  id: string;
  challengerTeamId: string;
  challengedTeamId: string;
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED";
  format: string;
  proposedAt: string | null;
  proposedEndsAt?: string | null;
  placeId: string | null;
  venueName: string | null;
  address: string | null;
  place: TeamGamePlace | null;
  message: string | null;
  challengerTeam: { id: string; name: string; badgeUrl?: string | null };
  challengedTeam: { id: string; name: string; badgeUrl?: string | null };
  game?: { id: string; status?: string; place?: TeamGamePlace | null } | null;
};
/** Team identity on a Game card; the extras are present on the Games list only. */
export type TeamGameCardTeam = {
  id: string;
  name: string;
  badgeUrl?: string | null;
  gamesPlayed?: number;
  coach?: { displayName: string; photoUrl: string | null } | null;
  community?: { name: string } | null;
};
export type TeamGameSummary = {
  id: string;
  kind?: "CHALLENGE" | "INTERNAL";
  format?: string;
  challengeId: string | null;
  status: "SCHEDULING" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "ABANDONED";
  scheduledAt: string | null;
  endsAt?: string | null;
  placeId: string | null;
  venueName: string | null;
  address: string | null;
  place: TeamGamePlace | null;
  homeTeam: TeamGameCardTeam;
  awayTeam: TeamGameCardTeam;
};
export type TeamGameDetail = TeamGameSummary & {
  challenge: { id: string; status: TeamChallengeSummary["status"]; message: string | null } | null;
};
export type TeamChallengeMessageView = {
  id: string;
  challengeId: string;
  authorUserId: string;
  body: string;
  createdAt: string;
  author?: { presentation: { displayName: string; username: string } | null };
  /** The Team that sent the message; null for messages from before Team senders. */
  senderTeam?: { id: string; name: string } | null;
};
export type TeamListFilters = {
  search?: string;
  city?: string;
  houma?: string;
  cursor?: string;
  limit?: number;
};
export type PlatformAdminOverview = {
  users: number;
  activePlatformAdmins: number;
  auditEntries: number;
};
export type { UserNotificationItem, UserNotificationPage } from "@hooma/contracts/notifications";

function parseNotificationResponse<T>(
  schema: { safeParse(body: unknown): { success: true; data: T } | { success: false } },
  body: unknown,
): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new HoomaApiError("Invalid notification response. Please try again.", 502);
  }
  return parsed.data;
}

function publicListPath(filters: TeamListFilters = {}): string {
  const params = new URLSearchParams();
  const search = filters.search?.trim();
  const city = filters.city?.trim();
  const houma = filters.houma?.trim();
  if (search) params.set("search", search);
  if (city) params.set("city", city);
  if (houma) params.set("houma", houma);
  if (filters.cursor) params.set("cursor", filters.cursor);
  params.set("limit", String(filters.limit ?? 30));
  return `/api/public/v1/teams?${params.toString()}`;
}

function whistleListPath(path: string, cursor?: string): string {
  return cursor ? `${path}?cursor=${encodeURIComponent(cursor)}` : path;
}

export function createHoomaApi(transport: HoomaTransport) {
  const identity = {
    register: (input: RegisterInput) =>
      request<{ ok: true }>(transport, "/api/public/v1/auth/register", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    login: (input: LoginInput) =>
      request<{ ok: true }>(transport, "/api/public/v1/auth/login", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    requestPasswordRecovery: (input: PasswordRecoveryRequestInput) =>
      request<{ ok: true }>(transport, "/api/public/v1/auth/password-recovery/request", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    confirmPasswordRecovery: (input: PasswordRecoveryConfirmInput) =>
      request<{ ok: true }>(transport, "/api/public/v1/auth/password-recovery/confirm", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    passwordRecoveryCodeFromNotification: (notificationId: string) =>
      request<PasswordRecoveryCodeResponse>(
        transport,
        `/api/v1/auth/password-recovery/notifications/${encodeURIComponent(notificationId)}/code`,
        { method: "POST" },
      ),
    logout: () =>
      request<{ ok: true }>(transport, "/api/v1/auth/logout", {
        method: "POST",
      }),
    publicProfile: (username: string) =>
      request<PublicProfile>(transport, `/api/public/v1/profiles/${encodeURIComponent(username)}`),
    me: () => request<MeResponse>(transport, "/api/v1/me"),
    meOptional: () => request<MeResponse | null>(transport, "/api/public/v1/auth/session"),
    updatePresentation: (input: ProfilePresentationUpdateInput) =>
      request<MeResponse>(transport, "/api/v1/me/presentation", {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    updateInterfaceLanguage: (input: InterfaceLanguageUpdateInput) =>
      request<InterfaceLanguageResponse>(transport, "/api/v1/me/interface-language", {
        method: "PUT",
        body: JSON.stringify(input),
      }),
  };
  const platformAdmin = {
    overview: () => request<PlatformAdminOverview>(transport, "/api/v1/admin/overview"),
  };
  const communities = {
    uploadIdentity: (id: string, slot: "logo" | "banner", file: File) =>
      requestBinary<{ mediaId: string }>(
        transport,
        "/api/v1/communities/" + encodeURIComponent(id) + "/identity/" + slot + "/upload",
        file,
        file.type,
        { method: "POST" },
      ),
    publicList: () =>
      request<PublicCommunityList>(transport, "/api/public/v1/communities?limit=30"),
    publicDetail: (id: string) =>
      request<PublicCommunityDetail>(
        transport,
        `/api/public/v1/communities/${encodeURIComponent(id)}`,
      ),
    create: (input: CommunityCreateInput) =>
      request<CreatedCommunity>(transport, "/api/v1/communities", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    update: (id: string, input: CommunityUpdateInput) =>
      request<CreatedCommunity>(transport, `/api/v1/communities/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    archive: (id: string) =>
      request<{ ok: true }>(transport, `/api/v1/communities/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
    join: (id: string) =>
      request<CommunityJoinResult>(
        transport,
        `/api/v1/communities/${encodeURIComponent(id)}/join`,
        {
          method: "POST",
        },
      ),
    myJoinRequest: (id: string) =>
      request<{ request: CommunityJoinRequest | null }>(
        transport,
        `/api/v1/communities/${encodeURIComponent(id)}/join-request`,
      ),
    cancelJoinRequest: (id: string) =>
      request<{ ok: true }>(
        transport,
        `/api/v1/communities/${encodeURIComponent(id)}/join-request`,
        { method: "DELETE" },
      ),
    joinRequests: (id: string) =>
      request<{ requests: CommunityJoinRequestForFounder[] }>(
        transport,
        `/api/v1/communities/${encodeURIComponent(id)}/join-requests`,
      ),
    approveJoinRequest: (id: string, userId: string) =>
      request<{ ok: true }>(
        transport,
        `/api/v1/communities/${encodeURIComponent(id)}/join-requests/${encodeURIComponent(userId)}/approve`,
        { method: "POST" },
      ),
    declineJoinRequest: (id: string, userId: string) =>
      request<{ ok: true }>(
        transport,
        `/api/v1/communities/${encodeURIComponent(id)}/join-requests/${encodeURIComponent(userId)}/decline`,
        { method: "POST" },
      ),
    leave: (id: string) =>
      request<{ ok: true }>(transport, `/api/v1/communities/${encodeURIComponent(id)}/membership`, {
        method: "DELETE",
      }),
    members: (id: string) =>
      request<CommunityMember[]>(
        transport,
        `/api/v1/communities/${encodeURIComponent(id)}/members`,
      ),
    addMember: (id: string, username: string) =>
      request<{ member: { userId: string; username: string } }>(
        transport,
        `/api/v1/communities/${encodeURIComponent(id)}/members`,
        { method: "POST", body: JSON.stringify({ username }) },
      ),
    removeMember: (id: string, userId: string) =>
      request<{ ok: true }>(
        transport,
        `/api/v1/communities/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`,
        { method: "DELETE" },
      ),
    appointCoach: (id: string, userId: string) =>
      request<{ ok: true }>(transport, `/api/v1/communities/${encodeURIComponent(id)}/coaches`, {
        method: "POST",
        body: JSON.stringify({ userId }),
      }),
    revokeCoach: (id: string, userId: string) =>
      request<{ ok: true }>(
        transport,
        `/api/v1/communities/${encodeURIComponent(id)}/coaches/${encodeURIComponent(userId)}`,
        { method: "DELETE" },
      ),
  };
  const whistles = {
    board(query: WhistleBoardQuery, signal?: AbortSignal) {
      const params = new URLSearchParams();
      if (query.category) params.set("category", query.category);
      if (query.cursor) params.set("cursor", query.cursor);
      if (query.search) params.set("search", query.search);
      return request<WhistleBoardPage>(
        transport,
        `/api/v1/whistles/board?${params}`,
        signal ? { signal } : undefined,
      );
    },
    boardConversation(activityId: string, cursor?: string) {
      const params = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
      return request<WhistleList>(
        transport,
        `/api/v1/whistles/contexts/BOARD_ACTIVITY/${encodeURIComponent(activityId)}${params}`,
      );
    },
    sendBoardWhistle(activityId: string, body: string) {
      return request<{ whistle: WhistleListItem; remainingToday: number; resetsAt: string }>(
        transport,
        `/api/v1/whistles/contexts/BOARD_ACTIVITY/${encodeURIComponent(activityId)}`,
        { method: "POST", body: JSON.stringify({ body }) },
      );
    },
    community: (communityId: string, cursor?: string) =>
      request<WhistleList>(
        transport,
        whistleListPath(
          `/api/v1/whistles/contexts/COMMUNITY/${encodeURIComponent(communityId)}`,
          cursor,
        ),
      ),
    sendToCommunity: (communityId: string, body: string) =>
      request<{
        whistle: WhistleListItem;
        remainingToday: number;
        resetsAt: string;
      }>(transport, `/api/v1/whistles/contexts/COMMUNITY/${encodeURIComponent(communityId)}`, {
        method: "POST",
        body: JSON.stringify({ body }),
      }),
    athletes: (athletesCommunityId: string, cursor?: string) =>
      request<WhistleList>(
        transport,
        whistleListPath(
          `/api/v1/whistles/contexts/ATHLETES/${encodeURIComponent(athletesCommunityId)}`,
          cursor,
        ),
      ),
    team: (teamId: string, cursor?: string) =>
      request<WhistleList>(
        transport,
        whistleListPath(`/api/v1/whistles/contexts/TEAM/${encodeURIComponent(teamId)}`, cursor),
      ),
    sendToTeam: (teamId: string, body: string) =>
      request<{
        whistle: WhistleListItem;
        remainingToday: number;
        resetsAt: string;
      }>(transport, `/api/v1/whistles/contexts/TEAM/${encodeURIComponent(teamId)}`, {
        method: "POST",
        body: JSON.stringify({ body }),
      }),
    sendToAthletes: (athletesCommunityId: string, body: string) =>
      request<{
        whistle: WhistleListItem;
        remainingToday: number;
        resetsAt: string;
      }>(
        transport,
        `/api/v1/whistles/contexts/ATHLETES/${encodeURIComponent(athletesCommunityId)}`,
        { method: "POST", body: JSON.stringify({ body }) },
      ),
    ride: (rideRequestId: string, cursor?: string) =>
      request<WhistleList>(
        transport,
        whistleListPath(
          `/api/v1/whistles/contexts/RIDE/${encodeURIComponent(rideRequestId)}`,
          cursor,
        ),
      ),
    sendToRide: (rideRequestId: string, body: string, notificationId?: string) =>
      request<{
        whistle: WhistleListItem;
        remainingToday: number;
        resetsAt: string;
      }>(transport, `/api/v1/whistles/contexts/RIDE/${encodeURIComponent(rideRequestId)}`, {
        method: "POST",
        body: JSON.stringify({ body, notificationId }),
      }),
    rideParticipation: (participationId: string, cursor?: string) =>
      request<WhistleList>(
        transport,
        whistleListPath(
          `/api/v1/whistles/contexts/RIDE_PARTICIPATION/${encodeURIComponent(participationId)}`,
          cursor,
        ),
      ),
    rideRequestResponse: (responseId: string, cursor?: string) =>
      request<WhistleList>(
        transport,
        whistleListPath(
          `/api/v1/whistles/contexts/RIDE_REQUEST_RESPONSE/${encodeURIComponent(responseId)}`,
          cursor,
        ),
      ),
    sendToRideRequestResponse: (responseId: string, body: string, notificationId?: string) =>
      request<{
        whistle: WhistleListItem;
        remainingToday: number;
        resetsAt: string;
      }>(
        transport,
        `/api/v1/whistles/contexts/RIDE_REQUEST_RESPONSE/${encodeURIComponent(responseId)}`,
        { method: "POST", body: JSON.stringify({ body, notificationId }) },
      ),
    sendToRideParticipation: (participationId: string, body: string) =>
      request<{
        whistle: WhistleListItem;
        remainingToday: number;
        resetsAt: string;
      }>(
        transport,
        `/api/v1/whistles/contexts/RIDE_PARTICIPATION/${encodeURIComponent(participationId)}`,
        { method: "POST", body: JSON.stringify({ body }) },
      ),
  };

  const notificationView = new URLSearchParams();
  if (notificationInboxClientView !== legacyNotificationInboxView) {
    notificationView.set("view", notificationInboxClientView);
  }
  const notificationWriteQuery = notificationView.size ? `?${notificationView}` : "";

  const notifications = {
    async list(query: Omit<NotificationListQuery, "view"> = {}) {
      const search = new URLSearchParams(notificationView);
      if (query.category) search.set("category", query.category);
      if (query.unread) search.set("unread", query.unread);
      if (query.cursor) search.set("cursor", query.cursor);
      const suffix = search.size ? `?${search}` : "";
      return parseNotificationResponse(
        userNotificationPageSchema,
        await request<unknown>(transport, `/api/v1/notifications${suffix}`),
      );
    },
    markAllRead: async () =>
      parseNotificationResponse(
        notificationReadAllSchema,
        await request<unknown>(
          transport,
          `/api/v1/notifications/read-all${notificationWriteQuery}`,
          { method: "POST" },
        ),
      ),
    listWhistleConversation: (notificationId: string, cursor?: string) =>
      request<WhistleList>(
        transport,
        `/api/v1/notifications/${encodeURIComponent(notificationId)}/whistle${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
      ),
    resolveWhistleAction: async (notificationId: string, signal?: AbortSignal) =>
      parseNotificationResponse(
        whistleNotificationActionSchema,
        await request<unknown>(
          transport,
          `/api/v1/notifications/${encodeURIComponent(notificationId)}/whistle-action`,
          signal ? { signal } : undefined,
        ),
      ),
    markRead: async (notificationId: string) =>
      parseNotificationResponse(
        notificationReadSchema,
        await request<unknown>(
          transport,
          `/api/v1/notifications/${encodeURIComponent(notificationId)}/read${notificationWriteQuery}`,
          { method: "POST" },
        ),
      ),
  };

  const athletes = createAthletesApi(transport);
  const pageBanners = createPageBannerApi(transport);

  const teams = {
    identityContent: (id: string, slot: "badge" | "banner") =>
      requestBlob(
        transport,
        "/api/v1/teams/" + encodeURIComponent(id) + "/identity/" + slot + "/content",
      ),
    uploadIdentity: (id: string, slot: "badge" | "banner", file: File) =>
      requestBinary<{ mediaId: string }>(
        transport,
        "/api/v1/teams/" + encodeURIComponent(id) + "/identity/" + slot + "/upload",
        file,
        file.type,
        { method: "POST" },
      ),
    publicList: (filters?: TeamListFilters) =>
      request<PublicTeamList>(transport, publicListPath(filters)),
    mine: () => request<PublicTeamSummary[]>(transport, "/api/v1/teams/mine"),
    managed: () => request<ManagedTeam[]>(transport, "/api/v1/teams/managed"),
    publicDetail: (teamId: string) =>
      request<TeamControlDetail>(transport, `/api/public/v1/teams/${encodeURIComponent(teamId)}`),
    controlDetail: (teamId: string) =>
      request<TeamControlDetail>(transport, `/api/v1/teams/${encodeURIComponent(teamId)}/control`),
    create: (input: TeamCreateInput) =>
      request<{ id: string }>(transport, "/api/v1/teams", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    update: (teamId: string, input: TeamUpdateInput) =>
      request(transport, `/api/v1/teams/${encodeURIComponent(teamId)}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    archive: (teamId: string) =>
      request<{ ok: true }>(transport, `/api/v1/teams/${encodeURIComponent(teamId)}`, {
        method: "DELETE",
      }),
    addPlayer: (teamId: string, userId: string) =>
      request(transport, `/api/v1/teams/${encodeURIComponent(teamId)}/players`, {
        method: "POST",
        body: JSON.stringify({ userId }),
      }),
    removePlayer: (teamId: string, userId: string) =>
      request(
        transport,
        `/api/v1/teams/${encodeURIComponent(teamId)}/players/${encodeURIComponent(userId)}`,
        { method: "DELETE" },
      ),
    assignAssistant: (
      teamId: string,
      userId: string,
      capabilities: readonly TeamCapabilityInput[],
    ) =>
      request(transport, `/api/v1/teams/${encodeURIComponent(teamId)}/assistants`, {
        method: "POST",
        body: JSON.stringify({ userId, capabilities }),
      }),
    revokeAssistant: (teamId: string, userId: string) =>
      request(
        transport,
        `/api/v1/teams/${encodeURIComponent(teamId)}/assistants/${encodeURIComponent(userId)}`,
        { method: "DELETE" },
      ),
    currentLineup: (teamId: string) =>
      request<TeamLineupView | null>(
        transport,
        `/api/v1/teams/${encodeURIComponent(teamId)}/lineups/current`,
      ),
    saveCurrentLineup: (teamId: string, input: TeamLineupInput) =>
      request<TeamLineupView>(
        transport,
        `/api/v1/teams/${encodeURIComponent(teamId)}/lineups/current`,
        {
          method: "PUT",
          body: JSON.stringify(input),
        },
      ),
    createChallenge: (input: TeamChallengeCreateInput) =>
      request(transport, "/api/v1/teams/challenges", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    incomingChallenges: () =>
      request<TeamChallengeSummary[]>(transport, "/api/v1/teams/challenges/incoming"),
    outgoingChallenges: () =>
      request<TeamChallengeSummary[]>(transport, "/api/v1/teams/challenges/outgoing"),
    games: () => request<TeamGameSummary[]>(transport, "/api/v1/teams/games"),
    game: (id: string) =>
      request<TeamGameDetail>(transport, `/api/v1/teams/games/${encodeURIComponent(id)}`),
    challenge: (id: string) =>
      request<TeamChallengeSummary>(
        transport,
        `/api/v1/teams/challenges/${encodeURIComponent(id)}`,
      ),
    challengeMessages: (id: string) =>
      request<TeamChallengeMessageView[]>(
        transport,
        `/api/v1/teams/challenges/${encodeURIComponent(id)}/messages`,
      ),
    sendChallengeMessage: (id: string, body: string) =>
      request<TeamChallengeMessageView>(
        transport,
        `/api/v1/teams/challenges/${encodeURIComponent(id)}/messages`,
        { method: "POST", body: JSON.stringify({ body }) },
      ),
    acceptChallenge: (id: string) =>
      request(transport, `/api/v1/teams/challenges/${encodeURIComponent(id)}/accept`, {
        method: "POST",
      }),
    declineChallenge: (id: string) =>
      request(transport, `/api/v1/teams/challenges/${encodeURIComponent(id)}/decline`, {
        method: "POST",
      }),
    cancelChallenge: (id: string) =>
      request(transport, `/api/v1/teams/challenges/${encodeURIComponent(id)}/cancel`, {
        method: "POST",
      }),
  };
  return {
    identity,
    platformAdmin,
    communities,
    athletes,
    pageBanners,
    whistles,
    notifications,
    teams,
  };
}

export type HoomaApi = ReturnType<typeof createHoomaApi>;
