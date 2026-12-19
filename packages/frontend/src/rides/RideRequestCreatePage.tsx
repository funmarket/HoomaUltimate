import { RideCompensationFields } from "./RideCompensationFields";
import { RideChoiceSwitch } from "./RideChoiceSwitch";
import { contextQuery } from "./RideContextSelector";
import { RideDestinationFields } from "./RideDestinationFields";
import { RideSectionHeader } from "./RideSectionHeader";

import {
  RideRequestAudienceSection,
  RideRequestPreviewPanel,
  RideRequestSavedPanel,
} from "./RideRequestPanels";
import { useRideRequestDraft } from "./use-ride-request-draft";
import { buildRequestPickupSections } from "./RideRequestPickupSections";

export function RideRequestCreatePage({ requestId }: { readonly requestId?: string }) {
  const draft = useRideRequestDraft(requestId);
  const {
    editing,
    rideContext,
    shortcut,
    requestCopy,
    direction,
    chooseDirection,
    destination,
    setDestination,
    desiredDepartureAt,
    setDesiredDepartureAt,
    expiresAt,
    setExpiresAt,
    passengerCount,
    setPassengerCount,
    compensation,
    setCompensation,
    note,
    setNote,
    existingRequest,
    hoomaPlaces,
    pickMeUp,
    savedRequest,
    loadingExisting,
    saving,
    error,
    matchDayRide,
    destinationPolicy,
    communityAudienceInvalid,
    readOnly,
    submit,
  } = draft;
  const { currentLocationPickup, venueShortcut, ordinaryPickup, journeyEyebrow, pickupVenue } =
    buildRequestPickupSections(draft);

  if (editing && loadingExisting) {
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel">Loading your Ride request...</p>
      </div>
    );
  }

  if (editing && !existingRequest && error) {
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel error">{error}</p>
      </div>
    );
  }

  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-form-page">
        <RideSectionHeader
          showDriveBackLink={!editing}
          eyebrow={editing ? "MY REQUESTS" : requestCopy.eyebrow}
          title={editing ? "Edit Ride request" : requestCopy.title}
          body={
            editing
              ? "Update your Ride request. Changes appear wherever this request is shown."
              : requestCopy.purpose
          }
          actionHref={editing ? "/rides/mine" : `/rides/offers${contextQuery(rideContext)}`}
          actionLabel={editing ? "Back to My Rides" : "Browse offers"}
        />

        {readOnly ? (
          <p className="ride-state panel">
            This Ride request is {existingRequest?.status.toLowerCase()} and is read-only.
          </p>
        ) : null}

        {savedRequest ? (
          <RideRequestSavedPanel draft={draft} savedRequest={savedRequest} />
        ) : readOnly ? null : (
          <form className="ride-form ride-form--sectioned panel" onSubmit={submit}>
            {hoomaPlaces && !editing ? (
              <RideChoiceSwitch
                label="HOOMA Places direction"
                selectedId={direction}
                options={[
                  { id: "TO", title: "Ride To HOOMA Places" },
                  { id: "FROM", title: "Pick Up From HOOMA Places" },
                ]}
                onSelect={(id) => chooseDirection(id === "FROM" ? "FROM" : "TO")}
              />
            ) : null}
            {hoomaPlaces && editing ? (
              <p className="ride-shortcut-guidance">
                HOOMA Places direction:{" "}
                <strong>
                  {direction === "TO" ? "Ride To HOOMA Places" : "Pick Up From HOOMA Places"}
                </strong>
                . It is fixed once this Ride request is created.
              </p>
            ) : null}
            {matchDayRide && !editing ? (
              <RideChoiceSwitch
                label="Match Day direction"
                selectedId={direction}
                options={[
                  { id: "TO", title: "To The Game" },
                  { id: "FROM", title: "Off The Game" },
                ]}
                onSelect={(id) => chooseDirection(id === "FROM" ? "FROM" : "TO")}
              />
            ) : null}
            {matchDayRide && editing ? (
              <p className="ride-shortcut-guidance">
                Match Day direction:{" "}
                <strong>{direction === "TO" ? "To The Game" : "Off The Game"}</strong>. It is fixed
                once this Ride request is created.
              </p>
            ) : null}
            <section className="ride-form-section">
              {journeyEyebrow ? <p className="eyebrow">{journeyEyebrow}</p> : null}
              {pickMeUp ? currentLocationPickup : null}
              {pickupVenue}
              {venueShortcut ? null : ordinaryPickup}
              <RideDestinationFields
                destination={destination}
                onChange={setDestination}
                destinationPolicy={destinationPolicy}
                footballScoped={
                  rideContext === "MATCHDAY" && !matchDayRide && !hoomaPlaces && !pickMeUp
                }
                destinationLabel={shortcut === "pick-me-up" ? "Where are you going?" : undefined}
              />
              {venueShortcut ? ordinaryPickup : null}
              <label className="ride-field">
                <span>Desired departure</span>
                <input
                  type="datetime-local"
                  value={desiredDepartureAt}
                  onChange={(event) => setDesiredDepartureAt(event.target.value)}
                  required
                />
              </label>
            </section>
            <section className="ride-form-section">
              <p className="eyebrow">SEATS</p>
              <label className="ride-field">
                <span>Passengers</span>
                <input
                  type="number"
                  min="1"
                  inputMode="numeric"
                  value={passengerCount}
                  onChange={(event) => setPassengerCount(event.target.value)}
                  required
                />
              </label>
            </section>
            <RideCompensationFields
              mode="request"
              value={compensation}
              onChange={setCompensation}
            />
            <RideRequestAudienceSection draft={draft} />
            <section className="ride-form-section">
              <p className="eyebrow">DETAILS</p>
              <label className="ride-field">
                <span>Request expires</span>
                <input
                  type="datetime-local"
                  value={expiresAt}
                  onChange={(event) => setExpiresAt(event.target.value)}
                  required
                />
              </label>
              <label className="ride-field">
                <span>Note</span>
                <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} />
              </label>
            </section>
            {error ? <p className="error">{error}</p> : null}
            <button
              className="ride-button ride-button--primary"
              type="submit"
              data-light-action="positive"
              disabled={saving || communityAudienceInvalid}
            >
              {saving
                ? editing
                  ? "Saving..."
                  : "Creating..."
                : editing
                  ? "Save Ride request"
                  : "Request a Ride"}
            </button>
          </form>
        )}

        {!editing ? <RideRequestPreviewPanel draft={draft} /> : null}
      </section>
    </div>
  );
}
