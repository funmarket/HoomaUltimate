import { RideApprovedPlaceSelect } from "../RideApprovedPlaceSelect";
import { RideChoiceSwitch } from "../RideChoiceSwitch";
import { RideEventSelect } from "../RideEventSelect";
import { PickupAreaField } from "./PickupAreaField";
import { StadiumPickupFields } from "./StadiumPickupFields";
import { eventAreaLabel, pickupFromPlace, type PickupMode } from "./pickup";
import type { useRequestPickup } from "./useRequestPickup";

interface PickupFieldsProps {
  readonly pickup: ReturnType<typeof useRequestPickup>;
  readonly direction: "TO" | "FROM";
  readonly matchDayRide: boolean;
  readonly hoomaPlaces: boolean;
  readonly pickMeUp: boolean;
}

/** A venue journey shows its pickup before the destination; an ordinary one after it. */
export function RequestPickupFields({
  part,
  pickup,
  direction,
  matchDayRide,
  hoomaPlaces,
  pickMeUp,
  oneDriver,
}: PickupFieldsProps & {
  readonly part: "venue" | "ordinary";
  readonly oneDriver: boolean;
}) {
  /** The endpoint choices a journey direction offers. Ordinary rides offer none: they keep a private point. */
  const pickupOptions: readonly { readonly id: PickupMode; readonly title: string }[] =
    matchDayRide && direction === "FROM"
      ? [
          { id: "PLACE", title: "HOOMA Pitches" },
          { id: "EVENT", title: "Watch football event" },
          { id: "MANUAL", title: "Stadium" },
        ]
      : hoomaPlaces && direction === "FROM"
        ? [
            { id: "PLACE", title: "Approved place" },
            { id: "EVENT", title: "Published event" },
          ]
        : [];
  const placeSource = matchDayRide ? ("pitches" as const) : ("places" as const);
  const placeLabel = matchDayRide ? "Select football pitch" : "Approved place";
  const eventSource = matchDayRide ? ("watch" as const) : ("published" as const);
  const eventLabelText = matchDayRide ? "Watch football event" : "Published event";

  const pickupSelectors = (
    <>
      {pickup.mode === "PLACE" ? (
        <RideApprovedPlaceSelect
          source={placeSource}
          label={placeLabel}
          value={pickup.placeId}
          requireCoordinates
          onChange={(place) => {
            const chosen = pickupFromPlace(place);
            pickup.setPlaceId(place?.id ?? "");
            pickup.setAreaLabel(chosen.areaLabel);
            pickup.setLocation(chosen.location);
          }}
        />
      ) : null}
      {pickup.mode === "EVENT" ? (
        <RideEventSelect
          source={eventSource}
          label={eventLabelText}
          value={pickup.eventId}
          onChange={(eventItem) => {
            pickup.setEventId(eventItem?.id ?? "");
            pickup.setAreaLabel(eventItem ? eventAreaLabel(eventItem) : "");
            pickup.setLocation(null);
          }}
        />
      ) : null}
    </>
  );
  /** Off The Game (or a HOOMA Places pickup) starts with its venue. */
  const pickupVenue =
    pickupOptions.length > 0 ? (
      <>
        <RideChoiceSwitch
          label={matchDayRide ? "Off The Game pickup" : "Pick up from HOOMA Places"}
          selectedId={pickup.mode}
          options={pickupOptions}
          onSelect={(id) =>
            pickup.chooseMode(pickupOptions.find((option) => option.id === id)?.id ?? pickup.mode)
          }
        />
        {pickupSelectors}
        {pickup.mode === "MANUAL" ? <StadiumPickupFields pickup={pickup} /> : null}
      </>
    ) : null;
  /** An ordinary pickup: one field, separate from the destination. A stored Place or Event is kept until replaced. */
  const ordinaryPickup =
    pickupOptions.length === 0 ? (
      <>
        {pickupSelectors}
        {pickup.mode !== "MANUAL" ? (
          <button type="button" className="ride-action" onClick={() => pickup.chooseMode("MANUAL")}>
            Enter my own pickup area instead
          </button>
        ) : null}
        {pickup.mode === "MANUAL" && !pickMeUp ? (
          <PickupAreaField pickup={pickup} oneDriver={oneDriver} />
        ) : null}
      </>
    ) : null;
  return part === "venue" ? pickupVenue : ordinaryPickup;
}
