import type { RefereeInvitePreview, RefereeInviteStatus } from "@hooma/contracts/officiating";
import { request, type HoomaTransport } from "../http";

export function createRefereeInviteApi(transport: HoomaTransport) {
  // The token goes in the body, never in a URL.
  const post = <T>(path: string, token: string) =>
    request<T>(transport, path, { method: "POST", body: JSON.stringify({ token }) });
  return {
    status: (eventId: string, signal?: AbortSignal) =>
      request<RefereeInviteStatus>(
        transport,
        `/api/v1/events/${encodeURIComponent(eventId)}/referee/invite`,
        signal ? { signal } : {},
      ),
    issueLink: (eventId: string) =>
      request<{ path: string }>(
        transport,
        `/api/v1/events/${encodeURIComponent(eventId)}/referee/invite/link`,
        { method: "POST" },
      ),
    preview: (token: string) =>
      post<RefereeInvitePreview>("/api/public/v1/referee-invites/preview", token),
    claim: (token: string) => post<{ eventId: string }>("/api/v1/referee-invites/claim", token),
  };
}
