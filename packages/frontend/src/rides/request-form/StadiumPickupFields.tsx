import { useRef } from "react";
import { AddressField } from "../RideDestinationFields";
import type { useRequestPickup } from "./useRequestPickup";
import { useTownName } from "./useTownName";

/** A Match Day stadium pickup: its private location, and the public area on its own. */
export function StadiumPickupFields({
  pickup,
}: {
  readonly pickup: ReturnType<typeof useRequestPickup>;
}) {
  const town = useTownName();
  // An area the map filled may be replaced by the next map choice; a typed one is never touched.
  const filledArea = useRef("");
  const areaRef = useRef(pickup.areaLabel);
  areaRef.current = pickup.areaLabel;

  const fillArea = (found: string) => {
    const current = areaRef.current.trim();
    if (current && current !== filledArea.current) return;
    filledArea.current = found;
    pickup.setAreaLabel(found);
  };

  return (
    <>
      <AddressField
        label="Stadium name or location"
        text={pickup.addressText}
        location={pickup.location}
        describePoints
        prefillSearch={false}
        preserveLabelOnMove={false}
        onTextChange={(value) => {
          pickup.setAddressText(value);
          pickup.setLocation(null);
        }}
        onLocationConfirm={(point, confirmedLabel) => {
          pickup.setAddressText(confirmedLabel);
          pickup.setLocation({
            label: confirmedLabel,
            latitude: point.latitude,
            longitude: point.longitude,
          });
          void town.name(point, fillArea);
        }}
      />
      <label className="play-field">
        <span>Pickup area</span>
        <input
          className="play-input"
          value={pickup.areaLabel}
          onChange={(event) => pickup.setAreaLabel(event.target.value)}
          placeholder="Neighbourhood or town"
          required
        />
      </label>
      <small>Only this general area is public. The stadium location stays private.</small>
    </>
  );
}
