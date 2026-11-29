import {
  MediaProcessingError,
  PHOTO_STANDARD,
  processMedia,
  type ProcessedMediaResult,
} from "@hooma/media-processing";
import type { FundraiserCoverContentType } from "@hooma/contracts/fundraising";
import type { FundraiserCoverProcessor } from "../application/fundraising-media.service.js";
import { FundraisingError } from "../domain/fundraising-error.js";

export class MediaProcessingFundraiserCoverProcessor implements FundraiserCoverProcessor {
  async process(
    body: Uint8Array,
    contentType: FundraiserCoverContentType,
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
      throw new FundraisingError(
        "FUNDRAISER_COVER_TYPE_INVALID",
        "Choose a valid JPEG, PNG or WebP image up to 40 megapixels",
      );
    }
  }
}
