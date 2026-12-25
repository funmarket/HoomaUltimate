import { RideError } from "../../shared/domain/ride-error.js";

export type RideContactRole = "DRIVER" | "PASSENGER";

export type RideOfferContactState = {
  readonly driverUserId: string;
  readonly status: string;
  readonly departureAt: Date;
  readonly showPhone: boolean;
  readonly passengers: readonly { readonly userId: string; readonly shared: boolean }[];
};

export type RideRequestContactState = {
  readonly requesterUserId: string;
  readonly status: string;
  readonly desiredDepartureAt: Date;
  /** The selected driver, when the owner has accepted one. */
  readonly match: { readonly driverUserId: string; readonly shared: boolean } | null;
};

export interface RideContactRepository {
  getOffer(rideOfferId: string): Promise<RideOfferContactState | null>;
  getRequest(rideRequestId: string): Promise<RideRequestContactState | null>;
  setOfferShowPhone(rideOfferId: string, driverUserId: string, show: boolean): Promise<boolean>;
  setOfferPassengerShare(
    rideOfferId: string,
    passengerUserId: string,
    at: Date | null,
  ): Promise<boolean>;
  setRequestPassengerShare(
    rideRequestId: string,
    requesterUserId: string,
    at: Date | null,
  ): Promise<boolean>;
}

export interface RideContactPeople {
  phonesOf(userIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
  findByUserIds(
    userIds: readonly string[],
  ): Promise<readonly { readonly userId: string; readonly displayName: string }[]>;
}

/** Numbers stop being shown this long after departure. */
const CONTACT_GRACE_MS = 24 * 60 * 60_000;

/**
 * Who may see whose number on a Ride. An accepted passenger sees the driver's. The driver sees a
 * passenger's only after that passenger chose to share it. Cancelled and long-past rides show none.
 */
export class RideContactService {
  constructor(
    private readonly rides: RideContactRepository,
    private readonly people: RideContactPeople,
  ) {}

  async requireDriverPhone(driverUserId: string): Promise<void> {
    if ((await this.people.phonesOf([driverUserId])).has(driverUserId)) return;
    throw new RideError(
      "RIDE_DRIVER_PHONE_REQUIRED",
      "Verify your WhatsApp number before driving on HOOMA Ride",
    );
  }

  async forOffer(viewerUserId: string, rideOfferId: string, now = new Date()) {
    const offer = await this.rides.getOffer(rideOfferId);
    const none = { viewer: null, sharing: false, contacts: [] };
    if (!offer) return none;
    const live =
      !["CANCELLED", "EXPIRED"].includes(offer.status) &&
      now.getTime() < offer.departureAt.getTime() + CONTACT_GRACE_MS;

    if (offer.driverUserId === viewerUserId) {
      const sharing = offer.passengers.filter((item) => item.shared).map((item) => item.userId);
      return {
        viewer: "DRIVER" as const,
        sharing: offer.showPhone,
        contacts: live ? await this.contacts(sharing, "PASSENGER") : [],
      };
    }
    const mine = offer.passengers.find((item) => item.userId === viewerUserId);
    if (mine) {
      return {
        viewer: "PASSENGER" as const,
        sharing: mine.shared,
        contacts: live ? await this.contacts([offer.driverUserId], "DRIVER") : [],
      };
    }
    const open =
      offer.showPhone && ["OPEN", "FULL"].includes(offer.status) && offer.departureAt > now;
    return { ...none, contacts: open ? await this.contacts([offer.driverUserId], "DRIVER") : [] };
  }

  async forRequest(viewerUserId: string, rideRequestId: string, now = new Date()) {
    const request = await this.rides.getRequest(rideRequestId);
    const none = { viewer: null, sharing: false, contacts: [] };
    if (!request?.match) return none;
    const { match, requesterUserId } = request;
    const live =
      !["CANCELLED", "EXPIRED"].includes(request.status) &&
      now.getTime() < request.desiredDepartureAt.getTime() + CONTACT_GRACE_MS;

    if (viewerUserId === requesterUserId) {
      return {
        viewer: "PASSENGER" as const,
        sharing: match.shared,
        contacts: live ? await this.contacts([match.driverUserId], "DRIVER") : [],
      };
    }
    if (viewerUserId !== match.driverUserId) return none;
    return {
      viewer: "DRIVER" as const,
      sharing: false,
      contacts: live && match.shared ? await this.contacts([requesterUserId], "PASSENGER") : [],
    };
  }

  async showOfferPhone(driverUserId: string, rideOfferId: string, show: boolean) {
    if (show) await this.requirePhone(driverUserId);
    this.requireChanged(await this.rides.setOfferShowPhone(rideOfferId, driverUserId, show));
  }

  async shareOnOffer(passengerUserId: string, rideOfferId: string, share: boolean) {
    if (share) await this.requirePhone(passengerUserId);
    const at = share ? new Date() : null;
    this.requireChanged(await this.rides.setOfferPassengerShare(rideOfferId, passengerUserId, at));
  }

  async shareOnRequest(requesterUserId: string, rideRequestId: string, share: boolean) {
    if (share) await this.requirePhone(requesterUserId);
    const at = share ? new Date() : null;
    this.requireChanged(
      await this.rides.setRequestPassengerShare(rideRequestId, requesterUserId, at),
    );
  }

  private async requirePhone(userId: string): Promise<void> {
    if ((await this.people.phonesOf([userId])).has(userId)) return;
    throw new RideError("RIDE_PHONE_NOT_VERIFIED", "Verify your WhatsApp number first");
  }

  private requireChanged(changed: boolean): void {
    if (changed) return;
    throw new RideError(
      "RIDE_PHONE_SHARE_FORBIDDEN",
      "Your number can be shared only on your own accepted or published Ride",
    );
  }

  private async contacts(userIds: readonly string[], role: RideContactRole) {
    if (!userIds.length) return [];
    const [phones, people] = await Promise.all([
      this.people.phonesOf(userIds),
      this.people.findByUserIds(userIds),
    ]);
    const names = new Map(people.map((person) => [person.userId, person.displayName]));
    return userIds.flatMap((userId) => {
      const phone = phones.get(userId);
      return phone ? [{ role, name: names.get(userId) ?? "", phone }] : [];
    });
  }
}
