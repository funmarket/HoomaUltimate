import type {
  RideDriverCardContext,
  RideDriverDisplaySlot,
  RideDriverProfileCard,
  RideDriverReportInput,
} from "@hooma/contracts/rides";
import type {
  UserPresentationReader,
  UsernameReader,
} from "../../../identity/application/user-presentation.reader.js";
import type { PlatformAdminService } from "../../../platform-admin/application/platform-admin.service.js";
import type { RideDriverProfileService } from "./ride-driver-profile.service.js";
import type {
  RideDriverCardContent,
  RideDriverCardRepository,
} from "./ride-driver-card.repository.js";
import { isVerifiedDriver } from "../domain/verified-driver.js";
import { RideError } from "../../shared/domain/ride-error.js";

export class RideDriverCardService {
  constructor(
    private readonly repository: RideDriverCardRepository,
    private readonly profile: RideDriverProfileService,
    private readonly presentations: UserPresentationReader,
    private readonly admins: PlatformAdminService,
    private readonly members: UsernameReader,
    private readonly phones: {
      phonesOf(userIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
    },
  ) {}

  async card(viewerUserId: string, context: RideDriverCardContext) {
    const record = await this.repository.authorizedCard(viewerUserId, context);
    if (!record) throw new RideError("RIDE_DRIVER_CARD_NOT_FOUND", "Driver Card is unavailable");
    const contextId =
      context.kind === "OFFER_PARTICIPATION" ? context.participationId : context.responseId;
    return {
      ...(await this.present(
        record,
        `/api/v1/rides/driver-card/${context.kind}/${contextId}/photos`,
      )),
      canWhistle: record.canWhistle,
      hasReported: record.hasReported,
      canReport: record.completedCommitment,
    };
  }

  /**
   * The Driver Card on a member's own page. Signed-in members see all of it; a signed-out visitor sees
   * no plate and only photos HOOMA approved, because the driver's own front photo shows the plate.
   */
  async profileCard(viewerUserId: string | null, username: string): Promise<RideDriverProfileCard> {
    const record = await this.shownOnProfile(viewerUserId, username);
    if (!record) return { card: null };
    const api = viewerUserId === null ? "/api/public/v1" : "/api/v1";
    return {
      card: {
        ...(await this.present(
          record,
          `${api}/rides/drivers/${encodeURIComponent(username)}/card/photos`,
        )),
        canWhistle: false,
        hasReported: false,
        canReport: false,
      },
    };
  }

  profilePhoto(viewerUserId: string | null, username: string, slot: RideDriverDisplaySlot) {
    return this.readPhoto(slot, () => this.shownOnProfile(viewerUserId, username));
  }

  /** The driver a member may ask for a trip: one whose Driver Card is on their page. */
  async findTripDriver(username: string): Promise<string | null> {
    return (await this.shownOnProfile(null, username))?.driverUserId ?? null;
  }

  photo(viewerUserId: string, context: RideDriverCardContext, slot: RideDriverDisplaySlot) {
    return this.readPhoto(slot, () => this.repository.authorizedCard(viewerUserId, context));
  }

  private async shownOnProfile(viewerUserId: string | null, username: string) {
    const member = await this.members.findByUsername(username);
    const record = member ? await this.repository.profileCard(member.userId) : null;
    if (!record || viewerUserId !== null) return record;
    return {
      ...record,
      registrationPlate: null,
      displayPhotos: record.displayPhotos.filter((photo) => photo.approved),
    };
  }

  private async present(record: RideDriverCardContent, photosPath: string) {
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
        url: `${photosPath}/${slot}`,
      })),
      statistics: { ...statistics, safetyConfirmedRides: null },
    };
  }

  /** Reads a photo of a card the viewer may see, and checks again that they still may once it is read. */
  private async readPhoto(
    slot: RideDriverDisplaySlot,
    authorize: () => Promise<RideDriverCardContent | null>,
  ) {
    const unavailable = () =>
      new RideError("RIDE_DRIVER_CARD_PHOTO_NOT_FOUND", "Driver Card photo is unavailable");
    const record = await authorize();
    const photo = record?.displayPhotos.find((candidate) => candidate.slot === slot);
    if (!record || !photo) throw unavailable();
    const stored = photo.approved
      ? await this.profile.approvedDisplayPhoto(record.driverUserId, slot, "card", photo.mediaId)
      : await this.profile.cardRegistrationPhoto(record.driverUserId, slot, photo.mediaId);
    const current = await authorize();
    if (
      current?.driverUserId !== record.driverUserId ||
      !current.displayPhotos.some(
        (candidate) => candidate.slot === slot && candidate.mediaId === photo.mediaId,
      )
    ) {
      throw unavailable();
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
