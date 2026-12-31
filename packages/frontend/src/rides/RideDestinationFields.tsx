import type { RideDestinationInput } from "@hooma/contracts/rides";
import { AddressField } from "./AddressField";
import { placeLabel, RideApprovedPlaceSelect, useApprovedPlaces } from "./RideApprovedPlaceSelect";
import { RideChoiceSwitch } from "./RideChoiceSwitch";
import { RideEventSelect } from "./RideEventSelect";
import { emptyDestination, type DestinationFormState } from "./ride-view-model";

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
          showResolvedArea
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
 * The single "Address or approved place" box. Choosing a listed HOOMA place stores that canonical
 * Place; a listed address or a map point stores its point; any other typed text is a custom address.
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
          className="ride-button"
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
        showResolvedArea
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
        <p className="play-hint">
          The confirmed destination is visible on the public map. Pickup and meeting points remain
          private.
        </p>
      ) : null}
    </>
  );
}
