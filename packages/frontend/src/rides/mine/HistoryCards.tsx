import { Link } from "react-router-dom";
import type {
  PublicRideRequest,
  RideMine,
  RideParticipationForPassenger,
  RideRequestForOwner,
} from "@hooma/contracts/rides";
import type { RideMineResponse } from "../api";
import { RideCompensationBadge } from "../RideCompensationBadge";
import { RideDriverCardButton } from "../RideDriverCardButton";
import { DRIVER_OUTCOME } from "../RideRequestResponses";
import {
  destinationLabel,
  isDriverSelectionRequest,
  rideDirectionLabel,
  teamsLabel,
} from "../ride-view-model";
import {
  canEditOffer,
  canEditRequest,
  requestAudienceLabel,
  rideContextLabel,
  seatsLabel,
  statusLabel,
  statusTone,
} from "./ride-mine-model";
import { RideCard } from "../card/RideCard";

export type RequestLifecycleAction = "match" | "complete" | "cancel";

export function MyOfferCard({ offer }: { readonly offer: RideMine["offers"]["items"][number] }) {
  return (
    <RideCard
      role="DRIVER"
      title="Your Offer (Driver)"
      status={{ label: statusLabel(offer.status), tone: statusTone(offer.status) }}
      origin={offer.originAreaLabel}
      destination={destinationLabel(offer.destination)}
      departureAt={offer.departureAt}
      seats={`${offer.availableSeats} / ${offer.totalSeats} open`}
      details={
        <>
          <RideCompensationBadge terms={offer.compensationTerms} />
          <span>{rideContextLabel(offer.context)}</span>
          <span>
            {offer.participationCount} passenger update{offer.participationCount === 1 ? "" : "s"}
          </span>
          {canEditOffer(offer) ? null : <span>Read-only</span>}
        </>
      }
      actions={
        <>
          {canEditOffer(offer) ? (
            <Link className="ride-button" to={`/rides/offers/${offer.id}/edit`}>
              Edit offer
            </Link>
          ) : null}
          <Link className="ride-button ride-button--main" to={`/rides/offers/${offer.id}`}>
            Manage offer
          </Link>
        </>
      }
    />
  );
}

export function MyRequestCard({
  request,
  now,
  busy,
  onLifecycle,
}: {
  readonly request: RideRequestForOwner;
  readonly now: number;
  readonly busy: boolean;
  readonly onLifecycle: (action: RequestLifecycleAction) => void;
}) {
  const driverSelection = isDriverSelectionRequest(request);
  const editable = canEditRequest(request, now);
  const closable =
    editable ||
    (request.status === "MATCHED" && (Date.parse(request.expiresAt) > now || driverSelection));
  return (
    <RideCard
      role="PASSENGER"
      title="Your Request (Passenger)"
      status={{
        label:
          request.status === "MATCHED" && driverSelection
            ? "Active Ride"
            : statusLabel(request.status),
        tone: statusTone(request.status),
      }}
      origin={request.pickupAreaLabel}
      destination={destinationLabel(request.destination)}
      departureAt={request.desiredDepartureAt}
      seats={seatsLabel(request.passengerCount)}
      details={
        <>
          <RideCompensationBadge terms={request.compensationTerms} mode="request" />
          <span>{rideContextLabel(request.context)}</span>
          {request.teams ? <span dir="auto">Match: {teamsLabel(request.teams)}</span> : null}
          <span>Shared with: {requestAudienceLabel(request)}</span>
          {closable ? null : <span>Read-only</span>}
        </>
      }
      actions={
        <>
          {editable ? (
            <Link className="ride-button" to={`/rides/requests/${request.id}/edit`}>
              Edit request
            </Link>
          ) : null}
          <Link
            className="ride-button ride-button--main"
            to={`/rides/requests/${encodeURIComponent(request.id)}`}
          >
            View request
          </Link>
          {closable ? (
            <div className="ride-card__more">
              {editable && !driverSelection ? (
                <button type="button" disabled={busy} onClick={() => onLifecycle("match")}>
                  Mark as matched
                </button>
              ) : null}
              <button type="button" disabled={busy} onClick={() => onLifecycle("complete")}>
                Mark fulfilled
              </button>
              <button type="button" disabled={busy} onClick={() => onLifecycle("cancel")}>
                Cancel request
              </button>
            </div>
          ) : null}
        </>
      }
    />
  );
}

/** Whether the Request is still open for matching, using the stored expiry rather than worker timing. */
function requestStateLabel(request: PublicRideRequest, now: number, selected: boolean): string {
  // A live selection outlasts the original expiry: it ends when the owner fulfils or cancels.
  if (
    !selected &&
    (request.status === "OPEN" || request.status === "MATCHED") &&
    Date.parse(request.expiresAt) <= now
  )
    return "Request expired";
  return `Request ${request.status.toLowerCase()}`;
}

/**
 * A driver's saved response. The response outcome (the status) and the Request's current state are
 * separate facts: "Accepted" beside "Request expired" is not an active ride.
 */
export function MyResponseCard({
  response,
  now,
}: {
  readonly response: RideMineResponse;
  readonly now: number;
}) {
  const request = response.request;
  const open = request.status === "OPEN" && Date.parse(request.expiresAt) > now;
  const selected = response.status === "ACCEPTED" && request.status === "MATCHED";
  const direction = rideDirectionLabel(request);
  // A pending response on a Request that has closed needs nothing from the driver any more.
  const closedPending = response.status === "OFFERED" && !open;
  return (
    <RideCard
      role="DRIVER"
      title="Your Response (Driver)"
      status={
        closedPending
          ? { label: "No decision", tone: "past" }
          : { label: DRIVER_OUTCOME[response.status].label, tone: statusTone(response.status) }
      }
      origin={request.pickupAreaLabel}
      destination={destinationLabel(request.destination)}
      departureAt={request.desiredDepartureAt}
      seats={seatsLabel(request.passengerCount)}
      details={
        <>
          <span>{requestStateLabel(request, now, selected)}</span>
          {direction ? <span>{direction}</span> : null}
          {request.teams ? <span dir="auto">Match: {teamsLabel(request.teams)}</span> : null}
        </>
      }
      // The server decides where this Request can be opened for this driver (null when nowhere), and
      // a closed Request has left the detail route, so history stays visible without a broken link.
      actions={
        (open || selected) && response.detailHref ? (
          <Link className="ride-button ride-button--main" to={response.detailHref}>
            View request
          </Link>
        ) : undefined
      }
    />
  );
}

export function MyTripCard({
  participation,
}: {
  readonly participation: RideParticipationForPassenger;
}) {
  const { offer, status, seatCount } = participation;
  return (
    <RideCard
      role="PASSENGER"
      title="Your Trip (Passenger)"
      status={{ label: statusLabel(status), tone: statusTone(status) }}
      origin={offer.originAreaLabel}
      destination={destinationLabel(offer.destination)}
      departureAt={offer.departureAt}
      seats={`${seatsLabel(seatCount)} (You)`}
      details={
        <>
          <RideCompensationBadge terms={offer.compensationTerms} />
          <span>{rideContextLabel(offer.context)}</span>
        </>
      }
      actions={
        <>
          {status === "ACCEPTED" || status === "COMPLETED" ? (
            <RideDriverCardButton
              key={`${participation.requestedAt}:${status}`}
              className="ride-button"
              context={{ kind: "OFFER_PARTICIPATION", participationId: participation.id }}
            />
          ) : null}
          <Link className="ride-button ride-button--main" to={`/rides/offers/${offer.id}`}>
            View Ride
          </Link>
        </>
      }
    />
  );
}
