import type {
  RideDriverCardContext,
  RideDriverDisplaySlot,
  RideDriverReportInput,
} from "@hooma/contracts/rides";
import type { UserPresentationReader } from "../../../identity/application/user-presentation.reader.js";
import type { PlatformAdminService } from "../../../platform-admin/application/platform-admin.service.js";
import type { RideDriverProfileService } from "./ride-driver-profile.service.js";
import type { RideDriverCardRepository } from "./ride-driver-card.repository.js";
import { isVerifiedDriver } from "../domain/verified-driver.js";
import { RideError } from "../../shared/domain/ride-error.js";

export class RideDriverCardService {
  constructor(
    private readonly repository: RideDriverCardRepository,
    private readonly profile: RideDriverProfileService,
    private readonly presentations: UserPresentationReader,
    private readonly admins: PlatformAdminService,
    private readonly phones: {
      phonesOf(userIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
    },
  ) {}

  async card(viewerUserId: string, context: RideDriverCardContext) {
    const record = await this.repository.authorizedCard(viewerUserId, context);
    if (!record) throw new RideError("RIDE_DRIVER_CARD_NOT_FOUND", "Driver Card is unavailable");
    const [identity, statistics, phones] = await Promise.all([
      this.presentations.findByUserIds([record.driverUserId]),
      record.displayPolicyAccepted
        ? this.repository.statistics(record.driverUserId)
        : Promise.resolve({
            completedRides: null,
            confirmedReturningPassengers: null,
            completionRate: null,
          }),
      this.phones.phonesOf([record.driverUserId]),
    ]);
    const person = identity[0];
    if (!person) throw new RideError("RIDE_DRIVER_CARD_NOT_FOUND", "Driver Card is unavailable");
    return {
      driver: { displayName: person.displayName, username: person.username },
      verifiedDriver: isVerifiedDriver({
        ...record,
        displayPhotos: record.displayPhotos.filter((photo) => photo.approved),
        phoneConfirmed: phones.has(record.driverUserId),
      }),
      registrationComplete: record.displayPolicyAccepted ? record.registrationComplete : null,
      displayPolicyAccepted: record.displayPolicyAccepted,
      vehicle: record.vehicle,
      registrationPlate: record.registrationPlate,
      displayPhotos: record.displayPhotos.map(({ slot }) => ({
        slot,
        url: `/api/v1/rides/driver-card/${context.kind}/${context.kind === "OFFER_PARTICIPATION" ? context.participationId : context.responseId}/photos/${slot}`,
      })),
      canWhistle: record.canWhistle,
      statistics: {
        ...statistics,
        safetyConfirmedRides: null,
      },
      hasReported: record.hasReported,
      canReport: record.completedCommitment,
    };
  }

  async photo(viewerUserId: string, context: RideDriverCardContext, slot: RideDriverDisplaySlot) {
    const record = await this.repository.authorizedCard(viewerUserId, context);
    const photo = record?.displayPhotos.find((candidate) => candidate.slot === slot);
    if (!record || !photo) {
      throw new RideError("RIDE_DRIVER_CARD_PHOTO_NOT_FOUND", "Driver Card photo is unavailable");
    }
    const stored = photo.approved
      ? await this.profile.approvedDisplayPhoto(record.driverUserId, slot, "card", photo.mediaId)
      : await this.profile.cardRegistrationPhoto(record.driverUserId, slot, photo.mediaId);
    const current = await this.repository.authorizedCard(viewerUserId, context);
    if (
      current?.driverUserId !== record.driverUserId ||
      !current.displayPhotos.some(
        (candidate) => candidate.slot === slot && candidate.mediaId === photo.mediaId,
      )
    ) {
      throw new RideError("RIDE_DRIVER_CARD_PHOTO_NOT_FOUND", "Driver Card photo is unavailable");
    }
    return stored;
  }

  async report(viewerUserId: string, context: RideDriverCardContext, input: RideDriverReportInput) {
    const status = await this.repository.submitReport({
      reporterUserId: viewerUserId,
      context,
      ...input,
    });
    if (!status)
      throw new RideError(
        "RIDE_DRIVER_REPORT_FORBIDDEN",
        "A completed Ride commitment is required",
      );
    return { status };
  }

  async adminReports(adminUserId: string, cursor: string | null, limit: number) {
    await this.admins.requirePlatformAdmin(adminUserId);
    const page = await this.repository.listPendingReports(cursor, Math.min(Math.max(limit, 1), 50));
    const ids = page.items.flatMap((item) => [item.reporterUserId, item.driverUserId]);
    const people = await this.presentations.findByUserIds(ids);
    const byId = new Map(people.map((person) => [person.userId, person]));
    return {
      items: page.items.map(({ reporterUserId, driverUserId, ...item }) => ({
        ...item,
        createdAt: item.createdAt.toISOString(),
        reporter: byId.get(reporterUserId)
          ? {
              displayName: byId.get(reporterUserId)!.displayName,
              username: byId.get(reporterUserId)!.username,
            }
          : { displayName: "HOOMA member", username: "member" },
        driver: byId.get(driverUserId)
          ? {
              displayName: byId.get(driverUserId)!.displayName,
              username: byId.get(driverUserId)!.username,
            }
          : { displayName: "HOOMA driver", username: "driver" },
      })),
      nextCursor: page.nextCursor,
    };
  }

  async reviewReport(adminUserId: string, reportId: string) {
    await this.admins.requirePlatformAdmin(adminUserId);
    const updated = await this.repository.markReportReviewed({
      reviewerUserId: adminUserId,
      reportId,
    });
    if (!updated) throw new RideError("RIDE_DRIVER_REPORT_NOT_FOUND", "Pending report not found");
    return { status: "REVIEWED" as const };
  }

  async displayReviewQueue(adminUserId: string, cursor: string | null, limit: number) {
    await this.admins.requirePlatformAdmin(adminUserId);
    const page = await this.repository.listDisplayReviewQueue(
      cursor,
      Math.min(Math.max(limit, 1), 50),
    );
    return page;
  }

  async approveDisplayPhoto(
    adminUserId: string,
    userId: string,
    slot: RideDriverDisplaySlot,
    reviewRevision: string,
    input: { contentType: string; body: Uint8Array },
  ) {
    await this.admins.requirePlatformAdmin(adminUserId);
    return this.profile.uploadApprovedDisplayPhoto(
      adminUserId,
      userId,
      slot,
      reviewRevision,
      input,
    );
  }
}
