import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type { RideContext, RideDestinationInput } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { RideApprovedPlaceSelect } from "./RideApprovedPlaceSelect";
import { RideChoiceSwitch } from "./RideChoiceSwitch";
import { RideEventSelect } from "./RideEventSelect";
import { createRideApi } from "./api";
import { emptyDestination, type DestinationFormState } from "./ride-view-model";

const OsmLocationPicker = lazy(() =>
  import("../maps/OsmLocationPicker").then((module) => ({ default: module.OsmLocationPicker })),
);

export function RideDestinationFields({
  context,
  destination,
  onChange,
  destinationPolicy,
  publicMapNotice = false,
}: {
  readonly context?: RideContext;
  readonly destination: DestinationFormState;
  readonly onChange: (destination: DestinationFormState) => void;
  /**
   * "placeOrEvent": a HOOMA Places destination, an approved Place or a published Event, chosen
   * with a two-option switch. "pitchOrStadium": a Match Day To The Game destination, a registered
   * HOOMA pitch, a published Watch football event or a located stadium.
   */
  readonly destinationPolicy?: "placeOrEvent" | "pitchOrStadium" | undefined;
  /** Ride offers publish their confirmed destination on the public map; requests do not. */
  readonly publicMapNotice?: boolean;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const rideApi = useMemo(() => createRideApi(transport), [transport]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const pitchOrStadium = destinationPolicy === "pitchOrStadium";
  const placeOrEvent = destinationPolicy === "placeOrEvent";
  // Ordinary GENERAL rides offer no Event destination. A stored Event destination stays visible
  // when edited, so an existing reference is never silently replaced.
  const eventDestinationEnabled =
    context !== "GENERAL" || placeOrEvent || destination.type === "EVENT";

  function setType(type: RideDestinationInput["type"]) {
    setPickerOpen(false);
    onChange({ type, eventId: "", placeId: "", customDestinationLabel: "" });
  }

  useEffect(() => {
    if (placeOrEvent && destination.type !== "PLACE" && destination.type !== "EVENT") {
      onChange({ ...emptyDestination, type: "PLACE" });
    }
  }, [destination.type, placeOrEvent, onChange]);

  return (
    <div className="ride-form__destination">
      {placeOrEvent ? (
        <RideChoiceSwitch
          label="HOOMA Places destination"
          selectedId={destination.type === "EVENT" ? "EVENT" : "PLACE"}
          options={[
            { id: "PLACE", title: "Approved place" },
            { id: "EVENT", title: "Published event" },
          ]}
          onSelect={(id) => setType(id === "EVENT" ? "EVENT" : "PLACE")}
        />
      ) : (
        <label className="ride-field">
          <span>Destination type</span>
          <select
            value={destination.type}
            onChange={(event) => setType(event.target.value as RideDestinationInput["type"])}
          >
            <option value="CUSTOM">{pitchOrStadium ? "Stadium" : "Custom destination"}</option>
            {eventDestinationEnabled ? (
              <option value="EVENT">
                {pitchOrStadium ? "Watch football event" : "Published event"}
              </option>
            ) : null}
            <option value="PLACE">{pitchOrStadium ? "HOOMA Pitches" : "Approved place"}</option>
          </select>
        </label>
      )}

      {destination.type === "EVENT" && eventDestinationEnabled ? (
        <RideEventSelect
          source={pitchOrStadium ? "watch" : "published"}
          label={pitchOrStadium ? "Watch football event" : "Published event"}
          value={destination.eventId}
          onChange={(eventItem) => onChange({ ...destination, eventId: eventItem?.id ?? "" })}
        />
      ) : null}

      {destination.type === "PLACE" ? (
        <RideApprovedPlaceSelect
          source={pitchOrStadium ? "pitches" : "places"}
          label={pitchOrStadium ? "HOOMA pitch" : "Approved place"}
          value={destination.placeId}
          onChange={(place) => onChange({ ...destination, placeId: place?.id ?? "" })}
        />
      ) : null}

      {destination.type === "CUSTOM" ? (
        <div>
          <label className="ride-field">
            <span>Destination address or place</span>
            <input
              value={destination.customDestinationLabel}
              onChange={(event) => {
                setPickerOpen(false);
                onChange({
                  ...destination,
                  customDestinationLabel: event.target.value,
                  customDestinationLocation: null,
                });
              }}
              placeholder="Stade Olympique, Fan Zone, derby night..."
              required
            />
          </label>
          <p>
            {destination.customDestinationLocation
              ? "Map location confirmed."
              : "Map location is optional. Choose a point to show it on the map."}
          </p>
          <p>Changing the address clears the confirmed map location. Please choose it again.</p>
          {publicMapNotice ? (
            <p>
              The confirmed destination is visible on the public map. Pickup and meeting points
              remain private.
            </p>
          ) : null}
          <button type="button" className="ride-button" onClick={() => setPickerOpen(true)}>
            Choose on map
          </button>
          {pickerOpen ? (
            <Suspense fallback={<p>Loading map…</p>}>
              <OsmLocationPicker
                initial={destination.customDestinationLocation ?? null}
                initialLabel={destination.customDestinationLabel}
                prefillSearch
                searchLocations={rideApi.searchLocations}
                preserveLabelOnMove
                labelMaxLength={160}
                searchErrorMessage={(reason) =>
                  protectedError(
                    reason,
                    "Address search is unavailable. Choose a map point or use GPS.",
                  )
                }
                onCancel={() => setPickerOpen(false)}
                onConfirm={(point, label) => {
                  onChange({
                    ...destination,
                    customDestinationLabel: label,
                    customDestinationLocation: point,
                  });
                  setPickerOpen(false);
                }}
              />
            </Suspense>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
