import { randomUUID } from "node:crypto";
import {
  FUNDRAISER_COVER_CONTENT_TYPES,
  FUNDRAISER_COVER_MAX_BYTES,
  type FundraiserCoverDelivery,
  type FundraiserCoverContentType,
} from "@hooma/contracts/fundraising";
import {
  PHOTO_STANDARD,
  planMediaObjectKeys,
  writeMediaVariants,
  type MediaStorageScope,
  type ProcessedMediaResult,
} from "@hooma/media-processing";
import type { ObjectStorage, ObjectStorageReadUrlSigner } from "@hooma/storage";
import type { FundraiserAuthorityReader, FundraiserRepository } from "./fundraising.repository.js";
import { canManageFundraiser } from "./fundraising-authorization.js";
import { FundraisingError } from "../domain/fundraising-error.js";

export interface FundraiserCoverProcessor {
  process(body: Uint8Array, contentType: FundraiserCoverContentType): Promise<ProcessedMediaResult>;
}

const supportedTypes = new Set<string>(FUNDRAISER_COVER_CONTENT_TYPES);

export class FundraisingMediaService {
  constructor(
    private readonly fundraisers: FundraiserRepository,
    private readonly authority: FundraiserAuthorityReader,
    private readonly storage: ObjectStorage | null,
    private readonly processor: FundraiserCoverProcessor,
    private readonly scope: MediaStorageScope | null,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async uploadCover(
    userId: string,
    fundraiserId: string,
    contentTypeValue: string,
    body: Uint8Array,
  ) {
    const fundraiser = await this.requireManager(userId, fundraiserId);
    const contentType = contentTypeValue.split(";")[0]?.trim().toLowerCase() ?? "";
    if (!supportedTypes.has(contentType)) {
      throw new FundraisingError(
        "FUNDRAISER_COVER_TYPE_INVALID",
        "Choose a JPEG, PNG or WebP cover image",
      );
    }
    if (!body.byteLength || body.byteLength > FUNDRAISER_COVER_MAX_BYTES) {
      throw new FundraisingError(
        "FUNDRAISER_COVER_SIZE_INVALID",
        "Cover image must be between 1 byte and 5 MiB",
      );
    }
    if (!this.storage || !this.scope) {
      throw new FundraisingError(
        "FUNDRAISER_COVER_STORAGE_UNAVAILABLE",
        "Cover image storage is not configured",
      );
    }
    const inputType = contentType as FundraiserCoverContentType;
    const processed = await this.processor.process(body, inputType);
    if (
      processed.profile !== PHOTO_STANDARD.id ||
      processed.selectedVariants?.length !== 1 ||
      processed.selectedVariants[0] !== "master" ||
      processed.variants.length !== 1 ||
      processed.variants[0]?.variant !== "master"
    ) {
      throw new FundraisingError(
        "FUNDRAISER_COVER_UPLOAD_FAILED",
        "Fundraiser cover processing failed",
      );
    }
    const mediaId = randomUUID();
    const identity = {
      scope: this.scope,
      namespace: "FUNDRAISER_COVER" as const,
      ownerId: fundraiser.id,
      mediaId,
    };
    const [planned] = planMediaObjectKeys({
      ...identity,
      profile: PHOTO_STANDARD,
      requestedVariants: ["master"],
    });
    if (!planned)
      throw new FundraisingError(
        "FUNDRAISER_COVER_UPLOAD_FAILED",
        "Cover key could not be prepared",
      );
    const now = this.now();
    const reservation = await this.fundraisers.reserveCoverUpload(
      mediaId,
      fundraiserId,
      planned.objectKey,
      new Date(now.getTime() + 60 * 60_000),
    );
    if (reservation === "NOT_FOUND") this.notFound();
    if (reservation === "UPLOAD_IN_PROGRESS") {
      throw new FundraisingError(
        "FUNDRAISER_COVER_UPLOAD_IN_PROGRESS",
        "A cover update is already in progress",
      );
    }
    try {
      const written = await writeMediaVariants({ storage: this.storage, identity, processed });
      const master = written.descriptors.find((item) => item.variant === "master");
      if (!master || master.objectKey !== planned.objectKey)
        throw new Error("Fundraiser cover key mismatch");
      const saved = await this.fundraisers.finishCoverUpload({
        mediaId,
        fundraiserId,
        objectKey: master.objectKey,
        contentType: master.contentType,
        sizeBytes: master.sizeBytes,
        now,
      });
      return { id: saved.id, contentType: saved.contentType, sizeBytes: saved.sizeBytes };
    } catch {
      throw new FundraisingError(
        "FUNDRAISER_COVER_UPLOAD_FAILED",
        "Fundraiser cover upload failed",
      );
    }
  }

  async removeCover(userId: string, fundraiserId: string) {
    await this.requireManager(userId, fundraiserId);
    const removed = await this.fundraisers.removeCover(fundraiserId, this.now());
    if (!removed) this.notFound();
    return { ok: true as const };
  }

  async deliveryPublic(fundraiserId: string): Promise<FundraiserCoverDelivery> {
    if (!(await this.fundraisers.getPublic(fundraiserId))) this.notFound();
    return this.delivery(fundraiserId);
  }

  async deliveryMember(userId: string, fundraiserId: string): Promise<FundraiserCoverDelivery> {
    const context = await this.authority.memberContext(userId);
    const visible = await this.fundraisers.getVisibleToMember(userId, context, fundraiserId);
    if (!visible) {
      const fundraiser = await this.fundraisers.getById(fundraiserId);
      if (!fundraiser || !(await canManageFundraiser(this.authority, userId, fundraiser)))
        this.notFound();
    }
    return this.delivery(fundraiserId);
  }

  private async delivery(fundraiserId: string): Promise<FundraiserCoverDelivery> {
    const cover = await this.fundraisers.getCover(fundraiserId);
    if (!cover) this.notFound();
    if (
      !this.storage ||
      !("createReadUrl" in this.storage) ||
      typeof (this.storage as ObjectStorage & ObjectStorageReadUrlSigner).createReadUrl !==
        "function"
    ) {
      throw new FundraisingError(
        "FUNDRAISER_COVER_STORAGE_UNAVAILABLE",
        "Cover image storage is unavailable",
      );
    }
    const expiresAt = new Date(this.now().getTime() + 5 * 60_000);
    return {
      contentUrl: await (this.storage as ObjectStorage & ObjectStorageReadUrlSigner).createReadUrl(
        cover.objectKey,
        300,
      ),
      expiresAt: expiresAt.toISOString(),
    };
  }

  private async requireManager(userId: string, fundraiserId: string) {
    const fundraiser = await this.fundraisers.getById(fundraiserId);
    if (!fundraiser || !(await canManageFundraiser(this.authority, userId, fundraiser)))
      this.notFound();
    return fundraiser;
  }

  private notFound(): never {
    throw new FundraisingError("FUNDRAISER_NOT_FOUND", "Fundraiser not found");
  }
}
