import type { RideMine, RideRequestForOwner } from "@hooma/contracts/rides";

export type MineCollection = keyof RideMine | "responses";
/** The five sections of My Rides; Active Rides is the first and the one the page opens on. */
export type MineSection = "active" | MineCollection;

export const MINE_SECTIONS: readonly { readonly key: MineSection; readonly label: string }[] = [
  { key: "active", label: "Active Rides" },
  { key: "offers", label: "My Offers" },
  { key: "requests", label: "My Requests" },
  { key: "responses", label: "My Responses" },
  { key: "participations", label: "My Trips" },
];

/** A partially loaded collection is never shown as a complete total. */
export function rideMineCountLabel(count: number, more: boolean): string {
  return more ? `${count}+` : String(count);
}

export function rideContextLabel(context: "MATCHDAY" | "GENERAL"): string {
  return context === "MATCHDAY" ? "Matchday" : "Anywhere";
}

export function requestAudienceLabel(request: RideRequestForOwner): string {
  if (request.audience.scope === "GLOBAL") return "Everyone";
  if (request.audience.scope === "DRIVER")
    return request.audience.driver?.displayName ?? "One driver";
  if (request.audience.communities.length === 1) {
    return request.audience.communities[0]?.name ?? "One HOOMA";
  }
  return `${request.audience.communities.length} HOOMAs`;
}

export function canEditOffer(offer: RideMine["offers"]["items"][number]): boolean {
  return ["OPEN", "FULL"].includes(offer.status) && Date.parse(offer.departureAt) > Date.now();
}

export function canEditRequest(request: RideRequestForOwner, now = Date.now()): boolean {
  return request.status === "OPEN" && Date.parse(request.expiresAt) > now;
}

/** "EXPIRED" as the page writes it: "Expired". */
export function statusLabel(status: string): string {
  return status.charAt(0) + status.slice(1).toLowerCase();
}

export type StatusTone = "good" | "wait" | "past";

export function statusTone(status: string): StatusTone {
  if (["OPEN", "ACCEPTED", "MATCHED", "DEPARTED"].includes(status)) return "good";
  return ["FULL", "REQUESTED", "OFFERED"].includes(status) ? "wait" : "past";
}

export function seatsLabel(count: number): string {
  return `${count} seat${count === 1 ? "" : "s"}`;
}
