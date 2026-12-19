import { RideCompensationBadge } from "./RideCompensationBadge";
import { RideSectionHeader } from "./RideSectionHeader";
import { RideVehiclePhotoPanel } from "./RideVehiclePhotoPanel";
import { destinationLabel } from "./ride-view-model";

import type { RideOfferDraft } from "./use-ride-offer-draft";

import type { RideOfferForOwner } from "@hooma/contracts/rides";

export function RideOfferReadOnlyView({
  existingOffer,
}: {
  readonly existingOffer: RideOfferForOwner;
}) {
  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-form-page">
        <RideSectionHeader
          eyebrow="MY OFFERS"
          title="Ride offer"
          body="Completed, expired and cancelled Ride offers remain visible in My Rides but cannot be edited."
          actionHref="/rides/mine"
          actionLabel="Back to My Rides"
        />
        <section className="ride-created panel">
          <p className="eyebrow">{existingOffer.status}</p>
          <h2>{destinationLabel(existingOffer.destination)}</h2>
          <RideCompensationBadge terms={existingOffer.compensationTerms} />
          <p>This Ride offer is read-only.</p>
          <a
            className="ride-button ride-button--primary"
            href={`/rides/offers/${existingOffer.id}`}
          >
            View offer
          </a>
        </section>
      </section>
    </div>
  );
}

export function RideOfferSavedPanel({
  draft,
  savedOffer,
}: {
  readonly draft: RideOfferDraft;
  readonly savedOffer: RideOfferForOwner;
}) {
  const {
    api,
    editing,
    createAnotherHref,
    vehiclePhotoFile,
    setSavedOffer,
    savedPhotoRevision,
    setSavedPhotoRevision,
    initialPhotoUpload,
    error,
    setError,
  } = draft;
  return (
    <section className="ride-created panel">
      <p className="eyebrow">{editing ? "RIDE OFFER UPDATED" : "RIDE OFFER CREATED"}</p>
      <h2>{destinationLabel(savedOffer.destination)}</h2>
      <RideCompensationBadge terms={savedOffer.compensationTerms} />
      {savedOffer.hasVehiclePhoto ? (
        <img
          className="ride-photo-preview"
          src={`${api.offerPhotoUrl(savedOffer.id)}?v=${savedPhotoRevision}`}
          alt="Vehicle photo"
        />
      ) : null}
      {error ? <p className="ride-state panel error">{error}</p> : null}
      <p>
        {editing
          ? "Your existing Ride offer was updated. Passenger activity stays attached to this same offer."
          : "Your offer is live. You can add or replace the vehicle photo now."}
      </p>
      {initialPhotoUpload ? (
        <p className="ride-state">Saving the selected vehicle photo…</p>
      ) : (
        <RideVehiclePhotoPanel
          offerId={savedOffer.id}
          hasVehiclePhoto={savedOffer.hasVehiclePhoto}
          initialFile={vehiclePhotoFile}
          onPhotoChange={(hasPhoto) => {
            setSavedOffer((current) =>
              current ? { ...current, hasVehiclePhoto: hasPhoto } : current,
            );
            setSavedPhotoRevision((value) => value + 1);
            setError("");
          }}
        />
      )}
      <div className="ride-actions">
        <a className="ride-button ride-button--primary" href={`/rides/offers/${savedOffer.id}`}>
          Manage offer
        </a>
        <a className="ride-button" href={editing ? "/rides/mine" : createAnotherHref}>
          {editing ? "Back to My Rides" : "Create another"}
        </a>
      </div>
    </section>
  );
}

export function RideOfferVehicleSection({ draft }: { readonly draft: RideOfferDraft }) {
  const {
    editing,
    vehicleMake,
    setVehicleMake,
    vehicleModel,
    setVehicleModel,
    vehicleYear,
    setVehicleYear,
    vehicleColor,
    setVehicleColor,
    setRegisteredVehicleReviewedAt,
    copyDefaultVehiclePhoto,
    setCopyDefaultVehiclePhoto,
    defaultVehicleAvailable,
    loadingDefaultVehicle,
    vehiclePhotoFile,
    setVehiclePhotoFile,
    vehiclePhotoInput,
    vehiclePhotoPreview,
    saving,
    useDefaultVehicle,
  } = draft;
  return (
    <section className="ride-form-section">
      <p className="eyebrow">VEHICLE</p>
      <button
        className="ride-button"
        type="button"
        disabled={saving || loadingDefaultVehicle}
        onClick={() => void useDefaultVehicle()}
      >
        {loadingDefaultVehicle ? "Loading saved vehicle…" : "Use my saved vehicle"}
      </button>
      {defaultVehicleAvailable ? (
        <label className="ride-field">
          <input
            type="checkbox"
            checked={copyDefaultVehiclePhoto}
            onChange={(event) => setCopyDefaultVehiclePhoto(event.target.checked)}
          />
          Copy the saved vehicle photo into this offer
        </label>
      ) : null}
      <div className="ride-form__grid">
        <label className="ride-field">
          <span>Vehicle make</span>
          <input
            value={vehicleMake}
            onChange={(event) => {
              setRegisteredVehicleReviewedAt(undefined);
              setVehicleMake(event.target.value);
            }}
          />
        </label>
        <label className="ride-field">
          <span>Vehicle model</span>
          <input
            value={vehicleModel}
            onChange={(event) => {
              setRegisteredVehicleReviewedAt(undefined);
              setVehicleModel(event.target.value);
            }}
          />
        </label>
        <label className="ride-field">
          <span>Vehicle year</span>
          <input
            type="number"
            inputMode="numeric"
            min="1886"
            max={new Date().getFullYear() + 1}
            value={vehicleYear}
            onChange={(event) => {
              setRegisteredVehicleReviewedAt(undefined);
              setVehicleYear(event.target.value);
            }}
          />
        </label>
        <label className="ride-field">
          <span>Vehicle color</span>
          <input
            value={vehicleColor}
            onChange={(event) => {
              setRegisteredVehicleReviewedAt(undefined);
              setVehicleColor(event.target.value);
            }}
          />
        </label>
      </div>
      {!editing ? (
        <label className="ride-field">
          <span>Optional vehicle photo</span>
          <input
            ref={vehiclePhotoInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            onChange={(event) => {
              setCopyDefaultVehiclePhoto(false);
              setVehiclePhotoFile(event.target.files?.[0] ?? null);
            }}
          />
          {vehiclePhotoFile ? <span>{vehiclePhotoFile.name} selected</span> : null}
          {vehiclePhotoPreview ? (
            <img
              className="ride-photo-preview"
              src={vehiclePhotoPreview}
              alt="Selected vehicle preview"
            />
          ) : null}
          {vehiclePhotoFile ? (
            <button
              className="ride-button"
              type="button"
              disabled={saving}
              onClick={() => {
                setVehiclePhotoFile(null);
                if (vehiclePhotoInput.current) vehiclePhotoInput.current.value = "";
              }}
            >
              Remove selected photo
            </button>
          ) : null}
        </label>
      ) : null}
    </section>
  );
}
