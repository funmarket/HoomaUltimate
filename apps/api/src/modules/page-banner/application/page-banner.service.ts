import { randomUUID } from "node:crypto";
import {
  PAGE_BANNER_CONTENT_TYPES,
  PAGE_BANNER_FALLBACK_LOCALE,
  PAGE_BANNER_LOCALES,
  PAGE_BANNER_MAX_BYTES,
  PAGE_BANNER_MAX_SLIDES,
  PAGE_BANNER_PLACEMENT_IDS,
  pageBannerDestinationSchema,
  pageBannerLocaleSchema,
  pageBannerPlacementIdSchema,
  pageBannerSlideDeleteSchema,
  pageBannerSlideMetadataSchema,
  type PageBannerDestination,
  type PageBannerLocale,
  type PageBannerPlacementId,
  type PageBannerSlideMetadata,
} from "@hooma/contracts/page-banner";
import { PAGE_BANNER_STANDARD, processMedia, writeMediaVariants } from "@hooma/media-processing";
import type { ObjectStorage, ObjectStorageReadUrlSigner } from "@hooma/storage";
import type { PlatformAdminAuthorizer } from "../../platform-admin/application/platform-admin.authorizer.js";
import { PageBannerError } from "../domain/page-banner-error.js";
import type {
  PageBannerRepository,
  PageBannerPlacementRecord,
  PageBannerRepositoryRefusal,
  PageBannerSlideRecord,
} from "./page-banner.repository.js";

const PAGE_BANNER_TYPES = new Set<string>(PAGE_BANNER_CONTENT_TYPES);

const refusals: Readonly<Record<PageBannerRepositoryRefusal, readonly [string, number]>> = {
  PAGE_BANNER_LIMIT_REACHED: [
    `A PageBanner set may contain at most ${PAGE_BANNER_MAX_SLIDES} slides`,
    409,
  ],
  PAGE_BANNER_UPLOAD_EXPIRED: ["PageBanner upload expired; upload the image again", 409],
  PAGE_BANNER_ORDER_INVALID: ["Slide order must list every slide of the set exactly once", 400],
  PAGE_BANNER_SET_PUBLISHED: [
    "Published language artwork cannot be replaced in place; add a private slide and publish it",
    409,
  ],
  PAGE_BANNER_SET_EMPTY: ["This language set has no slides to publish", 409],
  PAGE_BANNER_ENGLISH_REQUIRED: [
    "Language banners need a published English set on this placement",
    409,
  ],
};

/** Maps a repository refusal to its PageBanner domain error; other errors pass through. */
function refused(error: unknown): unknown {
  if (error instanceof Error && Object.prototype.hasOwnProperty.call(refusals, error.message)) {
    const [message, status] = refusals[error.message as PageBannerRepositoryRefusal];
    return new PageBannerError(error.message, message, status);
  }
  return error;
}

/** The one set a public read serves; null placementLocale means the current (unlocalized) artwork. */
export function selectPublicPageBannerSet(
  placement: PageBannerPlacementRecord,
  requestedLocale: PageBannerLocale,
): { readonly locale: PageBannerLocale | null; readonly slides: readonly PageBannerSlideRecord[] } {
  if (!placement.enabled) return { locale: null, slides: [] };
  const live = (locale: PageBannerLocale | null) =>
    placement.slides.filter(
      (slide) => slide.enabled && (slide.locale ?? null) === locale && slide.variants.length,
    );
  if (!placement.languageBanners) return { locale: null, slides: live(null) };
  for (const locale of [requestedLocale, PAGE_BANNER_FALLBACK_LOCALE] as const) {
    const slides = live(locale);
    if (slides.length) return { locale, slides };
  }
  return { locale: null, slides: [] };
}

/** An unknown or missing public language falls back to English rather than failing the page. */
export function parsePublicPageBannerLocale(raw: unknown): PageBannerLocale {
  const parsed = pageBannerLocaleSchema.safeParse(raw);
  return parsed.success ? parsed.data : PAGE_BANNER_FALLBACK_LOCALE;
}

export interface PageBannerUploadInput {
  readonly contentType: string;
  readonly body: Uint8Array;
  readonly metadata: unknown;
  /** Absent for the placement's current artwork; a PAGE_BANNER_LOCALES tag for localized artwork. */
  readonly locale?: unknown;
}

export class PageBannerService {
  constructor(
    private readonly repository: PageBannerRepository,
    private readonly platformAdmin: PlatformAdminAuthorizer,
    private readonly storage: ObjectStorage | null,
    private readonly mediaStorageScope: "production" | "staging" | "development" | null,
  ) {}

  async adminList(userId: string) {
    await this.platformAdmin.requirePlatformAdmin(userId);
    return this.repository.list();
  }

  async adminGet(userId: string, rawPlacementId: string) {
    await this.platformAdmin.requirePlatformAdmin(userId);
    return this.requirePlacement(rawPlacementId);
  }

  async setEnabled(userId: string, rawPlacementId: string, enabled: boolean) {
    await this.platformAdmin.requirePlatformAdmin(userId);
    const placementId = this.parsePlacement(rawPlacementId);
    const placement = await this.repository.setEnabled(userId, placementId, enabled);
    if (!placement)
      throw new PageBannerError("PAGE_BANNER_NOT_FOUND", "PageBanner placement not found", 404);
    return placement;
  }

  async upload(
    userId: string,
    rawPlacementId: string,
    input: PageBannerUploadInput,
    slideId?: string,
  ) {
    await this.platformAdmin.requirePlatformAdmin(userId);
    const placementId = this.parsePlacement(rawPlacementId);
    const locale = this.parseAdminLocale(input.locale);
    const parsedMetadata = pageBannerSlideMetadataSchema.parse(input.metadata);
    // New localized artwork is always saved private (the repository enforces the same on
    // replacement); only publishing its language set makes it public.
    const metadata = locale && !slideId ? { ...parsedMetadata, enabled: false } : parsedMetadata;
    const contentType = input.contentType.split(";")[0]?.trim().toLowerCase() ?? "";
    if (!PAGE_BANNER_TYPES.has(contentType))
      throw new PageBannerError(
        "PAGE_BANNER_TYPE_INVALID",
        "PageBanner image must be JPEG, PNG, or WebP",
      );
    if (!input.body.byteLength)
      throw new PageBannerError("PAGE_BANNER_REQUIRED", "PageBanner image bytes are required");
    if (input.body.byteLength > PAGE_BANNER_MAX_BYTES)
      throw new PageBannerError(
        "PAGE_BANNER_TOO_LARGE",
        "PageBanner image must be 5 MiB or smaller",
      );
    if (!this.storage || !this.mediaStorageScope)
      throw new PageBannerError(
        "PAGE_BANNER_STORAGE_NOT_CONFIGURED",
        "PageBanner storage is not configured",
        503,
      );

    const mediaId = randomUUID();
    const processed = await processMedia({
      body: input.body,
      contentType: contentType as "image/jpeg" | "image/png" | "image/webp",
      profile: PAGE_BANNER_STANDARD,
    });
    const written = await writeMediaVariants({
      storage: this.storage,
      identity: {
        scope: this.mediaStorageScope,
        namespace: "PAGE_BANNER",
        ownerId: placementId,
        mediaId,
      },
      processed,
    });
    await this.repository.prepareUpload({
      mediaId,
      placementId,
      objectKeys: written.descriptors.map(({ objectKey }) => objectKey),
    });
    try {
      const variants = written.descriptors.map((descriptor, index) => ({
        ...descriptor,
        widthPx: processed.variants[index]?.widthPx ?? 0,
        heightPx: processed.variants[index]?.heightPx ?? 0,
      }));
      if (slideId) {
        const replaced = await this.repository.replacePreparedSlide({
          actorUserId: userId,
          placementId,
          slideId,
          mediaId,
          variants,
          metadata,
        });
        if (!replaced)
          throw new PageBannerError(
            "PAGE_BANNER_SLIDE_NOT_FOUND",
            "PageBanner slide not found",
            404,
          );
        return replaced;
      }
      return await this.repository.addPreparedSlide({
        actorUserId: userId,
        placementId,
        mediaId,
        locale,
        variants,
        metadata,
      });
    } catch (error) {
      throw refused(error);
    }
  }

  async updateSlide(userId: string, rawPlacementId: string, slideId: string, input: unknown) {
    await this.platformAdmin.requirePlatformAdmin(userId);
    const placementId = this.parsePlacement(rawPlacementId);
    const metadata = pageBannerSlideMetadataSchema.parse(input);
    const slide = await this.repository.updateSlide(userId, placementId, slideId, metadata);
    if (!slide)
      throw new PageBannerError("PAGE_BANNER_SLIDE_NOT_FOUND", "PageBanner slide not found", 404);
    return slide;
  }

  async reorder(
    userId: string,
    rawPlacementId: string,
    slideIds: readonly string[],
    rawLocale?: unknown,
  ) {
    await this.platformAdmin.requirePlatformAdmin(userId);
    const placementId = this.parsePlacement(rawPlacementId);
    const locale = this.parseAdminLocale(rawLocale);
    const slides = await this.repository
      .reorder(userId, placementId, locale, slideIds)
      .catch((error: unknown) => {
        throw refused(error);
      });
    if (!slides)
      throw new PageBannerError("PAGE_BANNER_NOT_FOUND", "PageBanner placement not found", 404);
    return slides;
  }

  async deleteSlide(userId: string, rawPlacementId: string, slideId: string, input: unknown) {
    await this.platformAdmin.requirePlatformAdmin(userId);
    const placementId = this.parsePlacement(rawPlacementId);
    const { reason } = pageBannerSlideDeleteSchema.parse(input);
    const deleted = await this.repository
      .deleteSlide(userId, placementId, slideId, reason)
      .catch((error: unknown) => {
        throw refused(error);
      });
    if (!deleted)
      throw new PageBannerError("PAGE_BANNER_SLIDE_NOT_FOUND", "PageBanner slide not found", 404);
    return { ok: true as const };
  }

  /** Publishes or unpublishes one language set as a whole; the placement On/Off is untouched. */
  async publishSet(userId: string, rawPlacementId: string, rawLocale: unknown, published: boolean) {
    await this.platformAdmin.requirePlatformAdmin(userId);
    const placementId = this.parsePlacement(rawPlacementId);
    const locale = this.parseAdminLocale(rawLocale);
    if (!locale)
      throw new PageBannerError("PAGE_BANNER_LOCALE_INVALID", "Choose a language set to publish");
    const placement = await this.repository
      .publishSet(userId, placementId, locale, published)
      .catch((error: unknown) => {
        throw refused(error);
      });
    if (!placement)
      throw new PageBannerError("PAGE_BANNER_NOT_FOUND", "PageBanner placement not found", 404);
    return placement;
  }

  /** The explicit switch between current artwork and published language sets for one placement. */
  async setLanguageBanners(userId: string, rawPlacementId: string, languageBanners: boolean) {
    await this.platformAdmin.requirePlatformAdmin(userId);
    const placementId = this.parsePlacement(rawPlacementId);
    const placement = await this.repository
      .setLanguageBanners(userId, placementId, languageBanners)
      .catch((error: unknown) => {
        throw refused(error);
      });
    if (!placement)
      throw new PageBannerError("PAGE_BANNER_NOT_FOUND", "PageBanner placement not found", 404);
    return placement;
  }

  /** Admin-only preview bytes for any stored slide of the placement, private or published. */
  async adminPreviewArtwork(
    userId: string,
    rawPlacementId: string,
    mediaId: string,
    filename: string,
  ) {
    await this.platformAdmin.requirePlatformAdmin(userId);
    const placement = await this.requirePlacement(rawPlacementId);
    const slide = placement.slides.find((item) => item.mediaId === mediaId);
    return this.readVariant(slide, filename);
  }

  async publicRead(
    rawPlacementId: string,
    delivery: "IMMUTABLE" | "SIGNED" = "IMMUTABLE",
    rawLocale?: unknown,
  ) {
    const placement = await this.requirePlacement(rawPlacementId);
    const served = selectPublicPageBannerSet(placement, parsePublicPageBannerLocale(rawLocale));
    return {
      placementId: placement.id,
      enabled: placement.enabled,
      locale: served.locale,
      slides: await Promise.all(served.slides.map((slide) => this.publicSlide(slide, delivery))),
    };
  }

  async publicArtwork(rawPlacementId: string, mediaId: string, filename: string) {
    const placement = await this.requirePlacement(rawPlacementId);
    // Only artwork a public read can currently serve: never a private (unpublished) slide.
    const servable = (slide: PageBannerSlideRecord) =>
      slide.enabled && (placement.languageBanners === true) === (slide.locale != null);
    const slide = placement.enabled
      ? placement.slides.find((item) => servable(item) && item.mediaId === mediaId)
      : undefined;
    return this.readVariant(slide, filename);
  }

  private async readVariant(slide: PageBannerSlideRecord | undefined, filename: string) {
    const variant = /^(master|display|mobile)\.webp$/.test(filename)
      ? slide?.variants.find((item) => `${item.variant}.webp` === filename)
      : undefined;
    if (!variant)
      throw new PageBannerError(
        "PAGE_BANNER_ARTWORK_NOT_FOUND",
        "PageBanner artwork not found",
        404,
      );
    if (!this.storage)
      throw new PageBannerError(
        "PAGE_BANNER_STORAGE_NOT_CONFIGURED",
        "PageBanner storage is not configured",
        503,
      );
    return this.storage.get(variant.objectKey);
  }

  private async publicSlide(slide: PageBannerSlideRecord, delivery: "IMMUTABLE" | "SIGNED") {
    if (!this.storage)
      throw new PageBannerError(
        "PAGE_BANNER_STORAGE_NOT_CONFIGURED",
        "PageBanner storage is not configured",
        503,
      );
    const variants = await Promise.all(
      slide.variants.map(async (variant) => {
        const descriptor = {
          variant: variant.variant,
          contentType: variant.contentType,
          widthPx: variant.widthPx,
          heightPx: variant.heightPx,
        };
        if (delivery === "SIGNED") {
          const storage = this.storage as ObjectStorage & Partial<ObjectStorageReadUrlSigner>;
          if (!storage.createReadUrl)
            throw new PageBannerError(
              "PAGE_BANNER_STORAGE_NOT_CONFIGURED",
              "PageBanner signed delivery is not configured",
              503,
            );
          return {
            ...descriptor,
            delivery: "SIGNED" as const,
            contentUrl: await storage.createReadUrl(variant.objectKey, 5 * 60),
            expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
          };
        }
        return {
          ...descriptor,
          contentUrl: `/api/public/v1/banners/${encodeURIComponent(slide.placementId)}/artwork/${encodeURIComponent(slide.mediaId)}/${encodeURIComponent(variant.variant)}.webp`,
          delivery: "IMMUTABLE" as const,
          expiresAt: null,
        };
      }),
    );
    return {
      id: slide.id,
      artworkVersion: slide.mediaId,
      sortOrder: slide.sortOrder,
      isDecorative: slide.isDecorative,
      altText: slide.altText,
      destination:
        slide.destinationKind && slide.destinationUrl
          ? { kind: slide.destinationKind, url: slide.destinationUrl }
          : null,
      variants,
    };
  }

  /** Absent means the placement's current artwork; any other value must be one of the seven tags. */
  private parseAdminLocale(raw: unknown): PageBannerLocale | null {
    if (raw === undefined || raw === null || raw === "") return null;
    const parsed = pageBannerLocaleSchema.safeParse(raw);
    if (!parsed.success)
      throw new PageBannerError(
        "PAGE_BANNER_LOCALE_INVALID",
        `Language must be one of ${PAGE_BANNER_LOCALES.join(", ")}`,
      );
    return parsed.data;
  }

  private parsePlacement(rawPlacementId: string): PageBannerPlacementId {
    const parsed = pageBannerPlacementIdSchema.safeParse(rawPlacementId);
    if (!parsed.success)
      throw new PageBannerError(
        "PAGE_BANNER_PLACEMENT_INVALID",
        `Placement must be one of ${PAGE_BANNER_PLACEMENT_IDS.join(", ")}`,
      );
    return parsed.data;
  }

  private async requirePlacement(rawPlacementId: string): Promise<PageBannerPlacementRecord> {
    const placement = await this.repository.get(this.parsePlacement(rawPlacementId));
    if (!placement)
      throw new PageBannerError("PAGE_BANNER_NOT_FOUND", "PageBanner placement not found", 404);
    return placement;
  }
}

export function parsePageBannerMetadata(input: unknown): PageBannerSlideMetadata {
  return pageBannerSlideMetadataSchema.parse(input);
}

export function parsePageBannerDestination(input: unknown): PageBannerDestination | null {
  if (input === null || input === undefined || input === "") return null;
  return pageBannerDestinationSchema.parse(input);
}
