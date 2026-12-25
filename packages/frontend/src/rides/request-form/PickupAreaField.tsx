import { useState } from "react";
import { AddressField } from "../RideDestinationFields";
import { placeLabel, useApprovedPlaces } from "../RideApprovedPlaceSelect";
import { pickupFromPlace } from "./pickup";
import type { useRequestPickup } from "./useRequestPickup";
import { useTownName } from "./useTownName";

/**
 * The passenger's pickup, entered like an address: typed, chosen from HOOMA places or picked on
 * the map. A typed area is public as written. A chosen spot stays private and only its town shows.
 */
export function PickupAreaField({
  pickup,
  oneDriver,
}: {
  readonly pickup: ReturnType<typeof useRequestPickup>;
  /** The request goes to one driver, not to a public list. */
  readonly oneDriver: boolean;
}) {
  const { places } = useApprovedPlaces("places", true);
  const town = useTownName();
  // A point whose town is unknown asks for the area name, and keeps asking while it is typed.
  const [namedByMap, setNamedByMap] = useState(true);

  return (
    <>
      <AddressField
        label="Pickup area"
        text={pickup.addressText}
        location={pickup.location}
        places={places}
        describePoints
        prefillSearch={false}
        preserveLabelOnMove={false}
        onTextChange={(value) => {
          town.cancel();
          pickup.setAddressText(value);
          pickup.setAreaLabel(value);
          pickup.setLocation(null);
        }}
        onSelectPlace={(place) => {
          town.cancel();
          const chosen = pickupFromPlace(place);
          pickup.setAddressText(placeLabel(place));
          pickup.setAreaLabel(chosen.areaLabel);
          pickup.setLocation(chosen.location);
          setNamedByMap(true);
        }}
        onLocationConfirm={(point, confirmedLabel) => {
          pickup.setAddressText(confirmedLabel);
          pickup.setAreaLabel("");
          pickup.setLocation({
            label: confirmedLabel,
            latitude: point.latitude,
            longitude: point.longitude,
          });
          setNamedByMap(false);
          void town.name(point, (found) => {
            pickup.setAreaLabel(found);
            setNamedByMap(true);
          });
        }}
      />
      {pickup.location && !town.naming ? (
        namedByMap && pickup.areaLabel ? (
          <small>Others see only: {pickup.areaLabel}</small>
        ) : (
          <label className="play-field">
            <span>Public area name</span>
            <input
              className="play-input"
              value={pickup.areaLabel}
              onChange={(event) => pickup.setAreaLabel(event.target.value)}
              placeholder="Neighbourhood or town"
              required
            />
          </label>
        )
      ) : null}
      {pickup.location ? null : (
        <small>
          {oneDriver ? "The driver sees the text you type." : "Typed text is shown publicly."} Use
          MAP or a HOOMA place to keep the exact spot private.
        </small>
      )}
    </>
  );
}
