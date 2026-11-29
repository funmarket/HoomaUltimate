import { randomUUID } from "node:crypto";
import {
  DEFAULT_INTENDED_HTTP_MAX_BYTES,
  MediaProcessingError,
  MediaVariantWriteError,
  PHOTO_STANDARD,
  buildMediaObjectKey,
  processMedia,
  writeMediaVariants,
  type MediaInputContentType,
  type MediaStorageScope,
} from "@hooma/media-processing";
import type { ObjectStorage } from "@hooma/storage";
import { EventError } from "../domain/event-error.js";
import type {
  WatchCulturalPosterDescriptor,
  WatchCulturalPosterRepository,
} from "./watch-cultural-poster.repository.js";

export interface WatchCulturalPosterAccess {
  requireCulturalManage(userId: string, eventId: string): Promise<void>;
  requirePublicCultural(eventId: string): Promise<void>;
}

export function watchCulturalPosterPath(eventId: string, mediaId: string): string {
  return `/api/public/v1/events/${encodeURIComponent(eventId)}/cultural-poster/${encodeURIComponent(mediaId)}`;
}

export class WatchCulturalPosterService {
  constructor(
    private readonly access: WatchCulturalPosterAccess,
    private readonly repository: WatchCulturalPosterRepository,
    private readonly storage: ObjectStorage | null,
    private readonly scope: MediaStorageScope | null,
  ) {}

  async upload(
    userId: string,
    eventId: string,
    body: Uint8Array,
    contentType: string,
  ): Promise<{ mediaId: string; imageUrl: string }> {
    await this.access.requireCulturalManage(userId, eventId);
    if (!this.storage || !this.scope) {
      throw new EventError(
        "WATCH_CULTURAL_POSTER_STORAGE_UNAVAILABLE",
        "Cultural poster storage is unavailable",
      );
    }
    if (!(["image/jpeg", "image/png", "image/webp"] as const).includes(contentType as never)) {
      throw new EventError(
        "WATCH_CULTURAL_POSTER_TYPE_INVALID",
        "Choose a JPEG, PNG, or WebP poster",
      );
    }
    if (!body.byteLength || body.byteLength > DEFAULT_INTENDED_HTTP_MAX_BYTES) {
      throw new EventError(
        "WATCH_CULTURAL_POSTER_SIZE_INVALID",
        "Cultural poster must be 5 MiB or smaller",
      );
    }

    let processed;
    try {
      processed = await processMedia({
        body,
        contentType: contentType as MediaInputContentType,
        profile: PHOTO_STANDARD,
        requestedVariants: ["master"],
        maxInputBytes: DEFAULT_INTENDED_HTTP_MAX_BYTES,
      });
    } catch (error) {
      if (error instanceof MediaProcessingError) {
        throw new EventError(
          "WATCH_CULTURAL_POSTER_INVALID",
          "Choose a valid JPEG, PNG, or WebP poster",
        );
      }
      throw error;
    }
    if (
      processed.profile !== PHOTO_STANDARD.id ||
      processed.variants.length !== 1 ||
      processed.variants[0]?.variant !== "master" ||
      processed.variants[0]?.contentType !== "image/webp"
    ) {
      throw new EventError("WATCH_CULTURAL_POSTER_UPLOAD_FAILED", "Cultural poster upload failed");
    }

    const mediaId = randomUUID();
    const identity = {
      scope: this.scope,
      namespace: "WATCH_MEDIA" as const,
      ownerId: eventId,
      mediaId,
    };
    const objectKey = buildMediaObjectKey({ ...identity, variant: "master" });
    const descriptor: WatchCulturalPosterDescriptor = {
      eventId,
      mediaId,
      objectKey,
      contentType: "image/webp",
      sizeBytes: processed.variants[0].sizeBytes,
    };
    await this.repository.prepare(descriptor);

    let written;
    try {
      written = await writeMediaVariants({ storage: this.storage, identity, processed });
    } catch (error) {
      if (error instanceof MediaVariantWriteError) {
        throw new EventError(
          "WATCH_CULTURAL_POSTER_UPLOAD_FAILED",
          "Cultural poster upload failed",
        );
      }
      throw error;
    }
    const master = written.descriptors[0];
    if (
      written.descriptors.length !== 1 ||
      !master ||
      master.objectKey !== objectKey ||
      master.contentType !== "image/webp"
    ) {
      throw new EventError("WATCH_CULTURAL_POSTER_UPLOAD_FAILED", "Cultural poster upload failed");
    }
    await this.repository.adopt({ ...descriptor, sizeBytes: master.sizeBytes });
    return { mediaId, imageUrl: watchCulturalPosterPath(eventId, mediaId) };
  }

  async content(eventId: string, mediaId: string): Promise<Uint8Array> {
    await this.access.requirePublicCultural(eventId);
    if (!this.storage || !this.scope) {
      throw new EventError(
        "WATCH_CULTURAL_POSTER_STORAGE_UNAVAILABLE",
        "Cultural poster storage is unavailable",
      );
    }
    const media = await this.repository.current(eventId, mediaId);
    if (
      !media ||
      media.objectKey !==
        buildMediaObjectKey({
          scope: this.scope,
          namespace: "WATCH_MEDIA",
          ownerId: eventId,
          mediaId,
          variant: "master",
        })
    ) {
      throw new EventError("WATCH_CULTURAL_POSTER_NOT_FOUND", "Cultural poster not found");
    }
    try {
      const stored = await this.storage.get(media.objectKey);
      if (
        stored.contentType !== "image/webp" ||
        stored.sizeBytes !== media.sizeBytes ||
        stored.body.byteLength !== media.sizeBytes
      ) {
        throw new Error("Cultural poster descriptor mismatch");
      }
      return stored.body;
    } catch {
      throw new EventError("WATCH_CULTURAL_POSTER_UNAVAILABLE", "Cultural poster is unavailable");
    }
  }

  async delete(userId: string, eventId: string): Promise<void> {
    await this.access.requireCulturalManage(userId, eventId);
    if (!(await this.repository.remove(eventId))) {
      throw new EventError("WATCH_CULTURAL_POSTER_NOT_FOUND", "Cultural poster not found");
    }
  }
}
