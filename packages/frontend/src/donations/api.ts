import type { HelpTaxonomyResponse } from "@hooma/contracts/help-taxonomy";
import type {
  DonationClaim,
  DonationClaimCreateInput,
  DonationListQuery,
  DonationOffer,
  DonationOfferCreateInput,
  DonationOfferList,
  DonationClaimList,
  DonationPickup,
} from "@hooma/contracts/donations";
import { request, requestBinary, type HoomaTransport } from "../http";

const PUBLIC = "/api/public/v1/donations";
const MEMBER = "/api/v1/donations";
function listPath(base: string, input: Partial<DonationListQuery> = {}) {
  const query = new URLSearchParams();
  for (const key of [
    "cursor",
    "limit",
    "donationType",
    "sport",
    "subcategoryId",
    "needId",
    "city",
    "houma",
    "q",
  ] as const) {
    const value = input[key];
    if (value !== undefined) query.set(key, String(value));
  }
  const suffix = query.toString();
  return suffix ? `${base}?${suffix}` : base;
}
export function createDonationsApi(transport: HoomaTransport) {
  return {
    taxonomy: () =>
      request<HelpTaxonomyResponse>(transport, "/api/public/v1/help/taxonomy?surface=DONATIONS"),
    publicList: (query?: Partial<DonationListQuery>) =>
      request<DonationOfferList>(transport, listPath(PUBLIC, query)),
    memberList: (query?: Partial<DonationListQuery>) =>
      request<DonationOfferList>(transport, listPath(MEMBER, query)),
    publicDetail: (id: string) =>
      request<DonationOffer>(transport, `${PUBLIC}/${encodeURIComponent(id)}`),
    memberDetail: (id: string) =>
      request<DonationOffer>(transport, `${MEMBER}/${encodeURIComponent(id)}`),
    create: (input: DonationOfferCreateInput) =>
      request<DonationOffer>(transport, MEMBER, { method: "POST", body: JSON.stringify(input) }),
    claim: (id: string, input: DonationClaimCreateInput) =>
      request<DonationClaim>(transport, `${MEMBER}/${encodeURIComponent(id)}/claims`, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    cancelOffer: (id: string) =>
      request<DonationOffer>(transport, `${MEMBER}/${encodeURIComponent(id)}/cancel`, {
        method: "POST",
      }),
    claims: (id: string) =>
      request<DonationClaimList>(transport, `${MEMBER}/${encodeURIComponent(id)}/claims`),
    pickup: (id: string) =>
      request<DonationPickup>(transport, `${MEMBER}/${encodeURIComponent(id)}/pickup`),
    accept: (id: string, claimId: string) =>
      request<DonationClaim>(
        transport,
        `${MEMBER}/${encodeURIComponent(id)}/claims/${encodeURIComponent(claimId)}/accept`,
        { method: "POST" },
      ),
    decline: (id: string, claimId: string) =>
      request<DonationClaim>(
        transport,
        `${MEMBER}/${encodeURIComponent(id)}/claims/${encodeURIComponent(claimId)}/decline`,
        { method: "POST" },
      ),
    withdraw: (id: string, claimId: string) =>
      request<DonationClaim>(
        transport,
        `${MEMBER}/${encodeURIComponent(id)}/claims/${encodeURIComponent(claimId)}/withdraw`,
        { method: "POST" },
      ),
    fulfill: (id: string, claimId: string) =>
      request<DonationClaim>(
        transport,
        `${MEMBER}/${encodeURIComponent(id)}/claims/${encodeURIComponent(claimId)}/fulfill`,
        { method: "POST" },
      ),
    uploadPhoto: (id: string, file: Blob, contentType: string) =>
      requestBinary(transport, `${MEMBER}/${encodeURIComponent(id)}/images`, file, contentType, {
        method: "PUT",
      }),
    imageDelivery: (id: string, imageId: string, member: boolean) =>
      request<{ contentUrl: string; expiresAt: string | null }>(
        transport,
        `${member ? MEMBER : PUBLIC}/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}/delivery`,
      ),
    removePhoto: (id: string, imageId: string) =>
      request<{ ok: true }>(
        transport,
        `${MEMBER}/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}`,
        { method: "DELETE" },
      ),
    orderPhotos: (id: string, imageIds: string[]) =>
      request<{ items: DonationOffer["images"] }>(
        transport,
        `${MEMBER}/${encodeURIComponent(id)}/images/order`,
        { method: "PATCH", body: JSON.stringify({ imageIds }) },
      ),
  };
}
