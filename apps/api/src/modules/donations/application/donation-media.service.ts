import { randomUUID } from "node:crypto";
import {
  DONATION_IMAGE_CONTENT_TYPES,
  DONATION_IMAGE_MAX_BYTES,
  donationImageExternalInputSchema,
  donationImageReorderSchema,
  type DonationImage,
  type DonationImageContentType,
  type DonationImageDelivery,
} from "@hooma/contracts/donations";
import {
  PHOTO_STANDARD,
  planMediaObjectKeys,
  writeMediaVariants,
  type MediaStorageScope,
  type ProcessedMediaResult,
} from "@hooma/media-processing";
import type { ObjectStorage, ObjectStorageReadUrlSigner } from "@hooma/storage";
import type {
  DonationRepository,
  DonationVisibilityReader,
  DonationImageRecord,
} from "./donation.repository.js";
import type { DonationImageRepository } from "./donation-image.repository.js";
import { canManageDonation } from "./donation-authorization.js";
import { DonationError } from "../domain/donation-error.js";

export interface DonationImageProcessor {
  process(body: Uint8Array, contentType: DonationImageContentType): Promise<ProcessedMediaResult>;
}
const types = new Set<string>(DONATION_IMAGE_CONTENT_TYPES);
function dto(row: DonationImageRecord): DonationImage {
  return {
    id: row.id,
    sortOrder: row.sortOrder,
    source: row.source,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class DonationMediaService {
  constructor(
    private readonly offers: DonationRepository,
    private readonly visibility: DonationVisibilityReader,
    private readonly images: DonationImageRepository,
    private readonly storage: ObjectStorage | null,
    private readonly processor: DonationImageProcessor,
    private readonly scope: MediaStorageScope | null,
  ) {}
  private async manager(userId: string, offerId: string) {
    const offer = await this.offers.getById(offerId);
    if (!offer || !(await canManageDonation(this.visibility, userId, offer)))
      throw new DonationError("DONATION_NOT_FOUND", "Donation not found");
  }
  async addExternal(userId: string, offerId: string, input: unknown) {
    await this.manager(userId, offerId);
    const parsed = donationImageExternalInputSchema.parse(input);
    return dto(await this.images.addExternal(offerId, parsed.url));
  }
  async upload(userId: string, offerId: string, contentTypeValue: string, body: Uint8Array) {
    await this.manager(userId, offerId);
    const contentType = contentTypeValue.split(";")[0]?.trim().toLowerCase() ?? "";
    if (!types.has(contentType))
      throw new DonationError("DONATION_IMAGE_TYPE_INVALID", "Photo must be JPEG, PNG or WebP");
    if (!body.byteLength || body.byteLength > DONATION_IMAGE_MAX_BYTES)
      throw new DonationError(
        "DONATION_IMAGE_SIZE_INVALID",
        "Photo must be between 1 byte and 5 MiB",
      );
    if (!this.storage || !this.scope)
      throw new DonationError(
        "DONATION_IMAGE_STORAGE_UNAVAILABLE",
        "Photo storage is not configured",
      );
    const typed = contentType as DonationImageContentType;
    const processed = await this.processor.process(body, typed);
    if (
      processed.profile !== PHOTO_STANDARD.id ||
      processed.selectedVariants?.length !== 1 ||
      processed.selectedVariants[0] !== "master" ||
      processed.variants.length !== 1 ||
      processed.variants[0]?.variant !== "master"
    )
      throw new DonationError("DONATION_IMAGE_UPLOAD_FAILED", "Donation photo processing failed");
    const imageId = randomUUID();
    const identity = {
      scope: this.scope,
      namespace: "DONATION_PHOTO" as const,
      ownerId: offerId,
      mediaId: imageId,
    };
    const [planned] = planMediaObjectKeys({
      ...identity,
      profile: PHOTO_STANDARD,
      requestedVariants: ["master"],
    });
    if (!planned)
      throw new DonationError(
        "DONATION_IMAGE_UPLOAD_FAILED",
        "Donation photo key could not be prepared",
      );
    const sortOrder = await this.images.reserveUpload(imageId, offerId, imageId, planned.objectKey);
    try {
      const written = await writeMediaVariants({ storage: this.storage, identity, processed });
      const master = written.descriptors.find((item) => item.variant === "master");
      if (!master || master.objectKey !== planned.objectKey)
        throw new Error("Master photo key mismatch");
      return dto(
        await this.images.finishUpload({
          mediaId: imageId,
          offerId,
          imageId,
          objectKey: master.objectKey,
          sortOrder,
          contentType: master.contentType as DonationImageContentType,
          sizeBytes: master.sizeBytes,
        }),
      );
    } catch {
      throw new DonationError("DONATION_IMAGE_UPLOAD_FAILED", "Donation photo upload failed");
    }
  }
  async reorder(userId: string, offerId: string, input: unknown) {
    await this.manager(userId, offerId);
    const parsed = donationImageReorderSchema.parse(input);
    return { items: (await this.images.reorder(offerId, parsed.imageIds)).map(dto) };
  }
  async remove(userId: string, offerId: string, imageId: string) {
    await this.manager(userId, offerId);
    const image = await this.images.remove(offerId, imageId);
    if (!image) throw new DonationError("DONATION_IMAGE_NOT_FOUND", "Donation photo not found");
    return { ok: true as const };
  }
  async deliveryPublic(offerId: string, imageId: string): Promise<DonationImageDelivery> {
    const offer = await this.offers.getPublic(offerId);
    if (!offer) throw new DonationError("DONATION_NOT_FOUND", "Donation not found");
    return this.delivery(offerId, imageId);
  }
  async deliveryMember(
    userId: string,
    offerId: string,
    imageId: string,
  ): Promise<DonationImageDelivery> {
    const context = await this.visibility.memberContext(userId);
    const offer =
      (await this.offers.getVisibleToMember(userId, context, offerId)) ??
      (await this.offers.getById(offerId));
    if (
      !offer ||
      (!(await canManageDonation(this.visibility, userId, offer)) &&
        offer.audienceScope !== "PUBLIC" &&
        !(
          (offer.audienceScope === "HOOMA_COMMUNITY" &&
            context.communityIds.includes(offer.audienceCommunityId ?? "")) ||
          (offer.audienceScope === "ATHLETES_COMMUNITY" &&
            context.athletesCommunityIds.includes(offer.audienceAthletesCommunityId ?? ""))
        ))
    )
      throw new DonationError("DONATION_NOT_FOUND", "Donation not found");
    return this.delivery(offerId, imageId);
  }
  private async delivery(offerId: string, imageId: string): Promise<DonationImageDelivery> {
    const image = await this.images.get(offerId, imageId);
    if (!image) throw new DonationError("DONATION_IMAGE_NOT_FOUND", "Donation photo not found");
    if (image.source === "EXTERNAL_URL") {
      if (!image.externalUrl)
        throw new DonationError("DONATION_IMAGE_UNAVAILABLE", "Donation photo unavailable");
      return { contentUrl: image.externalUrl, expiresAt: null };
    }
    if (
      !image.objectKey ||
      !this.storage ||
      !("createReadUrl" in this.storage) ||
      typeof (this.storage as ObjectStorage & ObjectStorageReadUrlSigner).createReadUrl !==
        "function"
    )
      throw new DonationError("DONATION_IMAGE_STORAGE_UNAVAILABLE", "Photo storage is unavailable");
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    return {
      contentUrl: await (this.storage as ObjectStorage & ObjectStorageReadUrlSigner).createReadUrl(
        image.objectKey,
        300,
      ),
      expiresAt: expiresAt.toISOString(),
    };
  }
}
