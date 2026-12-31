import type { PlaceSubmissionOrigin } from "@hooma/contracts/places";
import { AppError } from "../../../http/errors/app-error.js";
import type { PitchRepository } from "./pitch.repository.js";

export class ApprovedPitchReader {
  constructor(private readonly repository: PitchRepository) {}

  listApproved(submissionOrigin?: PlaceSubmissionOrigin) {
    return this.repository.listApproved(submissionOrigin);
  }

  /** Narrow eligibility read for other domains: which of these Places are approved pitches. */
  async filterApprovedPitchPlaceIds(placeIds: readonly string[]): Promise<ReadonlySet<string>> {
    return new Set(await this.repository.filterApprovedPlaceIds(placeIds));
  }

  async getApproved(placeId: string) {
    const pitch = await this.repository.getApprovedByPlace(placeId);
    if (!pitch) throw new AppError(404, "PITCH_NOT_FOUND", "Approved Pitch not found");
    return pitch;
  }
}
