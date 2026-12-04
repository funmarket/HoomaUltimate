import type { StadiumSubmission } from "@hooma/contracts/places";
import type { PlatformAdminAccessPort } from "../../../application/platform-admin-access.port.js";
import type { PlaceModerationDecision } from "./place.repository.js";
import type { StadiumClassificationRepository } from "./stadium-classification.repository.js";

export class StadiumClassificationService {
  constructor(
    private readonly repository: StadiumClassificationRepository,
    private readonly authorizer: Pick<PlatformAdminAccessPort, "requirePlatformAdmin">,
  ) {}

  async searchPlaces(userId: string, query: string) {
    await this.authorizer.requirePlatformAdmin(userId);
    return { items: await this.repository.searchPlaces(query) };
  }

  async reviewQueue(userId: string) {
    await this.authorizer.requirePlatformAdmin(userId);
    return { items: await this.repository.reviewItems() };
  }

  async submit(userId: string, input: StadiumSubmission) {
    await this.authorizer.requirePlatformAdmin(userId);
    return this.repository.submit(userId, input);
  }

  async review(userId: string, reviewId: string, input: PlaceModerationDecision) {
    await this.authorizer.requirePlatformAdmin(userId);
    return this.repository.review(userId, reviewId, input);
  }
}
