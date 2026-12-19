import type {
  RideMine,
  RideParticipationForPassenger,
  RideRequestForOwner,
} from "@hooma/contracts/rides";
import { RideCompensationBadge } from "./RideCompensationBadge";
import { RideHistoryIcon } from "./RideIcons";
import { destinationLabel, formatRideTime, isDriverSelectionRequest } from "./ride-view-model";
import { RideMineResponseCard } from "./RideRequestResponses";
import { RideDriverCardButton } from "./RideDriverCardButton";

function rideContextLabel(context: "MATCHDAY" | "GENERAL"): string {
  return context === "MATCHDAY" ? "Matchday" : "Anywhere";
}

function requestAudienceLabel(request: RideRequestForOwner): string {
  if (request.audience.scope === "GLOBAL") return "Everyone";
  if (request.audience.communities.length === 1) {
    return request.audience.communities[0]?.name ?? "One HOOMA";
  }
  return `${request.audience.communities.length} HOOMAs`;
}

function canEditOffer(offer: RideMine["offers"]["items"][number]): boolean {
  return ["OPEN", "FULL"].includes(offer.status) && Date.parse(offer.departureAt) > Date.now();
}

function canEditRequest(request: RideRequestForOwner, now = Date.now()): boolean {
  return request.status === "OPEN" && Date.parse(request.expiresAt) > now;
}

/** The member's own Rides belong to one account: a different identity gets a fresh page, never the old history. */
import type { RideMineDraft } from "./use-ride-mine";

export function RideMineOffersPanel({ draft }: { readonly draft: RideMineDraft }) {
  const { mine, refreshing, loadingCollection, loadMore } = draft;
  return (
    <>
      <div className="ride-recent-list">
        {mine.offers.items.map((offer) => (
          <article className="ride-recent-card ride-recent-card--owned" key={offer.id}>
            <span className="ride-recent-card__avatar" aria-hidden="true">
              <RideHistoryIcon />
            </span>
            <span className="ride-recent-card__body">
              <strong>{destinationLabel(offer.destination)}</strong>
              <span>
                {rideContextLabel(offer.context)} · {offer.status} ·{" "}
                {formatRideTime(offer.departureAt)}
              </span>
              <span>
                {offer.availableSeats}/{offer.totalSeats} seats open from {offer.originAreaLabel}
              </span>
              <span className="ride-recent-card__meta">
                <RideCompensationBadge terms={offer.compensationTerms} />
                <span>{offer.participationCount} passenger updates</span>
              </span>
              <span className="ride-recent-card__actions">
                <a className="ride-link" href={`/rides/offers/${offer.id}`}>
                  Manage offer
                </a>
                {canEditOffer(offer) ? (
                  <a className="ride-link" href={`/rides/offers/${offer.id}/edit`}>
                    Edit offer
                  </a>
                ) : (
                  <span className="muted">Read-only</span>
                )}
              </span>
            </span>
          </article>
        ))}
      </div>
      <RideMineEmpty show={!mine.offers.items.length} label="No Ride offers yet." />
      <RideMineMore
        collection="offers"
        nextCursor={mine.offers.nextCursor}
        loading={loadingCollection === "offers" || refreshing}
        onLoad={() => void loadMore("offers")}
      />
    </>
  );
}

export function RideMineRequestsPanel({ draft }: { readonly draft: RideMineDraft }) {
  const {
    mine,
    busyRequestId,
    refreshing,
    loadingCollection,
    clock,
    loadMore,
    updateRequestLifecycle,
    visibleRequests,
    activeRides,
  } = draft;
  return (
    <>
      <div className="ride-recent-list">
        {visibleRequests.map((request) => (
          <article className="ride-recent-card ride-recent-card--request" key={request.id}>
            <span className="ride-recent-card__avatar" aria-hidden="true">
              <RideHistoryIcon />
            </span>
            <span className="ride-recent-card__body">
              <strong>{destinationLabel(request.destination)}</strong>
              <span>
                {rideContextLabel(request.context)} ·{" "}
                {request.status === "MATCHED" && isDriverSelectionRequest(request)
                  ? "ACTIVE RIDE"
                  : request.status}{" "}
                · {formatRideTime(request.desiredDepartureAt)}
              </span>
              <span>
                {request.passengerCount} passenger
                {request.passengerCount === 1 ? "" : "s"} from {request.pickupAreaLabel}
              </span>
              <span>Shared with: {requestAudienceLabel(request)}</span>
              <span className="ride-recent-card__meta">
                <RideCompensationBadge terms={request.compensationTerms} mode="request" />
              </span>
              <span className="ride-recent-card__actions">
                <a className="ride-link" href={`/rides/requests/${encodeURIComponent(request.id)}`}>
                  View request
                </a>
                {canEditRequest(request, clock) ? (
                  <>
                    <a className="ride-link" href={`/rides/requests/${request.id}/edit`}>
                      Edit request
                    </a>
                    {isDriverSelectionRequest(request) ? null : (
                      <button
                        className="ride-link"
                        type="button"
                        disabled={busyRequestId === request.id}
                        onClick={() => void updateRequestLifecycle(request.id, "match")}
                      >
                        Mark as matched
                      </button>
                    )}
                    <button
                      className="ride-link"
                      type="button"
                      disabled={busyRequestId === request.id}
                      onClick={() => void updateRequestLifecycle(request.id, "cancel")}
                    >
                      Cancel request
                    </button>
                    <button
                      className="ride-link"
                      type="button"
                      disabled={busyRequestId === request.id}
                      onClick={() => void updateRequestLifecycle(request.id, "complete")}
                    >
                      Mark fulfilled
                    </button>
                  </>
                ) : request.status === "MATCHED" &&
                  (Date.parse(request.expiresAt) > clock || isDriverSelectionRequest(request)) ? (
                  <>
                    <button
                      className="ride-link"
                      type="button"
                      disabled={busyRequestId === request.id}
                      onClick={() => void updateRequestLifecycle(request.id, "cancel")}
                    >
                      Cancel request
                    </button>
                    <button
                      className="ride-link"
                      type="button"
                      disabled={busyRequestId === request.id}
                      onClick={() => void updateRequestLifecycle(request.id, "complete")}
                    >
                      Mark fulfilled
                    </button>
                  </>
                ) : (
                  <span className="muted">Read-only</span>
                )}
              </span>
            </span>
          </article>
        ))}
      </div>
      <RideMineEmpty
        show={!visibleRequests.length}
        label={
          activeRides.some((ride) => ride.role === "PASSENGER")
            ? "Your active Ride is shown above."
            : "No Ride requests yet."
        }
      />
      <RideMineMore
        collection="requests"
        nextCursor={mine.requests.nextCursor}
        loading={loadingCollection === "requests" || refreshing}
        onLoad={() => void loadMore("requests")}
      />
    </>
  );
}

export function RideMineResponsesPanel({ draft }: { readonly draft: RideMineDraft }) {
  const {
    responses,
    responsesError,
    refreshing,
    loadingCollection,
    clock,
    loadMore,
    visibleResponses,
    activeRides,
  } = draft;
  return (
    <>
      {responsesError ? (
        <p className="ride-state panel error" role="alert">
          {responsesError}
        </p>
      ) : null}
      <div className="ride-recent-list">
        {visibleResponses.map((response) => (
          <RideMineResponseCard response={response} now={clock} key={response.id} />
        ))}
      </div>
      <RideMineEmpty
        show={!responsesError && !visibleResponses.length}
        label={
          activeRides.some((ride) => ride.role === "DRIVER")
            ? "Your active Ride is shown above."
            : "No responses to passenger requests yet."
        }
      />
      <RideMineMore
        collection="responses"
        nextCursor={responses.nextCursor}
        loading={loadingCollection === "responses" || refreshing}
        onLoad={() => void loadMore("responses")}
      />
    </>
  );
}

export function RideMineParticipationsPanel({ draft }: { readonly draft: RideMineDraft }) {
  const { mine, refreshing, loadingCollection, loadMore } = draft;
  return (
    <>
      <div className="ride-recent-list">
        {mine.participations.items.map((participation) => (
          <PassengerTripCard participation={participation} key={participation.id} />
        ))}
      </div>
      <RideMineEmpty show={!mine.participations.items.length} label="No passenger trips yet." />
      <RideMineMore
        collection="participations"
        nextCursor={mine.participations.nextCursor}
        loading={loadingCollection === "participations" || refreshing}
        onLoad={() => void loadMore("participations")}
      />
    </>
  );
}

function PassengerTripCard({
  participation,
}: {
  readonly participation: RideParticipationForPassenger;
}) {
  return (
    <div className="ride-recent-card">
      <span className="ride-recent-card__avatar" aria-hidden="true">
        <RideHistoryIcon />
      </span>
      <span className="ride-recent-card__body">
        <a href={`/rides/offers/${participation.offer.id}`}>
          <strong>{destinationLabel(participation.offer.destination)}</strong>
        </a>
        <span>
          {rideContextLabel(participation.offer.context)} · {participation.status} ·{" "}
          {formatRideTime(participation.offer.departureAt)}
        </span>
        <span>
          {participation.seatCount} seat{participation.seatCount === 1 ? "" : "s"} requested
        </span>
        <span className="ride-recent-card__meta">
          <RideCompensationBadge terms={participation.offer.compensationTerms} />
        </span>
        {participation.status === "ACCEPTED" || participation.status === "COMPLETED" ? (
          <RideDriverCardButton
            key={`${participation.requestedAt}:${participation.status}`}
            context={{ kind: "OFFER_PARTICIPATION", participationId: participation.id }}
          />
        ) : null}
      </span>
    </div>
  );
}

function RideMineEmpty({ show, label }: { readonly show: boolean; readonly label: string }) {
  return show ? <p className="ride-empty-state">{label}</p> : null;
}

function RideMineMore({
  nextCursor,
  loading,
  onLoad,
}: {
  readonly collection: string;
  readonly nextCursor: string | null;
  readonly loading: boolean;
  readonly onLoad: () => void;
}) {
  return nextCursor ? (
    <button
      className="ride-button"
      data-light-action="neutral"
      type="button"
      disabled={loading}
      onClick={onLoad}
    >
      {loading ? "Loading…" : "Load more Ride history"}
    </button>
  ) : null;
}
