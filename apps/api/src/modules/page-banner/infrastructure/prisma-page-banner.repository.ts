import {
  PAGE_BANNER_CLEANUP_TOPIC,
  PAGE_BANNER_FALLBACK_LOCALE,
  PAGE_BANNER_MAX_SLIDES,
  PAGE_BANNER_RECONCILE_TOPIC,
  type PageBannerLocale,
  type PageBannerPlacementId,
  type PageBannerSlideMetadata,
} from "@hooma/contracts/page-banner";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import type {
  PageBannerPlacementRecord,
  PageBannerRepository,
  PageBannerSlideRecord,
  PageBannerVariantRecord,
} from "../application/page-banner.repository.js";

const placementSelect = Prisma.validator<Prisma.PageBannerPlacementSelect>()({
  id: true,
  enabled: true,
  languageBanners: true,
  slides: {
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    include: { variants: { orderBy: { variant: "asc" } } },
  },
});

function record(
  row: Prisma.PageBannerPlacementGetPayload<{ select: typeof placementSelect }>,
): PageBannerPlacementRecord {
  return {
    id: row.id as PageBannerPlacementId,
    enabled: row.enabled,
    languageBanners: row.languageBanners,
    slides: row.slides.map(slideRecord),
  };
}

function slideRecord(
  row: Prisma.PageBannerSlideGetPayload<{ include: { variants: true } }>,
): PageBannerSlideRecord {
  return {
    id: row.id,
    placementId: row.placementId as PageBannerPlacementId,
    mediaId: row.mediaId,
    locale: row.locale as PageBannerLocale | null,
    sortOrder: row.sortOrder,
    enabled: row.enabled,
    isDecorative: row.isDecorative,
    altText: row.altText,
    destinationKind: row.destinationKind,
    destinationUrl: row.destinationUrl,
    variants: row.variants.map((variant) => ({
      variant: variant.variant,
      objectKey: variant.objectKey,
      contentType: variant.contentType,
      sizeBytes: variant.sizeBytes,
      widthPx: variant.widthPx,
      heightPx: variant.heightPx,
    })),
  };
}

/** Slide fields from metadata. An omitted `enabled` keeps the stored value (or `true` on create). */
function metadataData(metadata: PageBannerSlideMetadata) {
  return {
    ...(metadata.enabled === undefined ? {} : { enabled: metadata.enabled }),
    isDecorative: metadata.isDecorative,
    altText: metadata.altText ?? null,
    destinationKind: metadata.destination?.kind ?? null,
    destinationUrl: metadata.destination?.url ?? null,
  };
}

export class PrismaPageBannerRepository implements PageBannerRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly auditWriter: AuditWriter,
  ) {}

  async list(): Promise<readonly PageBannerPlacementRecord[]> {
    const rows = await this.db.pageBannerPlacement.findMany({
      select: placementSelect,
      orderBy: { id: "asc" },
    });
    return rows.map(record);
  }

  async get(placementId: PageBannerPlacementId): Promise<PageBannerPlacementRecord | null> {
    const row = await this.db.pageBannerPlacement.findUnique({
      where: { id: placementId },
      select: placementSelect,
    });
    return row ? record(row) : null;
  }

  async setEnabled(
    actorUserId: string,
    placementId: PageBannerPlacementId,
    enabled: boolean,
  ): Promise<PageBannerPlacementRecord | null> {
    return this.db.$transaction(async (tx) => {
      const exists = await tx.pageBannerPlacement.updateMany({
        where: { id: placementId },
        data: { enabled },
      });
      if (!exists.count) return null;
      await this.auditWriter.writeInTransaction(
        {
          actorUserId,
          action: enabled ? "PAGE_BANNER_PLACEMENT_ENABLED" : "PAGE_BANNER_PLACEMENT_DISABLED",
          entityType: "PageBannerPlacement",
          entityId: placementId,
          metadata: { placementId, enabled },
        },
        tx,
      );
      const row = await tx.pageBannerPlacement.findUnique({
        where: { id: placementId },
        select: placementSelect,
      });
      return row ? record(row) : null;
    });
  }

  async prepareUpload(input: {
    readonly mediaId: string;
    readonly placementId: PageBannerPlacementId;
    readonly objectKeys: readonly string[];
  }): Promise<void> {
    await this.db.outboxEvent.upsert({
      where: { id: input.mediaId },
      create: {
        id: input.mediaId,
        topic: PAGE_BANNER_RECONCILE_TOPIC,
        aggregateType: "PageBannerSlide",
        aggregateId: input.placementId,
        payload: {
          placementId: input.placementId,
          mediaId: input.mediaId,
          objectKeys: [...input.objectKeys],
        },
        availableAt: new Date(Date.now() + 60 * 60 * 1000),
      },
      update: {
        payload: {
          placementId: input.placementId,
          mediaId: input.mediaId,
          objectKeys: [...input.objectKeys],
        },
      },
    });
  }

  async addPreparedSlide(input: {
    actorUserId: string;
    placementId: PageBannerPlacementId;
    mediaId: string;
    locale: PageBannerLocale | null;
    variants: readonly PageBannerVariantRecord[];
    metadata: PageBannerSlideMetadata;
  }): Promise<PageBannerSlideRecord> {
    return this.db.$transaction(async (tx) => {
      await lockPlacement(tx, input.placementId);
      const count = await tx.pageBannerSlide.count({
        where: { placementId: input.placementId, locale: input.locale },
      });
      if (count >= PAGE_BANNER_MAX_SLIDES) throw new Error("PAGE_BANNER_LIMIT_REACHED");
      await consumeIntent(tx, input.mediaId, input.placementId);
      const slide = await tx.pageBannerSlide.create({
        data: {
          placementId: input.placementId,
          mediaId: input.mediaId,
          locale: input.locale,
          sortOrder: count,
          enabled: true,
          ...metadataData(input.metadata),
          variants: {
            create: input.variants.map((variant) => ({
              variant: variant.variant,
              objectKey: variant.objectKey,
              contentType: variant.contentType,
              sizeBytes: variant.sizeBytes,
              widthPx: variant.widthPx,
              heightPx: variant.heightPx,
            })),
          },
        },
        include: { variants: true },
      });
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: input.actorUserId,
          action: "PAGE_BANNER_SLIDE_CREATED",
          entityType: "PageBannerSlide",
          entityId: slide.id,
          metadata: {
            placementId: input.placementId,
            mediaId: input.mediaId,
            locale: input.locale,
          },
        },
        tx,
      );
      return slideRecord(slide);
    });
  }

  async replacePreparedSlide(input: {
    actorUserId: string;
    placementId: PageBannerPlacementId;
    slideId: string;
    mediaId: string;
    variants: readonly PageBannerVariantRecord[];
    metadata: PageBannerSlideMetadata;
  }): Promise<PageBannerSlideRecord | null> {
    return this.db.$transaction(async (tx) => {
      await lockPlacement(tx, input.placementId);
      const previous = await tx.pageBannerSlide.findFirst({
        where: { id: input.slideId, placementId: input.placementId },
        include: { variants: true },
      });
      if (!previous) return null;
      // Live localized artwork is never replaced in place: add a private slide and publish instead.
      if (previous.locale !== null && previous.enabled)
        throw new Error("PAGE_BANNER_SET_PUBLISHED");
      await consumeIntent(tx, input.mediaId, input.placementId);
      await tx.pageBannerSlideVariant.deleteMany({ where: { slideId: previous.id } });
      const next = await tx.pageBannerSlide.update({
        where: { id: previous.id },
        data: {
          mediaId: input.mediaId,
          ...metadataData(
            previous.locale === null ? input.metadata : { ...input.metadata, enabled: false },
          ),
          variants: {
            create: input.variants.map((variant) => ({
              variant: variant.variant,
              objectKey: variant.objectKey,
              contentType: variant.contentType,
              sizeBytes: variant.sizeBytes,
              widthPx: variant.widthPx,
              heightPx: variant.heightPx,
            })),
          },
        },
        include: { variants: true },
      });
      await createCleanup(
        tx,
        input.placementId,
        previous.id,
        previous.mediaId,
        previous.variants.map(({ objectKey }) => objectKey),
      );
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: input.actorUserId,
          action: "PAGE_BANNER_SLIDE_REPLACED",
          entityType: "PageBannerSlide",
          entityId: previous.id,
          metadata: {
            placementId: input.placementId,
            previousMediaId: previous.mediaId,
            mediaId: input.mediaId,
            locale: previous.locale,
          },
        },
        tx,
      );
      return slideRecord(next);
    });
  }

  async updateSlide(
    actorUserId: string,
    placementId: PageBannerPlacementId,
    slideId: string,
    metadata: PageBannerSlideMetadata,
  ): Promise<PageBannerSlideRecord | null> {
    return this.db.$transaction(async (tx) => {
      const existing = await tx.pageBannerSlide.findFirst({
        where: { id: slideId, placementId },
        select: { locale: true },
      });
      if (!existing) return null;
      // A localized slide's visibility changes only through publishing its whole language set.
      const { enabled, ...localizedMetadata } = metadata;
      const row = await tx.pageBannerSlide.updateMany({
        where: { id: slideId, placementId },
        data: metadataData(
          existing.locale === null ? { ...localizedMetadata, enabled } : localizedMetadata,
        ),
      });
      if (!row.count) return null;
      const slide = await tx.pageBannerSlide.findUniqueOrThrow({
        where: { id: slideId },
        include: { variants: true },
      });
      await this.auditWriter.writeInTransaction(
        {
          actorUserId,
          action: "PAGE_BANNER_SLIDE_UPDATED",
          entityType: "PageBannerSlide",
          entityId: slideId,
          metadata: { placementId, locale: existing.locale },
        },
        tx,
      );
      return slideRecord(slide);
    });
  }

  async reorder(
    actorUserId: string,
    placementId: PageBannerPlacementId,
    locale: PageBannerLocale | null,
    slideIds: readonly string[],
  ): Promise<readonly PageBannerSlideRecord[] | null> {
    return this.db.$transaction(async (tx) => {
      await lockPlacement(tx, placementId);
      const existing = await tx.pageBannerSlide.findMany({
        where: { placementId, locale },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: { id: true },
      });
      const expected = new Set(existing.map(({ id }) => id));
      if (
        slideIds.length !== existing.length ||
        new Set(slideIds).size !== slideIds.length ||
        slideIds.some((id) => !expected.has(id))
      )
        throw new Error("PAGE_BANNER_ORDER_INVALID");
      for (const [index, id] of slideIds.entries())
        await tx.pageBannerSlide.update({ where: { id }, data: { sortOrder: 1000 + index } });
      for (const [index, id] of slideIds.entries())
        await tx.pageBannerSlide.update({ where: { id }, data: { sortOrder: index } });
      const rows = await tx.pageBannerSlide.findMany({
        where: { placementId, locale },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        include: { variants: true },
      });
      await this.auditWriter.writeInTransaction(
        {
          actorUserId,
          action: "PAGE_BANNER_SLIDE_REORDERED",
          entityType: "PageBannerPlacement",
          entityId: placementId,
          metadata: { placementId, locale, slideIds: [...slideIds] },
        },
        tx,
      );
      return rows.map(slideRecord);
    });
  }

  async deleteSlide(
    actorUserId: string,
    placementId: PageBannerPlacementId,
    slideId: string,
    reason: string,
  ): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      await lockPlacement(tx, placementId);
      const slide = await tx.pageBannerSlide.findFirst({
        where: { id: slideId, placementId },
        include: { variants: true },
      });
      if (!slide) return false;
      if (slide.locale === PAGE_BANNER_FALLBACK_LOCALE && slide.enabled)
        await requireEnglishRemainsPublished(tx, placementId, slideId);
      await tx.pageBannerSlide.delete({ where: { id: slideId } });
      await createCleanup(
        tx,
        placementId,
        slide.id,
        slide.mediaId,
        slide.variants.map(({ objectKey }) => objectKey),
      );
      await this.auditWriter.writeInTransaction(
        {
          actorUserId,
          action: "PAGE_BANNER_SLIDE_DELETED",
          entityType: "PageBannerSlide",
          entityId: slideId,
          metadata: { placementId, mediaId: slide.mediaId, locale: slide.locale, reason },
        },
        tx,
      );
      const remaining = await tx.pageBannerSlide.findMany({
        where: { placementId, locale: slide.locale },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: { id: true },
      });
      for (const [index, row] of remaining.entries())
        await tx.pageBannerSlide.update({
          where: { id: row.id },
          data: { sortOrder: 1000 + index },
        });
      for (const [index, row] of remaining.entries())
        await tx.pageBannerSlide.update({ where: { id: row.id }, data: { sortOrder: index } });
      return true;
    });
  }

  async publishSet(
    actorUserId: string,
    placementId: PageBannerPlacementId,
    locale: PageBannerLocale,
    published: boolean,
  ): Promise<PageBannerPlacementRecord | null> {
    return this.db.$transaction(async (tx) => {
      await lockPlacement(tx, placementId);
      const placement = await tx.pageBannerPlacement.findUnique({
        where: { id: placementId },
        select: { id: true },
      });
      if (!placement) return null;
      const slides = await tx.pageBannerSlide.count({ where: { placementId, locale } });
      if (!slides) throw new Error("PAGE_BANNER_SET_EMPTY");
      if (!published && locale === PAGE_BANNER_FALLBACK_LOCALE)
        await requireEnglishRemainsPublished(tx, placementId, null);
      await tx.pageBannerSlide.updateMany({
        where: { placementId, locale },
        data: { enabled: published },
      });
      await this.auditWriter.writeInTransaction(
        {
          actorUserId,
          action: published ? "PAGE_BANNER_SET_PUBLISHED" : "PAGE_BANNER_SET_UNPUBLISHED",
          entityType: "PageBannerPlacement",
          entityId: placementId,
          metadata: { placementId, locale, slides },
        },
        tx,
      );
      const row = await tx.pageBannerPlacement.findUniqueOrThrow({
        where: { id: placementId },
        select: placementSelect,
      });
      return record(row);
    });
  }

  async setLanguageBanners(
    actorUserId: string,
    placementId: PageBannerPlacementId,
    languageBanners: boolean,
  ): Promise<PageBannerPlacementRecord | null> {
    return this.db.$transaction(async (tx) => {
      await lockPlacement(tx, placementId);
      const placement = await tx.pageBannerPlacement.findUnique({
        where: { id: placementId },
        select: { id: true },
      });
      if (!placement) return null;
      if (languageBanners) {
        const english = await tx.pageBannerSlide.count({
          where: { placementId, locale: PAGE_BANNER_FALLBACK_LOCALE, enabled: true },
        });
        if (!english) throw new Error("PAGE_BANNER_ENGLISH_REQUIRED");
      }
      await tx.pageBannerPlacement.update({
        where: { id: placementId },
        data: { languageBanners },
      });
      await this.auditWriter.writeInTransaction(
        {
          actorUserId,
          action: languageBanners
            ? "PAGE_BANNER_LANGUAGE_BANNERS_ENABLED"
            : "PAGE_BANNER_LANGUAGE_BANNERS_DISABLED",
          entityType: "PageBannerPlacement",
          entityId: placementId,
          metadata: { placementId, languageBanners },
        },
        tx,
      );
      const row = await tx.pageBannerPlacement.findUniqueOrThrow({
        where: { id: placementId },
        select: placementSelect,
      });
      return record(row);
    });
  }
}

/**
 * A placement that serves language banners always keeps a published English fallback set, so
 * removing or unpublishing the last live English slide there is refused.
 */
async function requireEnglishRemainsPublished(
  tx: Prisma.TransactionClient,
  placementId: string,
  removingSlideId: string | null,
): Promise<void> {
  const placement = await tx.pageBannerPlacement.findUniqueOrThrow({
    where: { id: placementId },
    select: { languageBanners: true },
  });
  if (!placement.languageBanners) return;
  const remaining = removingSlideId
    ? await tx.pageBannerSlide.count({
        where: {
          placementId,
          locale: PAGE_BANNER_FALLBACK_LOCALE,
          enabled: true,
          id: { not: removingSlideId },
        },
      })
    : 0;
  if (!remaining) throw new Error("PAGE_BANNER_ENGLISH_REQUIRED");
}

async function lockPlacement(tx: Prisma.TransactionClient, placementId: string): Promise<void> {
  await tx.$queryRaw(
    Prisma.sql`SELECT "id" FROM "PageBannerPlacement" WHERE "id" = ${placementId} FOR UPDATE`,
  );
}

async function consumeIntent(
  tx: Prisma.TransactionClient,
  mediaId: string,
  placementId: string,
): Promise<void> {
  const result = await tx.outboxEvent.deleteMany({
    where: {
      id: mediaId,
      topic: PAGE_BANNER_RECONCILE_TOPIC,
      aggregateId: placementId,
      status: "PENDING",
    },
  });
  if (result.count !== 1) throw new Error("PAGE_BANNER_UPLOAD_EXPIRED");
}

async function createCleanup(
  tx: Prisma.TransactionClient,
  placementId: string,
  slideId: string,
  mediaId: string,
  objectKeys: readonly string[],
): Promise<void> {
  await tx.outboxEvent.create({
    data: {
      id: `page-banner-cleanup:${mediaId}`,
      topic: PAGE_BANNER_CLEANUP_TOPIC,
      aggregateType: "PageBannerSlide",
      aggregateId: placementId,
      payload: { placementId, slideId, mediaId, objectKeys },
    },
  });
}
