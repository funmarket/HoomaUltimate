import { rideMineQuerySchema } from "@hooma/contracts/rides";
import type { RideMine, RideMineListQuery, RideMineQuery } from "@hooma/contracts/rides";
import type { RideOfferRepository, RideParticipationRepository } from "./ride-offer.repository.js";
import type { RideRequestRepository } from "./ride-request.repository.js";

function normalizeMineQuery(input: RideMineQuery): RideMineListQuery {
  return rideMineQuerySchema.parse(input);
}

/** My Rides: the actor's own Offers, Requests and Participations in one bounded read. */
export class RideMineService {
  constructor(
    private readonly offers: RideOfferRepository,
    private readonly requests: RideRequestRepository,
    private readonly participations: RideParticipationRepository,
  ) {}

  async getMyRides(actorUserId: string, input: RideMineQuery = {}): Promise<RideMine> {
    const query = normalizeMineQuery(input);
    const [offers, requests, participations] = await Promise.all([
      this.offers.listForDriver(actorUserId, query),
      this.requests.listForRequester(actorUserId, query),
      this.participations.listForPassenger(actorUserId, query),
    ]);

    return {
      offers,
      requests,
      participations,
    };
  }
}
