import { Suspense, useMemo, useState } from "react";
import { lazyWithReload } from "@hooma/ui/lazy";
import type { RideDestinationInput } from "@hooma/contracts/rides";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { placeLabel, RideApprovedPlaceSelect, useApprovedPlaces } from "./RideApprovedPlaceSelect";
import { RideChoiceSwitch } from "./RideChoiceSwitch";
import { RideEventSelect } from "./RideEventSelect";
import { reverseLocation } from "../maps/location-api";
import { createRideApi } from "./api";
import { emptyDestination, type DestinationFormState } from "./ride-view-model";

const OsmLocationPicker = lazyWithReload(() =>
  import("../maps/OsmLocationPicker").then((module) => ({ default: module.OsmLocationPicker })),
);

type DestinationChange = (destination: DestinationFormState) => void;

/**
 * The one venue-choice transition. Choosing the active option keeps its value; a real switch keeps
 * nothing that belonged to the previous option. Every venue choice in a destination uses it.
 */
function switchVenue(
  current: DestinationFormState,
  next: DestinationFormState["type"],
): DestinationFormState {
  return current.type === next ? current : { ...emptyDestination, type: next };
}

/** A map point confirmed with the existing picker. Destinations and stadium pickups both store this. */
type ConfirmedMapPoint = { readonly latitude: number; readonly longitude: number };

/**
 * The one destination control for a Ride request or offer. Its policy selects the endpoint rules:
 * "placeOrEvent" for HOOMA Places, "pitchOrStadium" for a Match Day To The Game venue, and no
 * policy for an ordinary destination: one "Address or approved place" field with a MAP action.
 */
export function RideDestinationFields({
  destination,
  onChange,
  destinationPolicy,
  footballScoped = false,
  publicMapNotice = false,
  destinationLabel = "Address or approved place",
}: {
  readonly destination: DestinationFormState;
  readonly onChange: DestinationChange;
  /** "placeOrEvent": a HOOMA Places endpoint. "pitchOrStadium": a Match Day To The Game venue. */
  readonly destinationPolicy?: "placeOrEvent" | "pitchOrStadium" | undefined;
  /** A football-scoped (MATCHDAY) ordinary entry also offers its eligible Watch football event. */
  readonly footballScoped?: boolean;
  /** Ride offers publish their confirmed destination on the public map; requests do not. */
  readonly publicMapNotice?: boolean;
  /** The ordinary field's prompt, when a shortcut words the same endpoint differently. */
  readonly destinationLabel?: string | undefined;
}) {
  if (destinationPolicy === "placeOrEvent")
    return <PlaceOrEventDestination destination={destination} onChange={onChange} />;
  if (destinationPolicy === "pitchOrStadium")
    return <PitchOrStadiumDestination destination={destination} onChange={onChange} />;
  if (footballScoped)
    return (
      <FootballScopedDestination
        destination={destination}
        onChange={onChange}
        publicMapNotice={publicMapNotice}
        label={destinationLabel}
      />
    );
  return (
    <OrdinaryDestination
      destination={destination}
      onChange={onChange}
      publicMapNotice={publicMapNotice}
      label={destinationLabel}
    />
  );
}

/**
 * An ordinary destination inside a football-scoped entry: the address or approved place field,
 * or one eligible Watch football event. The address field and its MAP action are unchanged.
 */
function FootballScopedDestination({
  destination,
  onChange,
  publicMapNotice,
  label,
}: {
  readonly destination: DestinationFormState;
  readonly onChange: DestinationChange;
  readonly publicMapNotice: boolean;
  readonly label: string;
}) {
  const isEvent = destination.type === "EVENT";
  return (
    <>
      <RideChoiceSwitch
        label="Football destination"
        selectedId={isEvent ? "EVENT" : "ADDRESS"}
        options={[
          { id: "ADDRESS", title: label },
          { id: "EVENT", title: "Watch football event" },
        ]}
        onSelect={(id) => {
          if ((id === "EVENT") === isEvent) return;
          onChange(
            id === "EVENT" ? { ...emptyDestination, type: "EVENT" } : { ...emptyDestination },
          );
        }}
      />
      {isEvent ? (
        <RideEventSelect
          source="watch"
          label="Watch football event"
          value={destination.eventId}
          onChange={(eventItem) => onChange({ ...destination, eventId: eventItem?.id ?? "" })}
        />
      ) : (
        <OrdinaryDestination
          destination={destination}
          onChange={onChange}
          publicMapNotice={publicMapNotice}
          label={label}
        />
      )}
    </>
  );
}

function PlaceOrEventDestination({
  destination,
  onChange,
}: {
  readonly destination: DestinationFormState;
  readonly onChange: DestinationChange;
}) {
  const type = destination.type === "EVENT" ? "EVENT" : "PLACE";

  return (
    <>
      <RideChoiceSwitch
        label="HOOMA Places destination"
        selectedId={type}
        options={[
          { id: "PLACE", title: "Approved place" },
          { id: "EVENT", title: "Published event" },
        ]}
        onSelect={(id) => onChange(switchVenue(destination, id === "EVENT" ? "EVENT" : "PLACE"))}
      />
      {type === "EVENT" ? (
        <RideEventSelect
          source="published"
          label="Published event"
          value={destination.eventId}
          onChange={(eventItem) => onChange({ ...destination, eventId: eventItem?.id ?? "" })}
        />
      ) : (
        <RideApprovedPlaceSelect
          source="places"
          label="Approved place"
          value={destination.placeId}
          onChange={(place) => onChange({ ...destination, placeId: place?.id ?? "" })}
        />
      )}
    </>
  );
}

/** A Match Day To The Game venue: a registered pitch, a published watch event, or a located stadium. */
function PitchOrStadiumDestination({
  destination,
  onChange,
}: {
  readonly destination: DestinationFormState;
  readonly onChange: DestinationChange;
}) {
  return (
    <>
      <label className="play-field">
        <span>Destination</span>
        <select
          className="play-input"
          value={destination.type}
          onChange={(event) =>
            onChange(switchVenue(destination, event.target.value as RideDestinationInput["type"]))
          }
        >
          <option value="PLACE">HOOMA Pitches</option>
          <option value="EVENT">Watch football event</option>
          <option value="CUSTOM">Stadium</option>
        </select>
      </label>
      {destination.type === "EVENT" ? (
        <RideEventSelect
          source="watch"
          label="Watch football event"
          value={destination.eventId}
          onChange={(eventItem) => onChange({ ...destination, eventId: eventItem?.id ?? "" })}
        />
      ) : null}
      {destination.type === "PLACE" ? (
        <RideApprovedPlaceSelect
          source="pitches"
          label="Select football pitch"
          value={destination.placeId}
          onChange={(place) => onChange({ ...destination, placeId: place?.id ?? "" })}
        />
      ) : null}
      {destination.type === "CUSTOM" ? (
        <AddressField
          label="Stadium name or location"
          publicDestination
          text={destination.customDestinationLabel}
          location={destination.customDestinationLocation}
          onTextChange={(value) =>
            onChange({
              ...destination,
              customDestinationLabel: value,
              customDestinationLocation: null,
            })
          }
          onLocationConfirm={(point, confirmedLabel) =>
            onChange({
              ...emptyDestination,
              type: "CUSTOM",
              customDestinationLabel: confirmedLabel,
              customDestinationLocation: point,
            })
          }
        />
      ) : null}
    </>
  );
}

/**
 * The single "Address or approved place" field with its MAP action. Focusing it lists the approved
 * HOOMA places that match the text; choosing one stores that canonical Place. "Search entered
 * address" opens the existing map picker, and any other typed text is a custom address.
 */
function OrdinaryDestination({
  destination,
  onChange,
  publicMapNotice,
  label,
}: {
  readonly destination: DestinationFormState;
  readonly onChange: DestinationChange;
  readonly publicMapNotice: boolean;
  readonly label: string;
}) {
  const { places } = useApprovedPlaces("places");

  // A stored Published event (an existing reference) keeps its own selector until it is replaced.
  if (destination.type === "EVENT") {
    return (
      <>
        <RideEventSelect
          source="published"
          label="Published event"
          value={destination.eventId}
          onChange={(eventItem) => onChange({ ...destination, eventId: eventItem?.id ?? "" })}
        />
        <button
          type="button"
          className="ride-action"
          onClick={() => onChange({ ...emptyDestination })}
        >
          Use an address or approved place instead
        </button>
      </>
    );
  }

  const selectedPlace =
    destination.type === "PLACE" ? places.find((place) => place.id === destination.placeId) : null;
  const text =
    destination.type === "PLACE"
      ? selectedPlace
        ? placeLabel(selectedPlace)
        : ""
      : destination.customDestinationLabel;

  return (
    <>
      <AddressField
        label={label}
        publicDestination
        text={text}
        location={destination.type === "PLACE" ? null : destination.customDestinationLocation}
        onTextChange={(value) =>
          onChange({
            ...emptyDestination,
            type: "CUSTOM",
            customDestinationLabel: value,
            customDestinationLocation: null,
          })
        }
        onLocationConfirm={(point, confirmedLabel) =>
          onChange({
            ...emptyDestination,
            type: "CUSTOM",
            customDestinationLabel: confirmedLabel,
            customDestinationLocation: point,
          })
        }
        places={places}
        onSelectPlace={(place) =>
          onChange({ ...emptyDestination, type: "PLACE", placeId: place.id })
        }
        showMap={destination.type !== "PLACE"}
      />
      {publicMapNotice && destination.type === "CUSTOM" ? (
        <p>
          The confirmed destination is visible on the public map. Pickup and meeting points remain
          private.
        </p>
      ) : null}
    </>
  );
}

/**
 * One text field with its MAP action, shared by destinations and stadium pickups. Optional approved
 * places appear as suggestions while the field is focused. The map picker is the existing one,
 * prefilled with the typed text; a failed address search never blocks choosing a map point.
 */
export function AddressField({
  label,
  text,
  location,
  onTextChange,
  onLocationConfirm,
  places,
  onSelectPlace,
  showMap = true,
  publicDestination = false,
  prefillSearch = true,
  preserveLabelOnMove = true,
}: {
  readonly label: string;
  readonly text: string;
  readonly location: ConfirmedMapPoint | null | undefined;
  readonly onTextChange: (value: string) => void;
  readonly onLocationConfirm: (point: ConfirmedMapPoint, confirmedLabel: string) => void;
  readonly places?: readonly PublicPlaceSummary[];
  readonly onSelectPlace?: (place: PublicPlaceSummary) => void;
  readonly showMap?: boolean;
  /**
   * An explicitly public map destination (every Ride destination point is public). Only then are selected
   * points described through the shared geocoder; private pickups never set it and are never sent.
   */
  readonly publicDestination?: boolean;
  /** Public destinations keep their text as the search and their label on a pin move; a private point passes false for both. */
  readonly prefillSearch?: boolean;
  readonly preserveLabelOnMove?: boolean;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const rideApi = useMemo(() => createRideApi(transport), [transport]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const query = text.trim().toLowerCase();
  const matches = (places ?? [])
    .filter((place) => !query || placeLabel(place).toLowerCase().includes(query))
    .slice(0, 6);

  function changeText(value: string) {
    setPickerOpen(false);
    setSuggestionsOpen(true);
    onTextChange(value);
  }

  return (
    <div
      className="ride-address-field"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setSuggestionsOpen(false);
      }}
    >
      <label className="play-field">
        <span>{label}</span>
        <div className="ride-address-field__row">
          <input
            className="play-input"
            value={text}
            onFocus={() => setSuggestionsOpen(true)}
            onChange={(event) => changeText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setSuggestionsOpen(false);
            }}
            placeholder="Address, landmark or approved place"
            required
          />
          {showMap ? (
            <button
              type="button"
              className="ride-action ride-address-field__map"
              onClick={() => {
                setSuggestionsOpen(false);
                setPickerOpen(true);
              }}
            >
              MAP
            </button>
          ) : null}
        </div>
      </label>
      {suggestionsOpen && places ? (
        <div className="ride-place-suggestions">
          {matches.length ? <p className="eyebrow">HOOMA PLACES</p> : null}
          {matches.map((place) => (
            <button
              type="button"
              className="ride-place-suggestion"
              key={place.id}
              // Keeps focus in the field until the choice is made, so the list does not close first.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setSuggestionsOpen(false);
                onSelectPlace?.(place);
              }}
            >
              <strong>{place.name}</strong>
              <span>
                {[place.houma ?? place.city, "Approved place"].filter(Boolean).join(" · ")}
              </span>
            </button>
          ))}
          {text.trim() ? (
            <button
              type="button"
              className="ride-place-suggestion"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setSuggestionsOpen(false);
                setPickerOpen(true);
              }}
            >
              <strong>Search entered address</strong>
            </button>
          ) : null}
        </div>
      ) : null}
      {showMap && location ? (
        <p>Map location confirmed. Changing the address clears it. Please choose it again.</p>
      ) : null}
      {pickerOpen ? (
        <Suspense fallback={<p>Loading map…</p>}>
          <OsmLocationPicker
            initial={location ?? null}
            initialLabel={text}
            prefillSearch={prefillSearch}
            searchLocations={rideApi.searchLocations}
            {...(publicDestination
              ? {
                  lookupAddress: (point: ConfirmedMapPoint, signal: AbortSignal) =>
                    reverseLocation(transport, point, signal),
                  automaticAddressByDefault: true,
                }
              : {})}
            preserveLabelOnMove={preserveLabelOnMove}
            labelMaxLength={160}
            searchErrorMessage={(reason) =>
              protectedError(
                reason,
                "Address search is unavailable. Choose a map point or use GPS.",
              )
            }
            onCancel={() => setPickerOpen(false)}
            onConfirm={(point, confirmedLabel) => {
              onLocationConfirm(point, confirmedLabel);
              setPickerOpen(false);
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
