import type { RideV2Actor } from "@hooma/contracts/ride-products";

export function rideProductDetailHref(actor: RideV2Actor, id: string) {
  return `/rides/${actor === "OFFER" ? "offers" : "requests"}/${encodeURIComponent(id)}?version=v2`;
}

export function rideProductEditHref(actor: RideV2Actor, id: string) {
  return `/rides/${actor === "OFFER" ? "offers" : "requests"}/${encodeURIComponent(id)}/edit?version=v2`;
}
