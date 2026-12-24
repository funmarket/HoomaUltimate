import type {
  AdminAccess,
  AdminAuditQueryInput,
  AdminIssueStatusUpdateInput,
  AdminIssueSummary,
  AdminUserModerationStatus,
  AdminUserSanctionClearInput,
  AdminUserSanctionInput,
  AdminPitchReviewQueueItem,
  AdminPlaceOwnershipReviewQueueItem,
  AdminPlaceReviewQueueItem,
  AdminUserDetail,
  AdminUserSearchItem,
  AppManagerSummary,
  ModerationDecisionInput,
  PlatformManagerCapability,
  PlatformAuditPage,
  UserSessionRevocationInput,
} from "@hooma/contracts/platform-admin";
import type {
  GearUpReviewQueueItem,
  GearUpSettings,
  GearUpSettingsUpdateInput,
} from "@hooma/contracts/gear-up";
import { request, requestBinary, requestBlob, type HoomaTransport } from "../http";
import type {
  PageBannerDestination,
  PageBannerLocale,
  PageBannerPlacementId,
  PageBannerSlideDeleteInput,
} from "@hooma/contracts/page-banner";

/** A Gear Up review shown in the shared Control Room queue list; the decision is keyed by Place id. */
export interface AdminGearUpReviewQueueItem extends AdminPlaceReviewQueueItem {
  readonly summary: string;
  /** False when the registrant was not recorded; `applicant` is then the original Place submitter. */
  readonly applicantRecorded: boolean;
}

function gearUpQueueItem(item: GearUpReviewQueueItem): AdminGearUpReviewQueueItem {
  const { shop } = item;
  const details = [
    shop.offerTypes.join(" + "),
    shop.sports.length ? `${shop.sports.length} sports` : "",
    shop.categories.length ? `${shop.categories.length} categories` : "",
    shop.paymentMethods.length ? shop.paymentMethods.join(", ") : "",
    shop.place.phone ?? "",
    shop.place.websiteUrl ?? "",
  ].filter(Boolean);
  return {
    id: item.placeId,
    status: item.status,
    createdAt: item.createdAt,
    reviewedAt: item.reviewedAt,
    reviewNote: item.reviewNote,
    applicant: item.applicant ?? item.placeSubmitter,
    applicantRecorded: item.applicant !== null,
    place: shop.place,
    summary: details.join(" · "),
  };
}

export interface PageBannerAdminVariant {
  readonly variant: string;
  readonly objectKey: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly widthPx: number;
  readonly heightPx: number;
}

export interface PageBannerAdminSlide {
  readonly id: string;
  readonly placementId: PageBannerPlacementId;
  readonly mediaId: string;
  /** null is the current (non-localized) artwork; a locale marks a language set. */
  readonly locale: PageBannerLocale | null;
  readonly sortOrder: number;
  readonly enabled: boolean;
  readonly isDecorative: boolean;
  readonly altText: string | null;
  readonly destinationKind: "INTERNAL" | "EXTERNAL" | null;
  readonly destinationUrl: string | null;
  readonly variants: readonly PageBannerAdminVariant[];
}

export interface PageBannerAdminPlacement {
  readonly id: PageBannerPlacementId;
  readonly enabled: boolean;
  readonly slides: readonly PageBannerAdminSlide[];
}

export interface PageBannerSlideMetadataInput {
  readonly enabled?: boolean;
  readonly isDecorative: boolean;
  readonly altText: string | null;
  readonly destination: PageBannerDestination | null;
  /** Only for a new upload: targets a language set. Localized uploads always start private. */
  readonly locale?: PageBannerLocale | null;
}

function pageBannerUploadQuery(input: PageBannerSlideMetadataInput): string {
  const params = new URLSearchParams({
    enabled: String(input.enabled ?? true),
    isDecorative: String(input.isDecorative),
  });
  if (input.locale) params.set("locale", input.locale);
  if (input.altText !== null) params.set("altText", input.altText);
  if (input.destination) {
    params.set("destinationKind", input.destination.kind);
    params.set("destinationUrl", input.destination.url);
  }
  return params.toString();
}

export type {
  AdminIssueSummary,
  AdminUserDetail,
  AdminUserModerationStatus,
  AdminUserSanctionEvent,
  AdminUserSearchItem,
  PlatformAuditEntry,
  PlatformAuditPage,
} from "@hooma/contracts/platform-admin";

export interface PlatformOverview {
  readonly users: number;
  readonly activePlatformAdmins: number;
  readonly activeAppManagers: number;
  readonly auditEntries: number;
}

function auditQueryString(input: AdminAuditQueryInput = {}): string {
  const params = new URLSearchParams();
  params.set("limit", String(input.limit ?? 100));
  if (input.actor) params.set("actor", input.actor);
  if (input.action) params.set("action", input.action);
  if (input.entityType) params.set("entityType", input.entityType);
  if (input.from) params.set("from", input.from);
  if (input.to) params.set("to", input.to);
  if (input.cursor) params.set("cursor", input.cursor);
  return params.toString();
}

export function createPlatformAdminApi(
  transport: HoomaTransport,
  options: {
    readonly onPageBannerMutation?: (placementId: PageBannerPlacementId) => void;
  } = {},
) {
  async function mutatePageBanner<T>(placementId: PageBannerPlacementId, mutation: Promise<T>) {
    const result = await mutation;
    options.onPageBannerMutation?.(placementId);
    return result;
  }

  const api = {
    access: () => request<AdminAccess>(transport, "/api/v1/admin/access"),
    overview: () => request<PlatformOverview>(transport, "/api/v1/admin/overview"),
    audit: (input: AdminAuditQueryInput = {}) =>
      request<PlatformAuditPage>(transport, `/api/v1/admin/audit?${auditQueryString(input)}`),
    issues: () => request<AdminIssueSummary[]>(transport, "/api/v1/admin/issues?limit=25"),
    resolveIssue: (issueId: string, input: AdminIssueStatusUpdateInput) =>
      request<{ ok: true }>(
        transport,
        `/api/v1/admin/issues/${encodeURIComponent(issueId)}/resolve`,
        {
          method: "POST",
          body: JSON.stringify(input),
        },
      ),
    dismissIssue: (issueId: string, input: AdminIssueStatusUpdateInput) =>
      request<{ ok: true }>(
        transport,
        `/api/v1/admin/issues/${encodeURIComponent(issueId)}/dismiss`,
        {
          method: "POST",
          body: JSON.stringify(input),
        },
      ),
    managers: () => request<AppManagerSummary[]>(transport, "/api/v1/admin/managers"),
    users: (query: string) =>
      request<AdminUserSearchItem[]>(
        transport,
        `/api/v1/admin/users?query=${encodeURIComponent(query)}&limit=25`,
      ),
    userDetail: (userId: string) =>
      request<AdminUserDetail>(transport, `/api/v1/admin/users/${encodeURIComponent(userId)}`),
    revokeUserSessions: (userId: string, input: UserSessionRevocationInput) =>
      request<{ ok: true; revokedSessionCount: number }>(
        transport,
        `/api/v1/admin/users/${encodeURIComponent(userId)}/sessions/revoke`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    sanctionUser: (userId: string, input: AdminUserSanctionInput) =>
      request<{ ok: true; moderation: AdminUserModerationStatus }>(
        transport,
        `/api/v1/admin/users/${encodeURIComponent(userId)}/sanctions`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    clearUserSanction: (userId: string, sanctionId: string, input: AdminUserSanctionClearInput) =>
      request<{ ok: true; moderation: AdminUserModerationStatus }>(
        transport,
        `/api/v1/admin/users/${encodeURIComponent(userId)}/sanctions/${encodeURIComponent(sanctionId)}/clear`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    setManager: (username: string, capabilities: readonly PlatformManagerCapability[]) =>
      request<{ ok: true }>(transport, `/api/v1/admin/managers/${encodeURIComponent(username)}`, {
        method: "PUT",
        body: JSON.stringify({ capabilities }),
      }),
    placeQueue: () =>
      request<AdminPlaceReviewQueueItem[]>(transport, "/api/v1/admin/queues/places"),
    placeOwnershipQueue: () =>
      request<AdminPlaceOwnershipReviewQueueItem[]>(
        transport,
        "/api/v1/admin/queues/place-ownership",
      ),
    pitchQueue: () => request<AdminPitchReviewQueueItem[]>(transport, "/api/v1/admin/queues/pitch"),
    gearUpQueue: async () =>
      (await request<GearUpReviewQueueItem[]>(transport, "/api/v1/admin/queues/gear-up")).map(
        gearUpQueueItem,
      ),
    gearUpSettings: () => request<GearUpSettings>(transport, "/api/v1/admin/gear-up/settings"),
    updateGearUpSettings: (input: GearUpSettingsUpdateInput) =>
      request<GearUpSettings>(transport, "/api/v1/admin/gear-up/settings", {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    decideGearUp: (placeId: string, input: ModerationDecisionInput) =>
      request<{ ok: true }>(
        transport,
        `/api/v1/admin/queues/gear-up/${encodeURIComponent(placeId)}/decision`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    decidePlace: (placeId: string, input: ModerationDecisionInput) =>
      request<{ ok: true }>(
        transport,
        `/api/v1/admin/queues/places/${encodeURIComponent(placeId)}/decision`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    decidePlaceOwnership: (claimId: string, input: ModerationDecisionInput) =>
      request<{ ok: true }>(
        transport,
        `/api/v1/admin/queues/place-ownership/${encodeURIComponent(claimId)}/decision`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    decidePitch: (
      target: AdminPitchReviewQueueItem["target"],
      reviewId: string,
      input: ModerationDecisionInput,
    ) =>
      request<{ ok: true }>(
        transport,
        `/api/v1/admin/queues/pitch/${encodeURIComponent(target)}/${encodeURIComponent(reviewId)}/decision`,
        { method: "POST", body: JSON.stringify(input) },
      ),
    pageBanners: {
      list: () => request<PageBannerAdminPlacement[]>(transport, "/api/v1/admin/banners"),
      setEnabled: (placementId: PageBannerPlacementId, enabled: boolean) =>
        mutatePageBanner(
          placementId,
          request<PageBannerAdminPlacement>(
            transport,
            `/api/v1/admin/banners/${encodeURIComponent(placementId)}`,
            { method: "PATCH", body: JSON.stringify({ enabled }) },
          ),
        ),
      upload: (
        placementId: PageBannerPlacementId,
        file: Blob,
        input: PageBannerSlideMetadataInput,
        slideId?: string,
      ) =>
        mutatePageBanner(
          placementId,
          requestBinary<PageBannerAdminSlide>(
            transport,
            `/api/v1/admin/banners/${encodeURIComponent(placementId)}/slides${slideId ? `/${encodeURIComponent(slideId)}` : ""}/upload?${pageBannerUploadQuery(input)}`,
            file,
            file.type,
            { method: "POST" },
          ),
        ),
      updateSlide: (
        placementId: PageBannerPlacementId,
        slideId: string,
        input: PageBannerSlideMetadataInput,
      ) =>
        mutatePageBanner(
          placementId,
          request<PageBannerAdminSlide>(
            transport,
            `/api/v1/admin/banners/${encodeURIComponent(placementId)}/slides/${encodeURIComponent(slideId)}`,
            { method: "PATCH", body: JSON.stringify(input) },
          ),
        ),
      reorder: (
        placementId: PageBannerPlacementId,
        slideIds: readonly string[],
        locale: PageBannerLocale | null = null,
      ) =>
        mutatePageBanner(
          placementId,
          request<PageBannerAdminSlide[]>(
            transport,
            `/api/v1/admin/banners/${encodeURIComponent(placementId)}/slides/reorder`,
            { method: "POST", body: JSON.stringify(locale ? { slideIds, locale } : { slideIds }) },
          ),
        ),
      publishSet: (
        placementId: PageBannerPlacementId,
        locale: PageBannerLocale,
        published: boolean,
      ) =>
        mutatePageBanner(
          placementId,
          request<PageBannerAdminPlacement>(
            transport,
            `/api/v1/admin/banners/${encodeURIComponent(placementId)}/sets/publish`,
            { method: "POST", body: JSON.stringify({ locale, published }) },
          ),
        ),
      /** Private preview: authenticated bytes, never a shareable or public URL. */
      previewImage: (placementId: PageBannerPlacementId, mediaId: string, variant: string) =>
        requestBlob(
          transport,
          `/api/v1/admin/banners/${encodeURIComponent(placementId)}/preview/${encodeURIComponent(mediaId)}/${encodeURIComponent(variant)}.webp`,
        ),
      deleteSlide: (
        placementId: PageBannerPlacementId,
        slideId: string,
        input: PageBannerSlideDeleteInput,
      ) =>
        mutatePageBanner(
          placementId,
          request<{ ok: true }>(
            transport,
            `/api/v1/admin/banners/${encodeURIComponent(placementId)}/slides/${encodeURIComponent(slideId)}`,
            { method: "DELETE", body: JSON.stringify(input) },
          ),
        ),
    },
  };
  return api;
}

export type PlatformAdminApi = ReturnType<typeof createPlatformAdminApi>;
