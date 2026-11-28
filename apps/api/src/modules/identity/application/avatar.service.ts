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
import { AvatarError } from "../domain/avatar-error.js";
import type { AvatarDescriptor, AvatarRepository } from "./avatar.repository.js";

export class AvatarService {
  constructor(
    private readonly repository: AvatarRepository,
    private readonly storage: ObjectStorage | null,
    private readonly scope: MediaStorageScope | null,
  ) {}

  async upload(
    userId: string,
    body: Uint8Array,
    contentType: string,
  ): Promise<{ mediaId: string }> {
    if (!this.storage || !this.scope) {
      throw new AvatarError(503, "AVATAR_STORAGE_UNAVAILABLE", "Avatar storage is unavailable");
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) {
      throw new AvatarError(415, "AVATAR_TYPE_INVALID", "Choose a JPEG, PNG, or WebP image");
    }
    if (!body.byteLength || body.byteLength > DEFAULT_INTENDED_HTTP_MAX_BYTES) {
      throw new AvatarError(413, "AVATAR_SIZE_INVALID", "Avatar exceeds the 5 MiB limit");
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
        throw new AvatarError(
          415,
          "AVATAR_IMAGE_INVALID",
          "Choose a valid JPEG, PNG, or WebP image",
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
      throw new AvatarError(422, "AVATAR_VARIANT_INVALID", "Invalid avatar output");
    }
    const mediaId = randomUUID();
    const identity = {
      scope: this.scope,
      namespace: "PROFILE_AVATAR" as const,
      ownerId: userId,
      mediaId,
    };
    const objectKey = buildMediaObjectKey({ ...identity, variant: "master" });
    await this.repository.prepare({
      userId,
      mediaId,
      objectKey,
      contentType: "image/webp",
      sizeBytes: processed.variants[0].sizeBytes,
    });
    let written;
    try {
      written = await writeMediaVariants({ storage: this.storage, identity, processed });
    } catch (error) {
      if (error instanceof MediaVariantWriteError) {
        throw new AvatarError(503, "AVATAR_UPLOAD_FAILED", "Avatar upload failed");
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
      throw new AvatarError(422, "AVATAR_VARIANT_INVALID", "Invalid avatar output");
    }
    await this.repository.adopt({
      userId,
      mediaId,
      objectKey,
      contentType: "image/webp",
      sizeBytes: master.sizeBytes,
    });
    return { mediaId };
  }

  async content(userId: string, mediaId: string): Promise<Uint8Array> {
    if (!this.storage || !this.scope) {
      throw new AvatarError(503, "AVATAR_STORAGE_UNAVAILABLE", "Avatar storage is unavailable");
    }
    const media: AvatarDescriptor | null = await this.repository.current(userId, mediaId);
    if (
      !media ||
      media.objectKey !==
        buildMediaObjectKey({
          scope: this.scope,
          namespace: "PROFILE_AVATAR",
          ownerId: userId,
          mediaId,
          variant: "master",
        })
    ) {
      throw new AvatarError(404, "AVATAR_NOT_FOUND", "Avatar not found");
    }
    try {
      const stored = await this.storage.get(media.objectKey);
      if (
        stored.contentType !== "image/webp" ||
        stored.sizeBytes !== media.sizeBytes ||
        stored.body.byteLength !== media.sizeBytes
      )
        throw new Error("Avatar descriptor mismatch");
      return stored.body;
    } catch {
      throw new AvatarError(503, "AVATAR_UNAVAILABLE", "Avatar is unavailable");
    }
  }
}
