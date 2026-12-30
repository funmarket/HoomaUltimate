import { whistleSendPayload, type WhistleDraft } from "@hooma/contracts/whistle";
import type { PlayerMatchRecords, RefereeAssignmentPage } from "@hooma/contracts/officiating";
import type {
  ProfileVisibility,
  RefereeDirectoryPage,
  ProfileVisibilityUpdate,
  ProfileIdentity,
  ProfileResponse,
  ProfileUpdateInput,
} from "@hooma/contracts/profile";
import type { WhistleList, WhistleListItem } from "./api";
import { request, requestBinary, type HoomaTransport } from "./http";
import { whistleListPath } from "./whistle/history";

export type CanonicalPublicProfile = {
  scoreHasOutcomes?: boolean;
  goalsScored?: number | null;
  cardTotals?: { yellowCards: number; redCards: number };
  playGamesOrganized?: number;
  playAttendance?: { attended: number; noShows: number };
  refereeHireAvailable?: true;
  presentation: {
    username: string;
    displayName: string;
    photoUrl: string | null;
    bio: string | null;
  };
  identities: ProfileIdentity[];
  player: {
    skillLevel: "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | "MIXED";
    preferredPositions: string[];
    overallRating: number;
  } | null;
  teams: {
    id: string;
    name: string;
    slug: string;
    badgeUrl: string | null;
  }[];
};

export function createProfileApi(transport: HoomaTransport) {
  return {
    refereeDirectory: (cursor?: string, signal?: AbortSignal) =>
      request<RefereeDirectoryPage>(
        transport,
        `/api/public/v1/profiles/directory/referees${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
        { ...(signal ? { signal } : {}) },
      ),
    refereeAssignments: (
      context: "TOURNAMENT" | "TEAM_GAME" | "PRIVATE" | "PLAY",
      cursor?: string,
      signal?: AbortSignal,
    ) =>
      request<RefereeAssignmentPage>(
        transport,
        `/api/v1/${context === "TOURNAMENT" ? "tournaments" : context === "PRIVATE" ? "officiating" : context === "PLAY" ? "events" : "teams"}/referee/assignments${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
        signal ? { signal } : undefined,
      ),
    mine: (signal?: AbortSignal) =>
      request<ProfileResponse>(transport, "/api/v1/me/profile", signal ? { signal } : undefined),
    enableReferee: (signal: AbortSignal) =>
      request<ProfileResponse>(transport, "/api/v1/me/profile/identities/referee", {
        method: "POST",
        signal,
      }),
    playerMatchRecords: (signal: AbortSignal) =>
      request<PlayerMatchRecords>(transport, "/api/v1/officiating/records/me", {
        signal,
      }),
    visibility: () => request<ProfileVisibility>(transport, "/api/v1/me/profile/visibility"),
    updateVisibility: (input: ProfileVisibilityUpdate) =>
      request<ProfileVisibility>(transport, "/api/v1/me/profile/visibility", {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    updateMine: (input: ProfileUpdateInput) =>
      request<ProfileResponse>(transport, "/api/v1/me/profile", {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    uploadAvatar: (file: File) =>
      requestBinary<{ mediaId: string }>(transport, "/api/v1/me/avatar/upload", file, file.type, {
        method: "POST",
      }),
    publicByUsername: (username: string, signal?: AbortSignal) =>
      request<CanonicalPublicProfile>(
        transport,
        `/api/public/v1/profiles/${encodeURIComponent(username)}`,
        signal ? { signal } : undefined,
      ),
    directWhistles: (username: string, cursor?: string) =>
      request<WhistleList>(
        transport,
        whistleListPath(`/api/v1/whistles/users/${encodeURIComponent(username)}`, cursor),
      ),
    sendDirectWhistle: (username: string, body: WhistleDraft, notificationId?: string) =>
      request<{
        whistle: WhistleListItem;
        remainingToday: number;
        resetsAt: string;
      }>(transport, `/api/v1/whistles/users/${encodeURIComponent(username)}`, {
        method: "POST",
        body: JSON.stringify({ ...whistleSendPayload(body), notificationId }),
      }),
  };
}
