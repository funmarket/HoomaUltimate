import type { DonationImageRecord } from "./donation.repository.js";
export interface DonationImageRepository {
  reserveUpload(
    mediaId: string,
    offerId: string,
    imageId: string,
    objectKey: string,
  ): Promise<number>;
  finishUpload(input: {
    mediaId: string;
    offerId: string;
    imageId: string;
    objectKey: string;
    sortOrder: number;
    contentType: "image/jpeg" | "image/png" | "image/webp";
    sizeBytes: number;
  }): Promise<DonationImageRecord>;
  addExternal(offerId: string, url: string): Promise<DonationImageRecord>;
  get(offerId: string, imageId: string): Promise<DonationImageRecord | null>;
  list(offerId: string): Promise<readonly DonationImageRecord[]>;
  reorder(offerId: string, imageIds: readonly string[]): Promise<readonly DonationImageRecord[]>;
  remove(offerId: string, imageId: string): Promise<DonationImageRecord | null>;
}
