import { useRef, useState } from "react";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type { RidePrivateLocation } from "@hooma/contracts/rides";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { AddressField } from "./AddressField";
import { placeLabel } from "./RideApprovedPlaceSelect";
import { pickupFromPlace } from "./request-form/pickup";
import { useTownName } from "./useTownName";

/** One end or stop of a Ride: what the member typed or chose, the area others see, the exact spot. */
export interface AreaSpot {
  readonly addressText: string;
  readonly areaLabel: string;
  readonly location: RidePrivateLocation | null;
}

/**
 * A spot entered like an address: typed, chosen from HOOMA places or picked on the map. Typed text
 * is the public area as written. A chosen spot stays private and only its town shows.
 */
export function PublicAreaField({
  label,
  spot,
  near,
  onChange,
  places,
  hint,
  maxLength,
}: {
  readonly label: string;
  readonly spot: AreaSpot;
  readonly near?: GeographicCoordinates | null | undefined;
  readonly onChange: (change: Partial<AreaSpot>) => void;
  readonly places?: readonly PublicPlaceSummary[];
  /** Who sees typed text, until an exact spot is chosen. */
  readonly hint: string;
  readonly maxLength?: number;
}) {
  const town = useTownName();
  // A point whose town is unknown asks for the area name, and keeps asking while it is typed.
  const [named, setNamed] = useState(true);
  // A map point's address and town are answered later, so they meet the field as it is then.
  const now = useRef({ location: spot.location, onChange });
  now.current = { location: spot.location, onChange };
  const { location, areaLabel } = spot;

  return (
    <>
      <AddressField
        label={label}
        text={spot.addressText}
        location={location}
        near={near}
        {...(places ? { places } : {})}
        {...(maxLength ? { maxLength } : {})}
        keepTypedName={false}
        onTextChange={(value) => {
          town.cancel();
          onChange({ addressText: value, areaLabel: value, location: null });
        }}
        onSelectPlace={(place) => {
          town.cancel();
          setNamed(true);
          onChange({ addressText: placeLabel(place), ...pickupFromPlace(place) });
        }}
        onLocationConfirm={(point, found) => {
          const next = { addressText: found, location: { ...point, label: found } };
          const known = now.current.location;
          if (known?.latitude === point.latitude && known.longitude === point.longitude)
            return now.current.onChange(next);
          setNamed(false);
          onChange({ ...next, areaLabel: "" });
          void town.name(point, (area) => {
            now.current.onChange({ areaLabel: maxLength ? area.slice(0, maxLength) : area });
            setNamed(true);
          });
        }}
      />
      {!location ? <small>{hint}</small> : null}
      {location && !town.naming && named && areaLabel ? (
        <small className="ride-area-seen">
          <span>Others see only: {areaLabel}</span>
          <button type="button" className="ride-link" onClick={() => setNamed(false)}>
            Change
          </button>
        </small>
      ) : null}
      {location && !town.naming && !(named && areaLabel) ? (
        <label className="play-field">
          <span>Public area name</span>
          <input
            className="play-input"
            value={areaLabel}
            {...(maxLength ? { maxLength } : {})}
            onChange={(event) => {
              setNamed(false);
              onChange({ areaLabel: event.target.value });
            }}
            placeholder="Neighbourhood or town"
            required
          />
        </label>
      ) : null}
    </>
  );
}
