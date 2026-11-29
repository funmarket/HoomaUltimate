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
  WatchMatchLogoDescriptor,
  WatchMatchLogoRepository,
  WatchMatchLogoSlot,
} from "./watch-match-logo.repository.js";

export interface WatchMatchLogoAccess {
  requireMatchManage(userId: string, eventId: string): Promise<void>;
  requirePublicMatch(eventId: string): Promise<void>;
}

export function watchMatchLogoPath(
  eventId: string,
  slot: WatchMatchLogoSlot,
  mediaId: string,
): string {
  return `/api/public/v1/events/${encodeURIComponent(eventId)}/match-logo/${slot}/${encodeURIComponent(mediaId)}`;
}

export class WatchMatchLogoService {
  constructor(
    private readonly access: WatchMatchLogoAccess,
    private readonly repository: WatchMatchLogoRepository,
    private readonly storage: ObjectStorage | null,
    private readonly scope: MediaStorageScope | null,
  ) {}

  async upload(
    userId: string,
    eventId: string,
    slot: WatchMatchLogoSlot,
    body: Uint8Array,
    contentType: string,
  ) {
    await this.access.requireMatchManage(userId, eventId);
    if (!this.storage || !this.scope)
      throw new EventError(
        "WATCH_MATCH_LOGO_STORAGE_UNAVAILABLE",
        "Match logo storage is unavailable",
      );
    if (!(["image/jpeg", "image/png", "image/webp"] as const).includes(contentType as never))
      throw new EventError(
        "WATCH_MATCH_LOGO_TYPE_INVALID",
        "Choose a JPEG, PNG, or WebP team logo",
      );
    if (!body.byteLength || body.byteLength > DEFAULT_INTENDED_HTTP_MAX_BYTES)
      throw new EventError("WATCH_MATCH_LOGO_SIZE_INVALID", "Team logo must be 5 MiB or smaller");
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
      if (error instanceof MediaProcessingError)
        throw new EventError(
          "WATCH_MATCH_LOGO_INVALID",
          "Choose a valid JPEG, PNG, or WebP team logo",
        );
      throw error;
    }
    if (
      processed.profile !== PHOTO_STANDARD.id ||
      processed.variants.length !== 1 ||
      processed.variants[0]?.variant !== "master" ||
      processed.variants[0].contentType !== "image/webp"
    )
      throw new EventError("WATCH_MATCH_LOGO_UPLOAD_FAILED", "Match logo upload failed");
    const mediaId = randomUUID();
    const identity = {
      scope: this.scope,
      namespace: "WATCH_MEDIA" as const,
      ownerId: eventId,
      mediaId,
    };
    const objectKey = buildMediaObjectKey({ ...identity, variant: "master" });
    const descriptor: WatchMatchLogoDescriptor = {
      eventId,
      slot,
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
      if (error instanceof MediaVariantWriteError)
        throw new EventError("WATCH_MATCH_LOGO_UPLOAD_FAILED", "Match logo upload failed");
      throw error;
    }
    const master = written.descriptors[0];
    if (
      written.descriptors.length !== 1 ||
      !master ||
      master.objectKey !== objectKey ||
      master.contentType !== "image/webp"
    )
      throw new EventError("WATCH_MATCH_LOGO_UPLOAD_FAILED", "Match logo upload failed");
    await this.repository.adopt({ ...descriptor, sizeBytes: master.sizeBytes });
    return { mediaId, imageUrl: watchMatchLogoPath(eventId, slot, mediaId) };
  }

  async content(eventId: string, slot: WatchMatchLogoSlot, mediaId: string): Promise<Uint8Array> {
    await this.access.requirePublicMatch(eventId);
    if (!this.storage || !this.scope)
      throw new EventError(
        "WATCH_MATCH_LOGO_STORAGE_UNAVAILABLE",
        "Match logo storage is unavailable",
      );
    const media = await this.repository.current(eventId, slot, mediaId);
    const expected = buildMediaObjectKey({
      scope: this.scope,
      namespace: "WATCH_MEDIA",
      ownerId: eventId,
      mediaId,
      variant: "master",
    });
    if (!media || media.objectKey !== expected)
      throw new EventError("WATCH_MATCH_LOGO_NOT_FOUND", "Match logo not found");
    try {
      const stored = await this.storage.get(expected);
      if (
        stored.contentType !== "image/webp" ||
        stored.sizeBytes !== media.sizeBytes ||
        stored.body.byteLength !== media.sizeBytes
      )
        throw new Error("Match logo descriptor mismatch");
      return stored.body;
    } catch {
      throw new EventError("WATCH_MATCH_LOGO_UNAVAILABLE", "Match logo is unavailable");
    }
  }

  async delete(userId: string, eventId: string, slot: WatchMatchLogoSlot): Promise<void> {
    await this.access.requireMatchManage(userId, eventId);
    if (!(await this.repository.remove(eventId, slot)))
      throw new EventError("WATCH_MATCH_LOGO_NOT_FOUND", "Match logo not found");
  }
}
