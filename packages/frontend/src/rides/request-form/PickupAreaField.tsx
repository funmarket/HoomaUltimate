import { PublicAreaField } from "../PublicAreaField";
import { useApprovedPlaces } from "../RideApprovedPlaceSelect";
import type { useRequestPickup } from "./useRequestPickup";

/** The passenger's own pickup point. */
export function PickupAreaField({
  pickup,
  oneDriver,
}: {
  readonly pickup: ReturnType<typeof useRequestPickup>;
  /** The request goes to one driver, not to a public list. */
  readonly oneDriver: boolean;
}) {
  const { places } = useApprovedPlaces("places", true);
  return (
    <PublicAreaField
      label="Pickup area"
      spot={pickup}
      places={places}
      hint={`${oneDriver ? "The driver sees the text you type." : "Typed text is shown publicly."} Choose an address, a HOOMA place or a MAP point to keep the exact spot private.`}
      onChange={(change) => {
        if (change.addressText !== undefined) pickup.setAddressText(change.addressText);
        if (change.areaLabel !== undefined) pickup.setAreaLabel(change.areaLabel);
        if (change.location !== undefined) pickup.setLocation(change.location);
      }}
    />
  );
}
