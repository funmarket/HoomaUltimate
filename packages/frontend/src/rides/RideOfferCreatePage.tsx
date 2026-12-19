import { RideCompensationFields } from "./RideCompensationFields";
import { contextQuery } from "./RideContextSelector";
import { RideDestinationFields } from "./RideDestinationFields";
import { RideSectionHeader } from "./RideSectionHeader";
import { RidePrivateLocationSelector } from "./RidePrivateLocationSelector";
import { RideStopsEditor } from "./RideStopsEditor";

import {
  RideOfferReadOnlyView,
  RideOfferSavedPanel,
  RideOfferVehicleSection,
} from "./RideOfferPanels";
import { useRideOfferDraft } from "./use-ride-offer-draft";

export function RideOfferCreatePage({ offerId }: { readonly offerId?: string }) {
  const draft = useRideOfferDraft(offerId);
  const {
    editing,
    rideContext,
    shortcut,
    offerCopy,
    destinationPrompt,
    destination,
    setDestination,
    originAreaLabel,
    setOriginAreaLabel,
    originLocation,
    setOriginLocation,
    setOriginLocationEdited,
    departureAt,
    setDepartureAt,
    totalSeats,
    setTotalSeats,
    compensation,
    setCompensation,
    note,
    setNote,
    stops,
    setStops,
    existingOffer,
    savedOffer,
    loadingExisting,
    saving,
    error,
    readOnly,
    submit,
  } = draft;

  if (editing && loadingExisting) {
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel">Loading your Ride offer...</p>
      </div>
    );
  }

  if (editing && !existingOffer && error) {
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel error">{error}</p>
      </div>
    );
  }

  if (editing && existingOffer && readOnly) {
    return <RideOfferReadOnlyView existingOffer={existingOffer} />;
  }

  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-form-page">
        <RideSectionHeader
          showDriveBackLink={!editing}
          eyebrow={editing ? "MY OFFERS" : offerCopy.eyebrow}
          title={editing ? "Edit Ride offer" : offerCopy.title}
          body={
            editing
              ? "Update your Ride offer. Passengers who have already joined stay attached to it."
              : offerCopy.purpose
          }
          actionHref={editing ? "/rides/mine" : `/rides/offers${contextQuery(rideContext)}`}
          actionLabel={editing ? "Back to My Rides" : "View offers"}
        />

        {savedOffer ? (
          <RideOfferSavedPanel draft={draft} savedOffer={savedOffer} />
        ) : (
          <form className="ride-form ride-form--sectioned panel" onSubmit={submit}>
            <section className="ride-form-section">
              <label className="ride-field">
                <span>Where are you leaving from?</span>
                <input
                  value={originAreaLabel}
                  onChange={(event) => setOriginAreaLabel(event.target.value)}
                  placeholder="Lac 2, downtown, north gate..."
                  required
                />
              </label>
              <small>
                Only a general area appears in public Ride discovery. Keep exact addresses in the
                private selector below.
              </small>
              <RidePrivateLocationSelector
                title="Exact driver origin"
                value={originLocation}
                onChange={(location) => {
                  setOriginLocationEdited(true);
                  setOriginLocation(location);
                }}
              />
              <RideDestinationFields
                destination={destination}
                onChange={setDestination}
                footballScoped={rideContext === "MATCHDAY"}
                publicMapNotice
                destinationLabel={destinationPrompt}
              />
              <label className="ride-field">
                <span>Departure</span>
                <input
                  type="datetime-local"
                  value={departureAt}
                  onChange={(event) => setDepartureAt(event.target.value)}
                  required
                />
              </label>
            </section>
            <RideStopsEditor stops={stops} onChange={setStops} />
            <section className="ride-form-section">
              <p className="eyebrow">SEATS</p>
              <label className="ride-field">
                <span>Available seats</span>
                <input
                  type="number"
                  min="1"
                  inputMode="numeric"
                  value={totalSeats}
                  onChange={(event) => setTotalSeats(event.target.value)}
                  required
                />
              </label>
            </section>
            <RideCompensationFields
              mode="offer"
              value={compensation}
              onChange={setCompensation}
              splitTotal={!editing && shortcut === ""}
            />
            <RideOfferVehicleSection draft={draft} />
            <section className="ride-form-section">
              <p className="eyebrow">DETAILS</p>
              <label className="ride-field">
                <span>Note</span>
                <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} />
              </label>
            </section>
            {error ? <p className="error">{error}</p> : null}
            <button
              className="ride-button ride-button--primary"
              data-light-action="positive"
              type="submit"
              disabled={saving}
            >
              {saving
                ? editing
                  ? "Saving..."
                  : "Creating..."
                : editing
                  ? "Save Ride offer"
                  : "Publish offer"}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
