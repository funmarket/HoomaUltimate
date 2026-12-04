import { RidePrivateLocationSelector } from "./RidePrivateLocationSelector";
import { RideProductCompensation } from "./RideProductCompensation";
import { RideProductDestination } from "./RideProductDestination";
import { RideProductOfferFields } from "./RideProductOfferFields";
import { RideProductRequestAudience } from "./RideProductRequestAudience";
import type { RideProductDraft } from "./ride-product-draft";

type EditableRideFields = Partial<Omit<RideProductDraft, "productId" | "actor" | "ownerDates">>;

type RideProductFormFieldsProps = {
  readonly draft: RideProductDraft;
  readonly onChange: (draft: RideProductDraft) => void;
  readonly disabled?: boolean;
  readonly photo?: File | null;
  readonly onPhotoChange?: (file: File | null) => void;
};

export function RideProductFormFields({
  draft,
  onChange,
  disabled = false,
  photo = null,
  onPhotoChange,
}: RideProductFormFieldsProps) {
  const offer = draft.actor === "OFFER";
  const update = (patch: EditableRideFields) => onChange({ ...draft, ...patch });
  return (
    <fieldset className="ride-product-fields" aria-label="Ride details" disabled={disabled}>
      <section className="ride-form-section">
        <h2 className="eyebrow">Trip</h2>
        <RideProductDestination
          product={draft.productId}
          value={draft.destination}
          onChange={(destination) => update({ destination })}
          disabled={disabled}
        />
        <label className="ride-field">
          <span>{offer ? "Origin area" : "Pickup area"}</span>
          <input
            value={draft.areaLabel}
            onChange={(event) => update({ areaLabel: event.target.value })}
            placeholder="Neighborhood or nearby landmark"
            maxLength={160}
            required
          />
        </label>
        <small>
          Only this approximate area is shared. Keep exact addresses in the private selector.
        </small>
        <RidePrivateLocationSelector
          title={offer ? "Exact driver origin" : "Private pickup point"}
          value={draft.privateLocation}
          onChange={(privateLocation) => update({ privateLocation })}
        />
        <div className="ride-form__grid">
          <label className="ride-field">
            <span>{offer ? "Departure time" : "Desired departure"}</span>
            <input
              type="datetime-local"
              value={draft.departureAt}
              onChange={(event) => update({ departureAt: event.target.value })}
              required
            />
          </label>
          <label className="ride-field">
            <span>{offer ? "Total seats" : "Passengers"}</span>
            <input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={draft.seats}
              onChange={(event) => update({ seats: event.target.value })}
              required
            />
          </label>
          {!offer ? (
            <label className="ride-field">
              <span>Request expires</span>
              <input
                type="datetime-local"
                value={draft.expiryAt}
                onChange={(event) => update({ expiryAt: event.target.value })}
                required
              />
            </label>
          ) : null}
        </div>
      </section>
      <RideProductCompensation
        product={draft.productId}
        actor={draft.actor}
        value={draft.compensation}
        onChange={(compensation) => update({ compensation })}
      />
      {offer ? (
        <RideProductOfferFields
          draft={draft}
          update={update}
          photo={photo}
          onPhotoChange={onPhotoChange}
        />
      ) : (
        <RideProductRequestAudience
          value={draft.audience}
          savedLabel={draft.audienceLabel}
          onChange={(audience, audienceLabel) => update({ audience, audienceLabel })}
        />
      )}
      <section className="ride-form-section">
        <h2 className="eyebrow">Details</h2>
        <label className="ride-field">
          <span>Note</span>
          <textarea
            value={draft.note}
            onChange={(event) => update({ note: event.target.value })}
            maxLength={1200}
            rows={3}
          />
        </label>
      </section>
    </fieldset>
  );
}
