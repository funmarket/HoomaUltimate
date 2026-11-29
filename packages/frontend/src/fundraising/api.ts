import type {
  FundraiserCampaign,
  FundraiserContribution,
  FundraiserContributionCreateInput,
  FundraiserCreateInput,
  FundraiserDetail,
  FundraiserList,
  FundraiserListQuery,
  FundraiserUpdate,
  FundraiserUpdateCreateInput,
  FundraiserUpdateInput,
} from "@hooma/contracts/fundraising";
import { request, requestBinary, type HoomaTransport } from "../http.js";

const PUBLIC = "/api/public/v1/fundraising";
const MEMBER = "/api/v1/fundraising";

function listPath(base: string, input: Partial<FundraiserListQuery> = {}) {
  const query = new URLSearchParams();
  for (const key of ["cursor", "limit", "category", "q"] as const) {
    const value = input[key];
    if (value !== undefined) query.set(key, String(value));
  }
  const suffix = query.toString();
  return suffix ? `${base}?${suffix}` : base;
}

export function createFundraisingApi(transport: HoomaTransport) {
  return {
    publicList: (query?: Partial<FundraiserListQuery>) =>
      request<FundraiserList>(transport, listPath(PUBLIC, query)),
    memberList: (query?: Partial<FundraiserListQuery>) =>
      request<FundraiserList>(transport, listPath(MEMBER, query)),
    detail: (id: string, member: boolean) =>
      request<FundraiserDetail>(transport, `${member ? MEMBER : PUBLIC}/${encodeURIComponent(id)}`),
    create: (input: FundraiserCreateInput) =>
      request<FundraiserCampaign>(transport, MEMBER, {
        method: "POST",
        body: JSON.stringify(input),
      }),
    update: (id: string, input: FundraiserUpdateInput) =>
      request<FundraiserCampaign>(transport, `${MEMBER}/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    changeStatus: (id: string, status: FundraiserCampaign["status"]) =>
      request<FundraiserCampaign>(transport, `${MEMBER}/${encodeURIComponent(id)}/status`, {
        method: "POST",
        body: JSON.stringify({ status }),
      }),
    contribute: (id: string, input: FundraiserContributionCreateInput) =>
      request<FundraiserContribution>(
        transport,
        `${MEMBER}/${encodeURIComponent(id)}/contributions`,
        {
          method: "POST",
          body: JSON.stringify(input),
        },
      ),
    myContributions: (id: string) =>
      request<{ items: FundraiserContribution[] }>(
        transport,
        `${MEMBER}/${encodeURIComponent(id)}/my-contributions`,
      ),
    managerContributions: (id: string) =>
      request<{ items: FundraiserContribution[] }>(
        transport,
        `${MEMBER}/${encodeURIComponent(id)}/contributions`,
      ),
    confirmContribution: (fundraiserId: string, contributionId: string, reason: string) =>
      request<FundraiserContribution>(
        transport,
        `${MEMBER}/${encodeURIComponent(fundraiserId)}/contributions/${encodeURIComponent(contributionId)}/confirm`,
        { method: "POST", body: JSON.stringify({ reason }) },
      ),
    voidContribution: (fundraiserId: string, contributionId: string, reason: string) =>
      request<FundraiserContribution>(
        transport,
        `${MEMBER}/${encodeURIComponent(fundraiserId)}/contributions/${encodeURIComponent(contributionId)}/void`,
        { method: "POST", body: JSON.stringify({ reason }) },
      ),
    createUpdate: (fundraiserId: string, input: FundraiserUpdateCreateInput) =>
      request<FundraiserUpdate>(
        transport,
        `${MEMBER}/${encodeURIComponent(fundraiserId)}/updates`,
        {
          method: "POST",
          body: JSON.stringify(input),
        },
      ),
    uploadCover: (fundraiserId: string, file: Blob, contentType: string) =>
      requestBinary<{ id: string; contentType: string; sizeBytes: number }>(
        transport,
        `${MEMBER}/${encodeURIComponent(fundraiserId)}/cover`,
        file,
        contentType,
        { method: "PUT" },
      ),
    removeCover: (fundraiserId: string) =>
      request<{ ok: true }>(transport, `${MEMBER}/${encodeURIComponent(fundraiserId)}/cover`, {
        method: "DELETE",
      }),
    coverDelivery: (fundraiserId: string, member: boolean) =>
      request<{ contentUrl: string; expiresAt: string | null }>(
        transport,
        `${member ? MEMBER : PUBLIC}/${encodeURIComponent(fundraiserId)}/cover/delivery`,
      ),
  };
}
