import type { HomeNowSources } from "./discovery.service.js";
import { homeNowListings, type ListingReaders } from "./home-now-listings.js";
import { readMemberHome, type HomeMemberReaders } from "./home-now-member.js";

export function createHomeNowSources(
  listings: ListingReaders,
  members: HomeMemberReaders,
): HomeNowSources {
  return {
    async read(now, viewer) {
      const [publicAndMemberListings, memberCore] = await Promise.all([
        Promise.allSettled(homeNowListings(listings, now, viewer).map((load) => load())),
        viewer
          ? readMemberHome(members, viewer, now)
          : Promise.resolve({ items: [], partial: false }),
      ]);
      return {
        items: [
          ...publicAndMemberListings.flatMap((result) =>
            result.status === "fulfilled" ? result.value : [],
          ),
          ...memberCore.items,
        ],
        partial:
          memberCore.partial ||
          publicAndMemberListings.some((result) => result.status === "rejected"),
      };
    },
  };
}
