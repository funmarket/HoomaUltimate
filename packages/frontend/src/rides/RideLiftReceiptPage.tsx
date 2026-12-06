import { useEffect, useMemo, useState } from "react";
import type { RideLiftResponseReceipt } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { createRideApi } from "./api";
import { RideDriveBackLink } from "./RideDriveBackLink";
import { LIFT_STATUS_COPY } from "./ride-lift-view-model";
import { destinationLabel, errorMessage, formatRideTime } from "./ride-view-model";

/**
 * The responder's private, reloadable receipt for one lift reply. It reads only the authenticated
 * own-reply record, never the public request detail, so it keeps working after the request is
 * matched or closed. Exact pickup, GPS and contact details are not part of this record.
 */
export function RideLiftReceiptPage({ requestId }: { readonly requestId: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [receipt, setReceipt] = useState<RideLiftResponseReceipt | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    // A new request or a retry never shows the previous private state.
    setReceipt(null);
    setLoading(true);
    setError("");
    api
      .liftReceipt(requestId)
      .then((value) => {
        if (active) setReceipt(value);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        const denied =
          reason instanceof HoomaApiError &&
          (reason.status === 401 || reason.status === 404 || reason.status === 403);
        setError(
          denied
            ? reason.status === 401
              ? protectedError(reason, "Sign in to see your lift reply.")
              : "Lift reply not found."
            : protectedError(reason, errorMessage(reason, "Your lift reply could not be loaded")),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, protectedError, requestId, reload]);

  async function withdraw() {
    setBusy(true);
    setError("");
    try {
      await api.withdrawLiftResponse(requestId);
      setReload((value) => value + 1);
    } catch (reason) {
      setError(protectedError(reason, "Your lift reply could not be withdrawn"));
    } finally {
      setBusy(false);
    }
  }

  if (loading)
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel">Loading your lift reply…</p>
      </div>
    );
  if (!receipt)
    return (
      <div className="hooma-lane--content">
        <section className="ride-page">
          <RideDriveBackLink />
          <p className="ride-state panel error">{error || "Lift reply not found."}</p>
          {error && error !== "Lift reply not found." ? (
            <button className="ride-button" onClick={() => setReload((value) => value + 1)}>
              Try again
            </button>
          ) : null}
        </section>
      </div>
    );

  const trip = receipt.request;
  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-form-page">
        <header className="ride-section-header panel">
          <RideDriveBackLink />
          <div className="ride-request-header-copy">
            <p className="eyebrow">YOUR LIFT REPLY · {receipt.status}</p>
            <h1 dir="auto">{destinationLabel(trip.destination)}</h1>
            <p>{LIFT_STATUS_COPY[receipt.status]}</p>
          </div>
        </header>
        <div className="ride-form panel">
          {error ? <p className="ride-state panel error">{error}</p> : null}
          <p dir="auto">Pickup area: {trip.pickupAreaLabel}</p>
          <p>Departure: {formatRideTime(trip.desiredDepartureAt)}</p>
          <p>
            {trip.passengerCount} passenger{trip.passengerCount === 1 ? "" : "s"}
          </p>
          <p className="muted">
            Ride request is {trip.status}. Exact pickup stays private to the requester.
          </p>
          <div className="ride-actions">
            {receipt.status === "PENDING" ? (
              <button className="ride-button" disabled={busy} onClick={() => void withdraw()}>
                Withdraw reply
              </button>
            ) : null}
            <a className="ride-button" href="/rides/mine">
              My Rides
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
