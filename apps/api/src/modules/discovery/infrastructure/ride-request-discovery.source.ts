import type { PublicRideRequest } from "@hooma/contracts/rides";
import type {
  DiscoveryRideRequestRecord,
  DiscoveryRideRequestSource,
} from "../application/discovery.repository.js";

/** The public Ride read Discovery consumes: Everyone-scoped, OPEN and unexpired by the Ride owner. */
export interface PublicEveryoneRideRequestReader {
  listPublicRequests(input: { readonly limit: number }): Promise<{
    readonly items: readonly PublicRideRequest[];
  }>;
}

/** Maps only public Ride summary fields into a Discovery record; no audience, requester or precise point is read. */
export class RideRequestDiscoverySource implements DiscoveryRideRequestSource {
  constructor(private readonly rides: PublicEveryoneRideRequestReader) {}

  async listEveryoneRequests(input: {
    readonly limit: number;
  }): Promise<DiscoveryRideRequestRecord[]> {
    const page = await this.rides.listPublicRequests({ limit: input.limit });
    return page.items.map((item) => ({
      kind: "RIDE_REQUEST" as const,
      id: item.id,
      destinationTitle: publicDestinationTitle(item.destination),
      pickupAreaLabel: item.pickupAreaLabel,
      passengerCount: item.passengerCount,
      createdAt: new Date(item.createdAt),
      expiresAt: new Date(item.expiresAt),
    }));
  }
}

function publicDestinationTitle(destination: PublicRideRequest["destination"]): string {
  switch (destination.type) {
    case "EVENT":
      return destination.title;
    case "PLACE":
      return destination.name;
    case "CUSTOM":
      return destination.label;
  }
}
