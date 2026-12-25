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
import type {
  ArenaPassportPicturePayload,
  ArenaPassportPictureVariant,
} from "@hooma/contracts/arena-passport";
import type { ObjectStorage } from "@hooma/storage";
import { ArenaPassportError } from "../domain/arena-passport-error.js";

/** Remembers a picture before it is stored, so one that is never used is cleaned up. */
export type ArenaPictureIntent = (picture: ArenaPassportPicturePayload) => Promise<void>;

/** Where a member reads their own Passport pictures, shown or not. */
export const OWN_PICTURES_PATH = "/api/v1/arena/passport/pictures";
/** Where anyone reads those of an athlete who is shown. */
export const publicPicturesPath = (username: string) =>
  `/api/public/v1/arena/athletes/${encodeURIComponent(username)}/pictures`;

/** Passport pictures in HOOMA's media storage. */
export class ArenaPassportPictures {
  constructor(
    private readonly prepare: ArenaPictureIntent,
    private readonly storage: ObjectStorage | null,
    private readonly scope: MediaStorageScope | null,
  ) {}

  /** Stores one picture and returns its id. It shows only once the Passport points at it. */
  async store(
    userId: string,
    variant: ArenaPassportPictureVariant,
    body: Uint8Array,
    contentType: string,
  ): Promise<string> {
    const { storage, scope } = this.ready();
    if (!body.byteLength || body.byteLength > DEFAULT_INTENDED_HTTP_MAX_BYTES) {
      throw new ArenaPassportError(
        413,
        "ARENA_PICTURE_SIZE_INVALID",
        "Choose a picture of at most 5 MB",
      );
    }
    let processed;
    try {
      processed = await processMedia({
        body,
        contentType: contentType as MediaInputContentType,
        profile: PHOTO_STANDARD,
        requestedVariants: [variant],
        maxInputBytes: DEFAULT_INTENDED_HTTP_MAX_BYTES,
      });
    } catch (error) {
      if (!(error instanceof MediaProcessingError)) throw error;
      throw new ArenaPassportError(
        415,
        "ARENA_PICTURE_TYPE_INVALID",
        "Choose a valid JPEG, PNG or WebP picture",
      );
    }
    const mediaId = randomUUID();
    await this.prepare({ userId, mediaId, variant });
    try {
      await writeMediaVariants({
        storage,
        identity: { scope, namespace: "ARENA_PASSPORT", ownerId: userId, mediaId },
        processed,
      });
    } catch (error) {
      if (error instanceof MediaVariantWriteError) throw this.unavailable();
      throw error;
    }
    return mediaId;
  }

  async read(
    userId: string,
    mediaId: string,
    variant: ArenaPassportPictureVariant,
  ): Promise<Uint8Array> {
    const { storage, scope } = this.ready();
    try {
      const stored = await storage.get(
        buildMediaObjectKey({
          scope,
          namespace: "ARENA_PASSPORT",
          ownerId: userId,
          mediaId,
          variant,
        }),
      );
      if (stored.contentType !== "image/webp") throw new Error("Unexpected picture type");
      return stored.body;
    } catch {
      throw this.unavailable();
    }
  }

  private ready() {
    if (!this.storage || !this.scope) throw this.unavailable();
    return { storage: this.storage, scope: this.scope };
  }

  private unavailable() {
    return new ArenaPassportError(
      503,
      "ARENA_PICTURE_UNAVAILABLE",
      "Pictures are not available right now",
    );
  }
}
