import { useEffect, useMemo, useState } from "react";
import type { PublicRideRequest, RideRequestForOwner } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { RideCompensationBadge } from "./RideCompensationBadge";
import { destinationLabel, errorMessage, formatRideTime } from "./ride-view-model";

export function RideRequestDetailPage({ requestId }: { readonly requestId: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const communityId = new URLSearchParams(window.location.search).get("community");
  const [item, setItem] = useState<PublicRideRequest | RideRequestForOwner | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const load = communityId
      ? api
          .getCommunityRequest(communityId, requestId)
          .then((request) => ({ request, owner: false }))
      : api
          .getRequest(requestId)
          .then((request) => ({ request, owner: false }))
          .catch(async (publicError) => {
            try {
              return { request: await api.manageRequest(requestId), owner: true };
            } catch {
              throw publicError;
            }
          });
    void load
      .then((result) => {
        if (active) {
          setItem(result.request);
          setIsOwner(result.owner);
        }
      })
      .catch((reason) => {
        if (active)
          setError(
            protectedError(reason, errorMessage(reason, "Ride request could not be loaded")),
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, communityId, protectedError, requestId]);
  async function update(action: "match" | "complete" | "cancel") {
    setBusy(true);
    setError("");
    try {
      const result =
        action === "match"
          ? await api.matchRequest(requestId)
          : action === "complete"
            ? await api.completeRequest(requestId)
            : await api.cancelRequest(requestId);
      setItem(result);
      setIsOwner(true);
    } catch (reason) {
      setError(protectedError(reason, "Unable to update Ride request"));
    } finally {
      setBusy(false);
    }
  }
  if (loading)
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel">Loading Ride request…</p>
      </div>
    );
  if (error || !item)
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel error">{error || "Ride request not found."}</p>
      </div>
    );
  const ownerItem = isOwner ? (item as RideRequestForOwner) : null;
  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-form-page">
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
              {item.status === "OPEN" ? (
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
              {item.status === "OPEN" || item.status === "MATCHED" ? (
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
