import type { RidePrivateLocation } from "@hooma/contracts/rides";
import type { usePickMeUp } from "./usePickMeUp";

export function CurrentLocationPickup({
  pickMeUp,
  pickupLocation,
}: {
  readonly pickMeUp: ReturnType<typeof usePickMeUp>;
  readonly pickupLocation: RidePrivateLocation | null;
}) {
  return (
    <section className="ride-private-location" aria-label="Current location pickup">
      <p className="eyebrow">PICKUP — CURRENT LOCATION</p>
      <p>Your pickup is your current device location. Your exact point stays private to you.</p>
      <div className="ride-actions">
        <button
          type="button"
          className="ride-button ride-button--primary"
          onClick={pickMeUp.locate}
        >
          {pickupLocation ? "Use my current location again" : "Use my current location"}
        </button>
        {pickMeUp.status === "locating" ? <span role="status">Finding your location…</span> : null}
      </div>
      {pickMeUp.status === "candidate" && pickMeUp.candidate ? (
        <>
          <p>
            Position found (accuracy about {Math.round(pickMeUp.candidate.accuracy)} m). Confirm it
            as your pickup point.
          </p>
          <div className="ride-actions">
            <button
              type="button"
              className="ride-button ride-button--primary"
              onClick={pickMeUp.confirm}
            >
              Confirm this pickup point
            </button>
          </div>
        </>
      ) : null}
      {pickupLocation && pickMeUp.status !== "candidate" ? (
        <p>Pickup point confirmed from your current location.</p>
      ) : null}
      {pickMeUp.status === "failed" ? (
        <p role="alert" className="ride-state error">
          {pickMeUp.message}
        </p>
      ) : null}
    </section>
  );
}
