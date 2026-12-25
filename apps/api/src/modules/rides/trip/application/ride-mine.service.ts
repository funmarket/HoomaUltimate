import { rideMineQuerySchema } from "@hooma/contracts/rides";
import type { RideMine, RideMineListQuery, RideMineQuery } from "@hooma/contracts/rides";
import type { RideParticipationRepository } from "../../matching/application/ride-participation.repository.js";
import type { RideOfferRepository } from "../../offers/application/ride-offer.repository.js";
import type { RideRequestRepository } from "../../requests/application/ride-request.repository.js";

function normalizeMineQuery(input: RideMineQuery): RideMineListQuery {
  return rideMineQuerySchema.parse(input);
}

/** My Rides: the actor's own Offers, Requests and Participations in one bounded read. */
export class RideMineService {
  constructor(
    private readonly offers: Pick<RideOfferRepository, "listForDriver">,
    private readonly requests: Pick<RideRequestRepository, "listForRequester">,
    private readonly participations: Pick<RideParticipationRepository, "listForPassenger">,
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
