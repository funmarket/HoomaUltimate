import type { useOfferVehicle } from "./useOfferVehicle";

export function OfferVehicleFields({
  vehicle,
  editing,
  saving,
}: {
  readonly vehicle: ReturnType<typeof useOfferVehicle>;
  readonly editing: boolean;
  readonly saving: boolean;
}) {
  return (
    <section className="ride-group">
      <h2 className="ride-heading">Vehicle</h2>
      <button
        className="ride-button"
        type="button"
        disabled={saving || vehicle.loadingDefault}
        onClick={() => void vehicle.useDefault()}
      >
        {vehicle.loadingDefault ? "Loading saved vehicle…" : "Use my saved vehicle"}
      </button>
      {vehicle.defaultPhotoAvailable ? (
        <label className="ride-check">
          <input
            type="checkbox"
            checked={vehicle.copyDefaultPhoto}
            onChange={(event) => vehicle.setCopyDefaultPhoto(event.target.checked)}
          />
          Copy the saved vehicle photo into this offer
        </label>
      ) : null}
      <div className="ride-field-row">
        <label className="play-field">
          <span>Vehicle make</span>
          <input
            className="play-input"
            value={vehicle.make}
            onChange={(event) => vehicle.setMake(event.target.value)}
          />
        </label>
        <label className="play-field">
          <span>Vehicle model</span>
          <input
            className="play-input"
            value={vehicle.model}
            onChange={(event) => vehicle.setModel(event.target.value)}
          />
        </label>
        <label className="play-field">
          <span>Vehicle year</span>
          <input
            className="play-input"
            type="number"
            inputMode="numeric"
            min="1886"
            max={new Date().getFullYear() + 1}
            value={vehicle.year}
            onChange={(event) => vehicle.setYear(event.target.value)}
          />
        </label>
        <label className="play-field">
          <span>Vehicle color</span>
          <input
            className="play-input"
            value={vehicle.color}
            onChange={(event) => vehicle.setColor(event.target.value)}
          />
        </label>
      </div>
      {!editing ? (
        <label className="play-field">
          <span>Optional vehicle photo</span>
          <input
            ref={vehicle.photoInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            onChange={(event) => {
              vehicle.setCopyDefaultPhoto(false);
              vehicle.setPhotoFile(event.target.files?.[0] ?? null);
            }}
          />
          {vehicle.photoFile ? <span>{vehicle.photoFile.name} selected</span> : null}
          {vehicle.photoPreview ? (
            <img
              className="ride-card__photo"
              src={vehicle.photoPreview}
              alt="Selected vehicle preview"
            />
          ) : null}
          {vehicle.photoFile ? (
            <button
              className="ride-button"
              type="button"
              disabled={saving}
              onClick={() => {
                vehicle.setPhotoFile(null);
                if (vehicle.photoInput.current) vehicle.photoInput.current.value = "";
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
