import type { PitchOwnerProfile } from "@hooma/contracts/pitch";
import { request, type HoomaTransport } from "../http";

export function createPitchOwnerProfileApi(transport: HoomaTransport) {
  const query = (after?: string) => (after ? `?after=${encodeURIComponent(after)}` : "");
  return {
    mine: (after?: string) =>
      request<PitchOwnerProfile>(transport, `/api/v1/pitch/owner-profile${query(after)}`),
    publicByUsername: (username: string, after?: string) =>
      request<PitchOwnerProfile>(
        transport,
        `/api/public/v1/pitch/owner-profile/${encodeURIComponent(username)}${query(after)}`,
      ),
  };
}
