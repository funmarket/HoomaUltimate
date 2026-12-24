import { useRef } from "react";
import { useHoomaFrontend } from "../../context";
import { reverseLocation } from "../../maps/location-api";
import { AddressField } from "../RideDestinationFields";
import type { useRequestPickup } from "./useRequestPickup";

/**
 * A pickup the passenger names: an address searched or picked on the map, and the public area.
 * The address stays private; only the area is public, so the map fills it with the town alone.
 */
export function ManualPickupFields({
  pickup,
  label,
  addressRequired = false,
}: {
  readonly pickup: ReturnType<typeof useRequestPickup>;
  readonly label: string;
  readonly addressRequired?: boolean;
}) {
  const { transport } = useHoomaFrontend();
  // An area the map filled may be replaced by the next map choice; a typed one is never touched.
  const filledArea = useRef("");
  const areaRef = useRef(pickup.areaLabel);
  areaRef.current = pickup.areaLabel;

  async function fillArea(point: { readonly latitude: number; readonly longitude: number }) {
    try {
      const found = await reverseLocation(transport, point);
      const town = found?.external?.address.locality;
      const current = areaRef.current.trim();
      if (!town || (current && current !== filledArea.current)) return;
      filledArea.current = town;
      pickup.setAreaLabel(town);
    } catch {
      // The area stays for the passenger to type; the confirmed point is already kept.
    }
  }

  return (
    <>
      <AddressField
        label={label}
        text={pickup.addressText}
        location={pickup.location}
        required={addressRequired}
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
          void fillArea(point);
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
      <small>Only this general area is public. The pickup address stays private.</small>
    </>
  );
}
