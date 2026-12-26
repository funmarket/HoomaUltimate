import { Link, useSearchParams } from "react-router-dom";
import { useIdentityScope } from "../identity-scope";
import { RideWhistleBoard } from "../whistle/HoomaWhistleBoard";
import { OwnerControls } from "./request-detail/OwnerControls";
import { RequestSummary } from "./request-detail/RequestSummary";
import { useRequestDetail } from "./request-detail/useRequestDetail";
import { RideContacts } from "./RideContacts";
import { RidePageHead } from "./RidePageHead";
import { RideRequestResponsePanel } from "./RideRequestResponses";
import { destinationLabel, rideDirectionLabel } from "./ride-view-model";

export function RideRequestDetailPage({ requestId }: { readonly requestId: string }) {
  const scope = useIdentityScope();
  const [query] = useSearchParams();
  const communityId = query.get("community");
  const kind = query.get("kind") === "ATHLETES" ? "ATHLETES" : undefined;
  return (
    <RideRequestDetailContent
      key={JSON.stringify([scope, communityId, kind, requestId])}
      requestId={requestId}
      communityId={communityId}
      kind={kind}
      signedIn={scope != null}
    />
  );
}

function RideRequestDetailContent(props: Parameters<typeof useRequestDetail>[0]) {
  const { requestId } = props;
  const detail = useRequestDetail(props);
  const { contextIdentity, item, isOwner, error, ownerReadFailed, refreshToken, retry } = detail;

  if (detail.loading)
    return (
      <div className="hooma-lane--content">
        <p className="ride-state">Loading Ride request…</p>
      </div>
    );
  const failure = error ? (
    <div className="ride-state error" role="alert">
      <p>{error}</p>
      {ownerReadFailed ? (
        <button className="ride-button" type="button" onClick={retry}>
          Retry
        </button>
      ) : null}
    </div>
  ) : null;
  if (!item && detail.unavailable)
    return (
      <div className="hooma-lane--content">
        <section className="ride-page">
          <RidePageHead title="Ride request" backTo="/rides/mine">
            <Link className="ride-head__action" to="/rides/mine">
              My Rides
            </Link>
          </RidePageHead>
          <RideRequestResponsePanel
            key={`${contextIdentity}:closed`}
            requestId={requestId}
            owner={false}
            closed
            closedNotice={
              <p className="ride-state">This Ride request is no longer open to view.</p>
            }
            canDecide={false}
            refreshToken={refreshToken}
            onChanged={retry}
          />
        </section>
      </div>
    );
  if (!item)
    return (
      <div className="hooma-lane--content">
        {failure ?? <p className="ride-state error">Ride request not found.</p>}
      </div>
    );
  return (
    <div className="hooma-lane--content">
      <section className="ride-page">
        <RidePageHead title={destinationLabel(item.destination)} backTo="/rides">
          {isOwner ? null : (
            <Link className="ride-head__action" to="/rides/mine">
              My Rides
            </Link>
          )}
        </RidePageHead>
        {failure}
        <RequestSummary detail={detail} />
        <RideContacts
          kind="requests"
          rideId={requestId}
          refreshKey={`${item.status}:${refreshToken}`}
        />
        {isOwner ? <OwnerControls detail={detail} /> : null}
        {!ownerReadFailed && (!isOwner || detail.driverSelection) ? (
          <RideRequestResponsePanel
            key={`${contextIdentity}:${isOwner}`}
            requestId={requestId}
            owner={isOwner}
            canDecide={item.status === "OPEN" && detail.requestUnexpired}
            selectionLive={detail.selectionLive}
            departureAt={item.desiredDepartureAt}
            rideLabel={rideDirectionLabel(item)}
            refreshToken={refreshToken}
            onChanged={retry}
          />
        ) : null}
        {detail.whistleRoom ? (
          <RideWhistleBoard rideRequestId={requestId} canCompose={detail.whistleRoom.canWhistle} />
        ) : null}
      </section>
    </div>
  );
}
