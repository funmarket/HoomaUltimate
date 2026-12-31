import { useRef, useState } from "react";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type { RidePrivateLocation } from "@hooma/contracts/rides";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { AddressField } from "./AddressField";
import { placeLabel } from "./RideApprovedPlaceSelect";
import { pickupFromPlace } from "./request-form/pickup";
import { rideAreaFromCandidate } from "./ride-area-label";
import { useHoomaTranslation } from "@hooma/ui";

/** One end or stop of a Ride: what the member typed or chose, the area others see, the exact spot. */
export interface AreaSpot {
  readonly addressText: string;
  readonly areaLabel: string;
  readonly location: RidePrivateLocation | null;
}

/**
 * A spot entered like an address: typed, chosen from HOOMA places or picked on the map. Typed text
 * is the public area as written. A chosen spot stays private and only its city/country shows.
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
  const { language } = useHoomaTranslation("common");
  const areaEdited = useRef(false);
  // A point whose town is unknown asks for the area name, and keeps asking while it is typed.
  const [named, setNamed] = useState(true);
  // A map point is announced before its resolved address; retain any manually edited area.
  const now = useRef({ location: spot.location, areaLabel: spot.areaLabel, onChange });
  now.current = { location: spot.location, areaLabel: spot.areaLabel, onChange };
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
          areaEdited.current = false;
          onChange({ addressText: value, areaLabel: value, location: null });
        }}
        onSelectPlace={(place) => {
          areaEdited.current = false;
          setNamed(true);
          onChange({ addressText: placeLabel(place), ...pickupFromPlace(place) });
        }}
        onLocationConfirm={(point, found, candidate) => {
          const next = { addressText: found, location: { ...point, label: found } };
          const known = now.current.location;
          const samePoint =
            known?.latitude === point.latitude && known.longitude === point.longitude;
          const area = rideAreaFromCandidate(candidate, language);
          const areaLabel = maxLength ? area.slice(0, maxLength) : area;
          if (!samePoint) {
            areaEdited.current = false;
            setNamed(Boolean(areaLabel));
            now.current.onChange({ ...next, areaLabel });
            return;
          }
          if (!areaEdited.current && !now.current.areaLabel && areaLabel) {
            setNamed(true);
            now.current.onChange({ ...next, areaLabel });
          } else now.current.onChange(next);
        }}
      />
      {!location ? <small>{hint}</small> : null}
      {location && named && areaLabel ? (
        <small className="ride-area-seen">
          <span>Others see only: {areaLabel}</span>
          <button
            type="button"
            className="ride-link"
            onClick={() => {
              areaEdited.current = true;
              setNamed(false);
            }}
          >
            Change
          </button>
        </small>
      ) : null}
      {location && !(named && areaLabel) ? (
        <label className="play-field">
          <span>Public area name</span>
          <input
            className="play-input"
            value={areaLabel}
            maxLength={maxLength ?? 160}
            onChange={(event) => {
              areaEdited.current = true;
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
