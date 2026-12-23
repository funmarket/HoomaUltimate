import type { DiscoveryNowItem } from "@hooma/contracts/discovery";
import type { PublicRideOffer } from "@hooma/contracts/rides";
import type { DonationService } from "../../donations/application/donation.service.js";
import type { FundraisingService } from "../../fundraising/application/fundraising.service.js";
import type { GearUpProductService } from "../../gear-up/application/gear-up-product.service.js";
import type { PlaceService } from "../../places/application/place.service.js";
import type { RequestService } from "../../requests/application/request.service.js";
import type { RideService } from "../../rides/application/ride.service.js";
import {
  HOME_NOW_SOURCE_LIMIT,
  homeNowArea,
  homeNowCard,
  homeRideOfferCover,
  liveUntil,
  publicPlacePoint,
} from "./home-now-card.js";

type ListingReaders = {
  requests: Pick<RequestService, "listPublic" | "listForMember">;
  gearUp: Pick<GearUpProductService, "listPublic">;
  donations: Pick<DonationService, "listPublic" | "listForMember">;
  fundMe: Pick<FundraisingService, "listPublic" | "listForMember">;
  places: Pick<PlaceService, "listHomePlaces">;
  rides: Pick<RideService, "listPublicOffers" | "listPublicRequests">;
};

const id = encodeURIComponent;
const limit = HOME_NOW_SOURCE_LIMIT;

function mediaPath(segment: string, memberOnly: boolean): string {
  return `/api/${memberOnly ? "v1" : "public/v1"}/${segment}`;
}

export function rideDestinationTitle(destination: PublicRideOffer["destination"]): string {
  return destination.type === "EVENT"
    ? destination.title
    : destination.type === "PLACE"
      ? destination.name
      : destination.label;
}

/** Reuses the audience and publication rules of the list/detail owner; skips full/expired cards. */
export function homeNowListings(readers: ListingReaders, now: Date, viewer?: string) {
  const query = { limit, discoveryAt: now };
  return [
    async () => {
      const page = viewer
        ? await readers.requests.listForMember(viewer, query)
        : await readers.requests.listPublic(query);
      return page.items
        .filter(
          (item) =>
            (item.status === "OPEN" || item.status === "IN_PROGRESS") &&
            liveUntil(item.expiresAt, now),
        )
        .map((item) =>
          homeNowCard({
            sourceDomain: "REQUESTS",
            activityType: "HELP_REQUEST",
            sourceId: item.id,
            title: item.title,
            href: `/requests/${id(item.id)}`,
            context: homeNowArea(item),
            startsAt: item.neededByAt && liveUntil(item.neededByAt, now) ? item.neededByAt : null,
            occurredAt: item.createdAt,
            ...(item.expiresAt ? { displayUntil: item.expiresAt } : {}),
            ...(item.image
              ? {
                  coverDeliveryPath: mediaPath(
                    `requests/${id(item.id)}/image/delivery`,
                    item.audienceScope !== "PUBLIC",
                  ),
                }
              : {}),
            ...(item.quantityNeeded == null
              ? {}
              : { fact: { kind: "QUANTITY", count: item.quantityNeeded } }),
          }),
        );
    },
    async () => {
      const page = await readers.gearUp.listPublic({ limit });
      return page.items.map((item) =>
        homeNowCard({
          sourceDomain: "GEAR_UP",
          activityType: "GEAR_UP_PRODUCT",
          sourceId: item.id,
          title: item.title,
          href: `/athletes/gear-up/products/${id(item.id)}`,
          occurredAt: item.createdAt,
          context: homeNowArea(item.shop),
          publicVenue: { name: item.shop.name, point: publicPlacePoint(item.shop), coverUrl: null },
          ...(item.coverImageId
            ? {
                coverDeliveryPath: mediaPath(
                  `gear-up/products/${id(item.id)}/images/${id(item.coverImageId)}/delivery`,
                  false,
                ),
              }
            : {}),
        }),
      );
    },
    async () => {
      const page = viewer
        ? await readers.donations.listForMember(viewer, query)
        : await readers.donations.listPublic(query);
      return page.items
        .filter(
          (item) =>
            item.status === "OPEN" && item.availableQuantity > 0 && liveUntil(item.expiresAt, now),
        )
        .map((item) =>
          homeNowCard({
            sourceDomain: "DONATIONS",
            activityType: "DONATION_OFFER",
            sourceId: item.id,
            href: `/requests/donations/${id(item.id)}`,
            title: item.title,
            occurredAt: item.createdAt,
            ...(item.expiresAt ? { displayUntil: item.expiresAt } : {}),
            context: homeNowArea(item),
            ...(item.images[0]
              ? {
                  coverDeliveryPath: mediaPath(
                    `donations/${id(item.id)}/images/${id(item.images[0].id)}/delivery`,
                    item.audienceScope !== "PUBLIC",
                  ),
                }
              : {}),
            fact: { kind: "QUANTITY", count: item.availableQuantity },
          }),
        );
    },
    async () => {
      const page = viewer
        ? await readers.fundMe.listForMember(viewer, query)
        : await readers.fundMe.listPublic(query);
      return page.items
        .filter((item) => item.status === "ACTIVE" && liveUntil(item.deadline, now))
        .map((item) =>
          homeNowCard({
            sourceDomain: "FUNDME",
            activityType: "FUNDRAISER",
            sourceId: item.id,
            href: `/requests/fundme/${id(item.id)}`,
            title: item.title,
            occurredAt: item.createdAt,
            ...(item.deadline ? { displayUntil: item.deadline } : {}),
            ...(item.cover
              ? {
                  coverDeliveryPath: mediaPath(
                    `fundraising/${id(item.id)}/cover/delivery`,
                    item.audienceScope !== "PUBLIC",
                  ),
                }
              : {}),
          }),
        );
    },
    async () => {
      return (await readers.places.listHomePlaces(limit)).map(({ place, listedAt }) =>
        homeNowCard({
          sourceDomain: "PLACES",
          activityType: "PLACE_LISTING",
          sourceId: place.id,
          title: place.name,
          href: `/places/${id(place.id)}`,
          occurredAt: listedAt.toISOString(),
          publicVenue: {
            name: place.name,
            coverUrl: place.imageUrl,
            point: publicPlacePoint(place),
          },
          context: homeNowArea(place),
        }),
      );
    },
    async () => {
      const { items } = await readers.rides.listPublicOffers({ limit });
      return items
        .filter(
          (offer) =>
            offer.status === "OPEN" &&
            offer.availableSeats > 0 &&
            liveUntil(offer.departureAt, now),
        )
        .map((offer) =>
          homeNowCard({
            sourceDomain: "RIDES",
            activityType: "RIDE_OFFERED",
            sourceId: offer.id,
            href: `/rides/offers/${id(offer.id)}`,
            title: rideDestinationTitle(offer.destination),
            startsAt: offer.departureAt,
            displayUntil: offer.departureAt,
            context: { ...homeNowArea(), houma: offer.originAreaLabel },
            ...homeRideOfferCover(offer.id, offer.hasVehiclePhoto),
            fact: { kind: "SEATS", count: offer.availableSeats },
          }),
        );
    },
    async () => {
      const { items } = await readers.rides.listPublicRequests({ limit });
      return items
        .filter((request) => request.status === "OPEN" && liveUntil(request.expiresAt, now))
        .map((request) =>
          homeNowCard({
            sourceDomain: "RIDES",
            activityType: "RIDE_NEEDED",
            sourceId: request.id,
            href: `/rides/requests/${id(request.id)}`,
            title: rideDestinationTitle(request.destination),
            startsAt: request.desiredDepartureAt,
            displayUntil: request.expiresAt,
            context: { ...homeNowArea(), houma: request.pickupAreaLabel },
            fact: { kind: "PASSENGERS", count: request.passengerCount },
          }),
        );
    },
  ] satisfies (() => Promise<DiscoveryNowItem[]>)[];
}

export type { ListingReaders };
