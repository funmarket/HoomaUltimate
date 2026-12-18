import type {
  CommunityCreateInput,
  CommunityJoinRequest,
  CommunityJoinRequestForFounder,
  CommunityJoinResult,
  CommunityUpdateInput,
} from "@hooma/contracts/communities";
import type {
  CommunityMember,
  CreatedCommunity,
  PublicCommunityDetail,
  PublicCommunityList,
} from "../api";
import { request, requestBinary, type HoomaTransport } from "../http";

export function createCommunitiesApi(transport: HoomaTransport) {
  return {
    uploadIdentity: (id: string, slot: "logo" | "banner", file: File) =>
      requestBinary<{ mediaId: string }>(
        transport,
        "/api/v1/communities/" + encodeURIComponent(id) + "/identity/" + slot + "/upload",
        file,
        file.type,
        { method: "POST" },
      ),
    publicList: (cursor?: string, signal?: AbortSignal) => {
      const query = new URLSearchParams({ limit: "30" });
      if (cursor) query.set("cursor", cursor);
      return request<PublicCommunityList>(
        transport,
        `/api/public/v1/communities?${query}`,
        signal ? { signal } : undefined,
      );
    },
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
}
