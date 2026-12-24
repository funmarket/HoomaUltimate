import { Link } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import type { PublicRideRequest, RideContext } from "@hooma/contracts/rides";
import type { createRideApi } from "../api";
import { RideCompensationBadge } from "../RideCompensationBadge";
import { startRideLifecycleRefresh } from "../ride-discovery-refresh";
import { destinationLabel, errorMessage } from "../ride-view-model";

/** The public Ride requests shown under a new request. */
export function RecentRequests({
  api,
  rideContext,
}: {
  readonly api: ReturnType<typeof createRideApi>;
  readonly rideContext: RideContext;
}) {
  const [publicRequests, setPublicRequests] = useState<PublicRideRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(true);
  const [previewError, setPreviewError] = useState("");
  const requestPreviewGeneration = useRef(0);
  useEffect(() => {
    let active = true;
    const generation = ++requestPreviewGeneration.current;
    setLoadingRequests(true);
    void api
      .listRequests({ limit: 10, context: rideContext })
      .then((page) => {
        if (active && generation === requestPreviewGeneration.current) {
          setPublicRequests(page.items);
          setPreviewError("");
        }
      })
      .catch((reason) => {
        if (active && generation === requestPreviewGeneration.current)
          setPreviewError(errorMessage(reason, "Recent Ride requests could not be loaded"));
      })
      .finally(() => {
        if (active && generation === requestPreviewGeneration.current) setLoadingRequests(false);
      });
    return () => {
      active = false;
    };
  }, [api, rideContext]);

  useEffect(
    () =>
      startRideLifecycleRefresh(async () => {
        const generation = ++requestPreviewGeneration.current;
        try {
          const page = await api.listRequests({ limit: 10, context: rideContext });
          if (generation === requestPreviewGeneration.current) {
            setPublicRequests(page.items);
            setPreviewError("");
            setLoadingRequests(false);
          }
        } catch (reason) {
          if (generation === requestPreviewGeneration.current) {
            setPreviewError(errorMessage(reason, "Recent Ride requests could not be refreshed"));
            setLoadingRequests(false);
          }
        }
      }),
    [api, rideContext],
  );

  return (
    <section className="ride-request-preview panel">
      <p className="eyebrow">PUBLIC RIDE REQUESTS</p>
      {loadingRequests ? <p className="muted">Loading recent Ride requests...</p> : null}
      {previewError ? <p className="error">{previewError}</p> : null}
      {!loadingRequests && !publicRequests.length ? (
        <p className="muted">No public Ride requests yet.</p>
      ) : null}
      {publicRequests.map((requestItem) => (
        <Link
          className="ride-request-row"
          to={`/rides/requests/${encodeURIComponent(requestItem.id)}`}
          key={requestItem.id}
        >
          <strong>{destinationLabel(requestItem.destination)}</strong>
          <span>
            {requestItem.pickupAreaLabel} - {requestItem.passengerCount} passenger
            {requestItem.passengerCount === 1 ? "" : "s"}
          </span>
          <RideCompensationBadge terms={requestItem.compensationTerms} mode="request" />
        </Link>
      ))}
    </section>
  );
}
