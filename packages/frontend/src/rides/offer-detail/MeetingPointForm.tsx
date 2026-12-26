import { RideMeetingPointDirections } from "../RideMeetingPointDirections";
import { RidePrivateLocationSelector } from "../RidePrivateLocationSelector";
import { RidePrivateMeetingPointMap } from "../RidePrivateMeetingPointMap";
import { passengerLabel } from "../ride-view-model";
import type { OfferDetail } from "./useOfferDetail";

/** Where the driver meets one accepted passenger. Only the two of them ever see it. */
export function MeetingPointForm({ detail }: { readonly detail: OfferDetail }) {
  const { busy, meetingPoint } = detail;
  const { participationId, saved, editable } = meetingPoint;
  return (
    <form className="play-form ride-card" onSubmit={meetingPoint.save}>
      <h2 className="ride-heading">Private meeting point</h2>
      <label className="play-field">
        <span>Accepted passenger</span>
        <select
          className="play-input"
          value={participationId}
          disabled={busy}
          onChange={(event) => meetingPoint.choosePassenger(event.target.value)}
          required
        >
          <option value="">Choose accepted passenger</option>
          {meetingPoint.passengers.map((participation) => (
            <option key={participation.id} value={participation.id}>
              {passengerLabel(participation)} - {participation.seatCount} seat
            </option>
          ))}
        </select>
      </label>
      {editable ? (
        <>
          <RidePrivateLocationSelector
            key={participationId}
            title="Private meeting point"
            value={meetingPoint.location}
            onChange={meetingPoint.chooseLocation}
          />
          <button
            className="ride-button ride-button--main"
            type="submit"
            disabled={busy || !participationId || !meetingPoint.location}
          >
            Save meeting point
          </button>
        </>
      ) : (
        <p className="ride-state">Meeting points are read-only after departure or offer closure.</p>
      )}
      {saved ? (
        <>
          <p className="success">Saved: {saved.label}</p>
          <RidePrivateMeetingPointMap meetingPoint={saved} />
          <p className="ride-state">Visible only to the driver and accepted passenger.</p>
          {saved.latitude != null && saved.longitude != null && participationId ? (
            <RideMeetingPointDirections
              participationId={participationId}
              revision={saved.updatedAt}
            />
          ) : null}
        </>
      ) : null}
    </form>
  );
}
