import {
  MediaProcessingError,
  PHOTO_STANDARD,
  processMedia,
  type ProcessedMediaResult,
} from "@hooma/media-processing";
import type { DonationImageContentType } from "@hooma/contracts/donations";
import type { DonationImageProcessor } from "../application/donation-media.service.js";
import { DonationError } from "../domain/donation-error.js";

export class MediaProcessingDonationImageProcessor implements DonationImageProcessor {
  async process(
    body: Uint8Array,
    contentType: DonationImageContentType,
  ): Promise<ProcessedMediaResult> {
    try {
      return await processMedia({
        body,
        contentType,
        profile: PHOTO_STANDARD,
        requestedVariants: ["master"],
        maxInputBytes: 5 * 1024 * 1024,
      });
    } catch (error) {
      if (!(error instanceof MediaProcessingError)) throw error;
      throw new DonationError(
        "DONATION_IMAGE_TYPE_INVALID",
        "Choose a valid JPEG, PNG or WebP photo up to 40 megapixels.",
      );
    }
  }
}
