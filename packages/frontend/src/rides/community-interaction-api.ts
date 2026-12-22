import { rideRequestCommunityInteractionSchema } from "@hooma/contracts/ride-community-interaction";
import { request, type HoomaTransport } from "../http";

export function getRideRequestCommunityInteraction(
  transport: HoomaTransport,
  communityId: string,
  requestId: string,
  signal?: AbortSignal,
) {
  return request<unknown>(
    transport,
    `/api/v1/rides/communities/${encodeURIComponent(communityId)}/requests/${encodeURIComponent(
      requestId,
    )}/interaction`,
    { signal: signal ?? null },
  ).then((body) => rideRequestCommunityInteractionSchema.parse(body));
}
