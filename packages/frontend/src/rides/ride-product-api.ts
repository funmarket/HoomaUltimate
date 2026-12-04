import type {
  OwnerRideV2Offer,
  MineRideV2Offer,
  RideV2ParticipationForPassenger,
  OwnerRideV2Request,
  PublicRideV2Offer,
  PublicRideV2Request,
  RideDestinationCatalogue,
  RideProductId,
  RideV2ListQuery,
  RideV2OfferCreate,
  RideV2OfferUpdate,
  RideV2Page,
  RideV2ProductReadback,
  RideV2RequestCreate,
  RideV2RequestUpdate,
} from "@hooma/contracts/ride-products";
import { request, type HoomaTransport } from "../http";

type CatalogueQuery = { product: RideProductId; q?: string; cursor?: string; limit?: number };
type KeyInput = RideV2ListQuery | CatalogueQuery;
const member = "/api/v1/rides";
const publicApi = "/api/public/v1/rides/v2";
const products = `${member}/v2`;
const id = encodeURIComponent;

function search(query: KeyInput = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query).sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    if (value !== undefined) params.set(key, String(value));
  }
  return params.size ? `?${params}` : "";
}

export const rideProductQueryKeys = {
  catalogue: (query: CatalogueQuery) => ["rides", "v2", "catalogue", search(query)] as const,
  public: (actor: "offers" | "requests", query?: RideV2ListQuery) =>
    ["rides", "v2", "public", actor, search(query)] as const,
  member: (viewerKey: string, path: string, query?: RideV2ListQuery) =>
    ["rides", "v2", "member", viewerKey, path, search(query)] as const,
};

export function createRideProductTransport(transport: HoomaTransport) {
  const send = <T>(path: string, method: "POST" | "PATCH", input?: unknown, operationId?: string) =>
    request<T>(transport, path, {
      method,
      ...(operationId ? { headers: { "idempotency-key": operationId } } : {}),
      ...(input === undefined ? {} : { body: JSON.stringify(input) }),
    });
  return {
    destinations: (query: CatalogueQuery) =>
      request<RideDestinationCatalogue>(transport, `${member}/destinations${search(query)}`),
    listOffers: (query?: RideV2ListQuery) =>
      request<RideV2Page<PublicRideV2Offer>>(transport, `${publicApi}/offers${search(query)}`),
    listRequests: (query?: RideV2ListQuery) =>
      request<RideV2Page<PublicRideV2Request>>(transport, `${publicApi}/requests${search(query)}`),
    getOffer: (offerId: string) =>
      request<PublicRideV2Offer>(transport, `${publicApi}/offers/${id(offerId)}`),
    getRequest: (requestId: string) =>
      request<PublicRideV2Request>(transport, `${publicApi}/requests/${id(requestId)}`),
    offerHistory: (offerId: string) =>
      request<PublicRideV2Offer>(transport, `${products}/offers/${id(offerId)}/history`),
    manageOffer: (offerId: string) =>
      request<OwnerRideV2Offer>(transport, `${products}/offers/${id(offerId)}/manage`),
    manageRequest: (requestId: string) =>
      request<OwnerRideV2Request>(transport, `${products}/requests/${id(requestId)}/manage`),
    myOffers: (query?: RideV2ListQuery) =>
      request<RideV2Page<MineRideV2Offer>>(transport, `${products}/mine/offers${search(query)}`),
    myRequests: (query?: RideV2ListQuery) =>
      request<RideV2Page<OwnerRideV2Request>>(
        transport,
        `${products}/mine/requests${search(query)}`,
      ),
    participating: (query?: RideV2ListQuery) =>
      request<RideV2Page<RideV2ParticipationForPassenger>>(
        transport,
        `${products}/mine/participating${search(query)}`,
      ),
    communityRequests: (communityId: string, query?: RideV2ListQuery) =>
      request<RideV2Page<PublicRideV2Request>>(
        transport,
        `${products}/communities/${id(communityId)}/requests${search(query)}`,
      ),
    communityRequest: (communityId: string, requestId: string) =>
      request<PublicRideV2Request>(
        transport,
        `${products}/communities/${id(communityId)}/requests/${id(requestId)}`,
      ),
    createOffer: (input: RideV2OfferCreate, operationId: string) =>
      send<RideV2ProductReadback>(`${products}/offers`, "POST", input, operationId),
    createRequest: (input: RideV2RequestCreate, operationId: string) =>
      send<RideV2ProductReadback>(`${products}/requests`, "POST", input, operationId),
    updateOffer: (offerId: string, input: RideV2OfferUpdate) =>
      send<RideV2ProductReadback>(`${products}/offers/${id(offerId)}`, "PATCH", input),
    updateRequest: (requestId: string, input: RideV2RequestUpdate) =>
      send<RideV2ProductReadback>(`${products}/requests/${id(requestId)}`, "PATCH", input),
    changeOfferStatus: (offerId: string, action: "cancel" | "depart" | "complete") =>
      send<OwnerRideV2Offer>(`${products}/offers/${id(offerId)}/${action}`, "POST"),
    cancelRequest: (requestId: string) =>
      send<OwnerRideV2Request>(`${products}/requests/${id(requestId)}/cancel`, "POST"),
  };
}
