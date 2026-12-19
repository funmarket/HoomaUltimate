import type { RidePrivateLocation } from "@hooma/contracts/rides";
import { RideApprovedPlaceSelect } from "./RideApprovedPlaceSelect";
import { RideChoiceSwitch } from "./RideChoiceSwitch";
import { RideEventSelect } from "./RideEventSelect";
import type { PublicEvent } from "@hooma/contracts/events";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { AddressField } from "./RideDestinationFields";
import { RidePrivateLocationSelector } from "./RidePrivateLocationSelector";

/** A HOOMA place used as a pickup: its name, address and map point become the private pickup contract. */
function pickupFromPlace(place: PublicPlaceSummary | null): {
  readonly areaLabel: string;
  readonly location: RidePrivateLocation | null;
} {
  if (!place || place.latitude === null || place.longitude === null) {
    return { areaLabel: "", location: null };
  }
  return {
    areaLabel: place.houma ?? place.city ?? place.name,
    location: {
      label: [place.name, place.address].filter(Boolean).join(", ").slice(0, 240),
      latitude: place.latitude,
      longitude: place.longitude,
    },
  };
}

/** A published Event's public area: its venue's HOOMA or city, else its venue name, else its title. */
function eventAreaLabel(eventItem: PublicEvent): string {
  return eventItem.place?.houma ?? eventItem.place?.city ?? eventItem.venueName ?? eventItem.title;
}

/** The pickup and venue sections of the request form, built from the draft state. */
import type { RideRequestDraft } from "./use-ride-request-draft";

export function buildRequestPickupSections(draft: RideRequestDraft) {
  const {
    direction,
    pickupMode,
    pickupPlaceId,
    setPickupPlaceId,
    pickupEventId,
    setPickupEventId,
    pickMeUpCandidate,
    pickMeUpStatus,
    pickMeUpMessage,
    choosePickupMode,
    locatePickMeUp,
    confirmPickMeUp,
    pickupAreaLabel,
    setPickupAreaLabel,
    pickupLocation,
    setPickupLocation,
    stadiumPickupText,
    setStadiumPickupText,
    hoomaPlaces,
    pickMeUp,
    matchDayRide,
    pickupOptions,
    placeSource,
    placeLabel,
    eventSource,
    eventLabelText,
  } = draft;
  /** Pick Me Up's only pickup choice: the requester's current device position, confirmed explicitly. */
  const currentLocationPickup =
    pickupMode === "MANUAL" ? (
      <section className="ride-private-location" aria-label="Current location pickup">
        <p className="eyebrow">PICKUP — CURRENT LOCATION</p>
        <p>Your pickup is your current device location. Your exact point stays private to you.</p>
        <div className="ride-actions">
          <button
            type="button"
            className="ride-button ride-button--primary"
            onClick={locatePickMeUp}
          >
            {pickupLocation ? "Use my current location again" : "Use my current location"}
          </button>
          {pickMeUpStatus === "locating" ? <span role="status">Finding your location…</span> : null}
        </div>
        {pickMeUpStatus === "candidate" && pickMeUpCandidate ? (
          <>
            <p>
              Position found (accuracy about {Math.round(pickMeUpCandidate.accuracy)} m). Confirm it
              as your pickup point.
            </p>
            <div className="ride-actions">
              <button
                type="button"
                className="ride-button ride-button--primary"
                onClick={confirmPickMeUp}
              >
                Confirm this pickup point
              </button>
            </div>
          </>
        ) : null}
        {pickupLocation && pickMeUpStatus !== "candidate" ? (
          <p>Pickup point confirmed from your current location.</p>
        ) : null}
        {pickMeUpStatus === "failed" ? (
          <p role="alert" className="ride-state error">
            {pickMeUpMessage}
          </p>
        ) : null}
      </section>
    ) : null;

  /** A Match Day Off The Game or HOOMA Places pickup venue: the choice, then its one value. */
  const venueShortcut = hoomaPlaces || matchDayRide;
  const pickupSelectors = (
    <>
      {pickupMode === "PLACE" ? (
        <RideApprovedPlaceSelect
          source={placeSource}
          label={placeLabel}
          value={pickupPlaceId}
          requireCoordinates
          onChange={(place) => {
            const pickup = pickupFromPlace(place);
            setPickupPlaceId(place?.id ?? "");
            setPickupAreaLabel(pickup.areaLabel);
            setPickupLocation(pickup.location);
          }}
        />
      ) : null}
      {pickupMode === "EVENT" ? (
        <RideEventSelect
          source={eventSource}
          label={eventLabelText}
          value={pickupEventId}
          onChange={(eventItem) => {
            setPickupEventId(eventItem?.id ?? "");
            setPickupAreaLabel(eventItem ? eventAreaLabel(eventItem) : "");
            setPickupLocation(null);
          }}
        />
      ) : null}
    </>
  );
  /**
   * The public pickup area of a manual pickup: its own value, never the exact private label.
   * Both manual pickup forms share it; exact details stay in the private point.
   */
  const publicPickupArea = (
    <>
      <label className="ride-field">
        <span>Pickup area</span>
        <input
          value={pickupAreaLabel}
          onChange={(event) => setPickupAreaLabel(event.target.value)}
          placeholder="Public area only, not an exact private address"
          required
        />
      </label>
      <small>Only this general area is public. Exact pickup details stay private to you.</small>
    </>
  );
  /** Off The Game (or a HOOMA Places pickup) starts with its venue. A Stadium pickup uses the shared address field. */
  const pickupVenue =
    pickupOptions.length > 0 ? (
      <>
        <RideChoiceSwitch
          label={matchDayRide ? "Off The Game pickup" : "Pick up from HOOMA Places"}
          selectedId={pickupMode}
          options={pickupOptions}
          onSelect={(id) =>
            choosePickupMode(pickupOptions.find((option) => option.id === id)?.id ?? pickupMode)
          }
        />
        {pickupSelectors}
        {pickupMode === "MANUAL" ? (
          <>
            <AddressField
              label="Stadium name or location"
              text={stadiumPickupText}
              location={pickupLocation}
              prefillSearch={false}
              preserveLabelOnMove={false}
              onTextChange={(value) => {
                setStadiumPickupText(value);
                setPickupLocation(null);
              }}
              onLocationConfirm={(point, confirmedLabel) => {
                setStadiumPickupText(confirmedLabel);
                setPickupLocation({
                  label: confirmedLabel,
                  latitude: point.latitude,
                  longitude: point.longitude,
                });
              }}
            />
            {publicPickupArea}
          </>
        ) : null}
      </>
    ) : null;
  /** An ordinary pickup: an area and a private point. A stored Place or Event is kept until replaced. */
  const ordinaryPickup =
    pickupOptions.length === 0 ? (
      <>
        {pickupSelectors}
        {pickupMode !== "MANUAL" ? (
          <button type="button" className="ride-button" onClick={() => choosePickupMode("MANUAL")}>
            Use a private point instead
          </button>
        ) : null}
        {pickupMode === "MANUAL" && !pickMeUp ? (
          <>
            {publicPickupArea}
            <RidePrivateLocationSelector
              title="Private pickup point"
              value={pickupLocation}
              onChange={setPickupLocation}
            />
          </>
        ) : null}
      </>
    ) : null;
  // A venue journey names its direction; Pick Me Up and the ordinary request need no journey heading.
  const journeyEyebrow = pickMeUp
    ? null
    : venueShortcut
      ? direction === "TO"
        ? hoomaPlaces
          ? "RIDE TO HOOMA PLACES"
          : "TO THE GAME"
        : hoomaPlaces
          ? "PICK UP FROM HOOMA PLACES"
          : "OFF THE GAME"
      : null;

  return { currentLocationPickup, venueShortcut, ordinaryPickup, journeyEyebrow, pickupVenue };
}
