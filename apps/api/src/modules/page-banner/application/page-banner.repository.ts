import type { Prisma } from "@hooma/database";
import type {
  PageBannerLocale,
  PageBannerPlacementId,
  PageBannerSlideMetadata,
} from "@hooma/contracts/page-banner";

export interface PageBannerVariantRecord {
  readonly variant: string;
  readonly objectKey: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly widthPx: number;
  readonly heightPx: number;
}

export interface PageBannerSlideRecord {
  readonly id: string;
  readonly placementId: PageBannerPlacementId;
  readonly mediaId: string;
  /** Null for the placement's current artwork; otherwise the localized set it belongs to. */
  readonly locale: PageBannerLocale | null;
  readonly sortOrder: number;
  readonly enabled: boolean;
  readonly isDecorative: boolean;
  readonly altText: string | null;
  readonly destinationKind: "INTERNAL" | "EXTERNAL" | null;
  readonly destinationUrl: string | null;
  readonly variants: readonly PageBannerVariantRecord[];
}

export interface PageBannerPlacementRecord {
  readonly id: PageBannerPlacementId;
  readonly enabled: boolean;
  readonly languageBanners: boolean;
  readonly slides: readonly PageBannerSlideRecord[];
}

export interface PageBannerPreparedUpload {
  readonly mediaId: string;
  readonly placementId: PageBannerPlacementId;
  readonly objectKeys: readonly string[];
}

export interface PageBannerRepository {
  list(): Promise<readonly PageBannerPlacementRecord[]>;
  get(placementId: PageBannerPlacementId): Promise<PageBannerPlacementRecord | null>;
  setEnabled(
    actorUserId: string,
    placementId: PageBannerPlacementId,
    enabled: boolean,
  ): Promise<PageBannerPlacementRecord | null>;
  prepareUpload(input: PageBannerPreparedUpload): Promise<void>;
  addPreparedSlide(input: {
    readonly actorUserId: string;
    readonly placementId: PageBannerPlacementId;
    readonly mediaId: string;
    readonly locale: PageBannerLocale | null;
    readonly variants: readonly PageBannerVariantRecord[];
    readonly metadata: PageBannerSlideMetadata;
  }): Promise<PageBannerSlideRecord>;
  replacePreparedSlide(input: {
    readonly actorUserId: string;
    readonly placementId: PageBannerPlacementId;
    readonly slideId: string;
    readonly mediaId: string;
    readonly variants: readonly PageBannerVariantRecord[];
    readonly metadata: PageBannerSlideMetadata;
  }): Promise<PageBannerSlideRecord | null>;
  updateSlide(
    actorUserId: string,
    placementId: PageBannerPlacementId,
    slideId: string,
    metadata: PageBannerSlideMetadata,
  ): Promise<PageBannerSlideRecord | null>;
  reorder(
    actorUserId: string,
    placementId: PageBannerPlacementId,
    locale: PageBannerLocale | null,
    slideIds: readonly string[],
  ): Promise<readonly PageBannerSlideRecord[] | null>;
  deleteSlide(
    actorUserId: string,
    placementId: PageBannerPlacementId,
    slideId: string,
    reason: string,
  ): Promise<boolean>;
  /** Publishes (enables) or unpublishes (disables) every slide of one language set at once. */
  publishSet(
    actorUserId: string,
    placementId: PageBannerPlacementId,
    locale: PageBannerLocale,
    published: boolean,
  ): Promise<PageBannerPlacementRecord | null>;
  setLanguageBanners(
    actorUserId: string,
    placementId: PageBannerPlacementId,
    languageBanners: boolean,
  ): Promise<PageBannerPlacementRecord | null>;
}

/** Domain refusals raised inside repository transactions and mapped by the service. */
export type PageBannerRepositoryRefusal =
  | "PAGE_BANNER_LIMIT_REACHED"
  | "PAGE_BANNER_UPLOAD_EXPIRED"
  | "PAGE_BANNER_ORDER_INVALID"
  | "PAGE_BANNER_SET_PUBLISHED"
  | "PAGE_BANNER_SET_EMPTY"
  | "PAGE_BANNER_ENGLISH_REQUIRED";

export interface PageBannerCleanupEvent {
  readonly id: string;
  readonly topic: string;
  readonly payload: Prisma.JsonValue;
}
