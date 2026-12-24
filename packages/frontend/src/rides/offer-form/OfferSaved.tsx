import { Link } from "react-router-dom";
import { useState } from "react";
import type { RideOfferForOwner } from "@hooma/contracts/rides";
import type { createRideApi } from "../api";
import { RideCompensationBadge } from "../RideCompensationBadge";
import { RideVehiclePhotoPanel } from "../RideVehiclePhotoPanel";
import { destinationLabel } from "../ride-view-model";

/** What the driver sees once an offer is stored, with the vehicle photo still editable. */
export function OfferSaved({
  api,
  offer,
  editing,
  error,
  uploadingPhoto,
  initialPhoto,
  createAnotherHref,
  onPhotoChange,
}: {
  readonly api: ReturnType<typeof createRideApi>;
  readonly offer: RideOfferForOwner;
  readonly editing: boolean;
  readonly error: string;
  readonly uploadingPhoto: boolean;
  readonly initialPhoto: File | null;
  readonly createAnotherHref: string;
  readonly onPhotoChange: (hasPhoto: boolean) => void;
}) {
  const [photoRevision, setPhotoRevision] = useState(0);
  return (
    <section className="ride-created panel">
      <p className="eyebrow">{editing ? "RIDE OFFER UPDATED" : "RIDE OFFER CREATED"}</p>
      <h2>{destinationLabel(offer.destination)}</h2>
      <RideCompensationBadge terms={offer.compensationTerms} />
      {offer.hasVehiclePhoto ? (
        <img
          className="ride-photo-preview"
          src={`${api.offerPhotoUrl(offer.id)}?v=${photoRevision}`}
          alt="Vehicle photo"
        />
      ) : null}
      {error ? <p className="ride-state panel error">{error}</p> : null}
      <p>
        {editing
          ? "Your existing Ride offer was updated. Passenger activity stays attached to this same offer."
          : "Your offer is live. You can add or replace the vehicle photo now."}
      </p>
      {uploadingPhoto ? (
        <p className="ride-state">Saving the selected vehicle photo…</p>
      ) : (
        <RideVehiclePhotoPanel
          offerId={offer.id}
          hasVehiclePhoto={offer.hasVehiclePhoto}
          initialFile={initialPhoto}
          onPhotoChange={(hasPhoto) => {
            setPhotoRevision((value) => value + 1);
            onPhotoChange(hasPhoto);
          }}
        />
      )}
      <div className="ride-actions">
        <Link className="ride-action ride-action--primary" to={`/rides/offers/${offer.id}`}>
          Manage offer
        </Link>
        <Link className="ride-action" to={editing ? "/rides/mine" : createAnotherHref}>
          {editing ? "Back to My Rides" : "Create another"}
        </Link>
      </div>
    </section>
  );
}
