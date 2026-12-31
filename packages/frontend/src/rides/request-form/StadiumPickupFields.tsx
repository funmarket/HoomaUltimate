import { useRef } from "react";
import { AddressField } from "../AddressField";
import type { useRequestPickup } from "./useRequestPickup";
import { rideAreaFromCandidate } from "../ride-area-label";
import { useHoomaTranslation } from "@hooma/ui";

/** A Match Day stadium pickup: its private location, and the public area on its own. */
export function StadiumPickupFields({
  pickup,
}: {
  readonly pickup: ReturnType<typeof useRequestPickup>;
}) {
  const { language } = useHoomaTranslation("common");
  // An area the map filled may be replaced by the next map choice; a typed one is never touched.
  const filledArea = useRef("");
  const areaRef = useRef(pickup.areaLabel);
  areaRef.current = pickup.areaLabel;

  const fillArea = (found: string) => {
    const current = areaRef.current.trim();
    if (current && current !== filledArea.current) return;
    filledArea.current = found;
    areaRef.current = found;
    pickup.setAreaLabel(found);
  };

  return (
    <>
      <AddressField
        label="Stadium name or location"
        text={pickup.addressText}
        location={pickup.location}
        keepTypedName={false}
        onTextChange={(value) => {
          pickup.setAddressText(value);
          pickup.setLocation(null);
          if (areaRef.current === filledArea.current) fillArea("");
        }}
        onLocationConfirm={(point, confirmedLabel, candidate) => {
          pickup.setAddressText(confirmedLabel);
          pickup.setLocation({
            label: confirmedLabel,
            latitude: point.latitude,
            longitude: point.longitude,
          });
          const area = rideAreaFromCandidate(candidate, language);
          const moved =
            pickup.location?.latitude !== point.latitude ||
            pickup.location?.longitude !== point.longitude;
          if (area || moved) fillArea(area);
        }}
      />
      <label className="play-field">
        <span>Pickup area</span>
        <input
          className="play-input"
          value={pickup.areaLabel}
          onChange={(event) => pickup.setAreaLabel(event.target.value)}
          placeholder="Neighbourhood or town"
          maxLength={160}
          required
        />
      </label>
      <small>Only this general area is public. The stadium location stays private.</small>
    </>
  );
}
