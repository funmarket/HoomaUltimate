import { useEffect, useMemo, useRef, useState } from "react";
import type { PublicRideRequest, RideRequestForOwner } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { RideCompensationBadge } from "./RideCompensationBadge";
import { destinationLabel, errorMessage, formatRideTime } from "./ride-view-model";
import { isCurrentRideOperation, startRideLifecycleRefresh } from "./ride-discovery-refresh";

export function RideRequestDetailPage({ requestId }: { readonly requestId: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const communityId = new URLSearchParams(window.location.search).get("community");
  const [item, setItem] = useState<PublicRideRequest | RideRequestForOwner | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);
  const operationGeneration = useRef(0);
  const currentRequestId = useRef(requestId);
  currentRequestId.current = requestId;
  useEffect(() => startRideLifecycleRefresh(() => setRefreshToken((value) => value + 1)), []);
  useEffect(() => {
    let active = true;
    const generation = ++operationGeneration.current;
    const initialLoad = item?.id !== requestId;
    if (initialLoad) {
      setLoading(true);
      setItem(null);
      setIsOwner(false);
      setBusy(false);
    }
    setError("");
    const load = Promise.allSettled([
      communityId ? api.getCommunityRequest(communityId, requestId) : api.getRequest(requestId),
      api.manageRequest(requestId),
    ]).then(([publicResult, ownerResult]) => {
      if (ownerResult.status === "fulfilled") return { request: ownerResult.value, owner: true };
      if (publicResult.status === "fulfilled") return { request: publicResult.value, owner: false };
      throw ownerResult.reason ?? publicResult.reason;
    });
    void load
      .then((result) => {
        if (
          active &&
          isCurrentRideOperation(
            { resourceId: requestId, generation },
            { resourceId: currentRequestId.current, generation: operationGeneration.current },
          )
        ) {
          setItem(result.request);
          setIsOwner(result.owner);
          setError("");
        }
      })
      .catch((reason) => {
        if (
          active &&
          isCurrentRideOperation(
            { resourceId: requestId, generation },
            { resourceId: currentRequestId.current, generation: operationGeneration.current },
          )
        )
          setError(
            protectedError(reason, errorMessage(reason, "Ride request could not be loaded")),
          );
      })
      .finally(() => {
        if (
          active &&
          isCurrentRideOperation(
            { resourceId: requestId, generation },
            { resourceId: currentRequestId.current, generation: operationGeneration.current },
          )
        )
          setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, communityId, protectedError, requestId, refreshToken]);
  async function update(action: "match" | "complete" | "cancel") {
    const generation = ++operationGeneration.current;
    setBusy(true);
    setError("");
    try {
      const result =
        action === "match"
          ? await api.matchRequest(requestId)
          : action === "complete"
            ? await api.completeRequest(requestId)
            : await api.cancelRequest(requestId);
      if (currentRequestId.current === requestId) {
        operationGeneration.current++;
        setItem(result);
        setIsOwner(true);
        setError("");
        setLoading(false);
      }
    } catch (reason) {
      if (generation === operationGeneration.current && currentRequestId.current === requestId)
        setError(protectedError(reason, "Unable to update Ride request"));
    } finally {
      if (currentRequestId.current === requestId) setBusy(false);
    }
  }
  if (loading)
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel">Loading Ride request…</p>
      </div>
    );
  if (!item)
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel error">{error || "Ride request not found."}</p>
      </div>
    );
  const ownerItem = isOwner ? (item as RideRequestForOwner) : null;
  const requestUnexpired = Date.parse(item.expiresAt) > Date.now();
  const canEdit = isOwner && item.status === "OPEN" && requestUnexpired;
  const canUpdateLifecycle =
    isOwner && requestUnexpired && (item.status === "OPEN" || item.status === "MATCHED");
  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-form-page">
        {error ? <p className="ride-state panel error">{error}</p> : null}
        <header className="ride-section-header panel">
          <p className="eyebrow">RIDE REQUEST · {item.status}</p>
          <h1>{destinationLabel(item.destination)}</h1>
          <p>Pickup area: {item.pickupAreaLabel}</p>
        </header>
        <div className="ride-form panel">
          <p>Departure: {formatRideTime(item.desiredDepartureAt)}</p>
          <p>
            {item.passengerCount} passenger{item.passengerCount === 1 ? "" : "s"}
          </p>
          <RideCompensationBadge terms={item.compensationTerms} mode="request" />
          {item.note ? <p>{item.note}</p> : null}
          {ownerItem?.pickupLocation ? (
            <p>Private pickup: {ownerItem.pickupLocation.label}</p>
          ) : null}
          {isOwner ? (
            <div className="ride-actions">
              {canEdit ? (
                <>
                  <a
                    className="ride-button"
                    href={`/rides/requests/${encodeURIComponent(requestId)}/edit`}
                  >
                    Edit request
                  </a>
                  <button
                    className="ride-button"
                    disabled={busy}
                    onClick={() => void update("match")}
                  >
                    Mark matched
                  </button>
                </>
              ) : null}
              {canUpdateLifecycle ? (
                <>
                  <button
                    className="ride-button"
                    disabled={busy}
                    onClick={() => void update("complete")}
                  >
                    Mark fulfilled
                  </button>
                  <button
                    className="ride-button"
                    disabled={busy}
                    onClick={() => void update("cancel")}
                  >
                    Cancel request
                  </button>
                </>
              ) : null}
              {!requestUnexpired && item.status === "OPEN" ? (
                <p className="muted">
                  This Request has expired and is read-only while expiry processing completes.
                </p>
              ) : null}
            </div>
          ) : null}
          <a className="ride-button" href="/rides/mine">
            My Rides
          </a>
        </div>
      </section>
    </div>
  );
}
