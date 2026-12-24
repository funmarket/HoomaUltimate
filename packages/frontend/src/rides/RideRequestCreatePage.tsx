import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  RideRequestCreateInput,
  RideRequestForOwner,
  RideRequestUpdateInput,
  RidePickupInput,
  RidePrivateLocation,
} from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { PlayStep } from "../events/PlayStepFlow";
import { PlayStepper } from "../events/PlayStepper";
import { createRideApi } from "./api";
import { buildRideRequestAudience, writableAudienceChoice } from "./request-form/audience";
import {
  ORDINARY_REQUEST_COPY,
  REQUEST_SHORTCUT_COPY,
  shortcutEndpointPolicy,
} from "./request-form/copy";
import { CurrentLocationPickup } from "./request-form/CurrentLocationPickup";
import { eventAreaLabel, pickupFromPlace, type PickupMode } from "./request-form/pickup";
import { RecentRequests } from "./request-form/RecentRequests";
import { RequestShareFields } from "./request-form/RequestShareFields";
import { usePickMeUp } from "./request-form/usePickMeUp";
import { useRequestAudience } from "./request-form/useRequestAudience";
import { RideStepFlow } from "./RideStepFlow";
import { RideCompensationBadge } from "./RideCompensationBadge";
import {
  RideCompensationFields,
  buildRideRequestCompensationTerms,
  compensationFormStateFromTerms,
  defaultRideCompensationState,
} from "./RideCompensationFields";
import { RideApprovedPlaceSelect } from "./RideApprovedPlaceSelect";
import { RideChoiceSwitch } from "./RideChoiceSwitch";
import { RideEventSelect } from "./RideEventSelect";
import { contextQuery, initialRideContext } from "./RideContextSelector";
import { AddressField, RideDestinationFields } from "./RideDestinationFields";
import { RideSectionHeader } from "./RideSectionHeader";
import { RidePrivateLocationSelector } from "./RidePrivateLocationSelector";
import {
  dateTimeInputValue,
  dateTimeInputValueFromIso,
  destinationFormState,
  destinationInput,
  destinationLabel,
  emptyDestination,
  toIsoDateTime,
  type DestinationFormState,
} from "./ride-view-model";

import { useHoomaTranslation } from "@hooma/ui/i18n";

function requestIsEditable(request: RideRequestForOwner | null): boolean {
  return Boolean(
    request && request.status === "OPEN" && Date.parse(request.expiresAt) > Date.now(),
  );
}

export function RideRequestCreatePage({ requestId }: { readonly requestId?: string }) {
  const { t, language } = useHoomaTranslation();
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const editing = Boolean(requestId);
  const [rideContext, setRideContext] = useState(initialRideContext());
  // Only a shortcut this form still names is honoured. A retired or unknown value opens the ordinary request.
  const [shortcut] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get("shortcut") ?? "";
    return REQUEST_SHORTCUT_COPY.has(requested) ? requested : "";
  });
  // A fresh form for the same shortcut; the new form starts with no confirmed pickup.
  const createAnotherHref = `/rides/request?${new URLSearchParams({
    ...(rideContext ? { context: rideContext } : {}),
    ...(shortcut ? { shortcut } : {}),
  }).toString()}`;
  const requestCopy = REQUEST_SHORTCUT_COPY.get(shortcut) ?? ORDINARY_REQUEST_COPY;
  const [direction, setDirection] = useState<"TO" | "FROM">("TO");
  const [pickupMode, setPickupMode] = useState<PickupMode>("MANUAL");
  const [pickupPlaceId, setPickupPlaceId] = useState("");
  const [pickupEventId, setPickupEventId] = useState("");
  const [pickupAreaLabel, setPickupAreaLabel] = useState("");
  const [pickupLocation, setPickupLocation] = useState<RidePrivateLocation | null>(null);
  const currentPosition = usePickMeUp({ editing, setPickupLocation, setPickupAreaLabel });
  /** One pickup mode is active at a time. Switching clears every other reference and manual point. */
  function choosePickupMode(next: PickupMode) {
    if (next === pickupMode) return;
    currentPosition.reset();
    setPickupMode(next);
    setPickupPlaceId("");
    setPickupEventId("");
    setPickupAreaLabel("");
    setStadiumPickupText("");
    setPickupLocation(null);
  }
  function chooseDirection(next: "TO" | "FROM") {
    if (next === direction) return;
    setDirection(next);
    setDestination(next === "TO" ? { ...emptyDestination, type: "PLACE" } : emptyDestination);
    choosePickupMode(next === "FROM" && (hoomaPlaces || matchDayRide) ? "PLACE" : "MANUAL");
  }
  // A new Match Day To The Game or HOOMA Places To ride starts on its first venue, not an empty choice.
  const [destination, setDestination] = useState<DestinationFormState>(() =>
    !editing &&
    (shortcut === "match-day" ||
      shortcutEndpointPolicy(shortcut, "TO") === "HOOMA_PLACE_DESTINATION")
      ? { ...emptyDestination, type: "PLACE" }
      : emptyDestination,
  );
  // The typed Match Day stadium text is private until a map point is confirmed; the public area is separate.
  const [stadiumPickupText, setStadiumPickupText] = useState("");
  const [desiredDepartureAt, setDesiredDepartureAt] = useState(dateTimeInputValue(90));
  const [expiresAt, setExpiresAt] = useState(dateTimeInputValue(24 * 60));
  const [passengerCount, setPassengerCount] = useState("1");
  const [compensation, setCompensation] = useState(defaultRideCompensationState);
  const [note, setNote] = useState("");
  const [existingRequest, setExistingRequest] = useState<RideRequestForOwner | null>(null);
  // Specialized journeys are read from the stored endpoint policy on edit, and from the shortcut on create.
  const journeyPolicy = editing
    ? (existingRequest?.endpointPolicy ?? null)
    : shortcutEndpointPolicy(shortcut, direction);
  const hoomaPlaces =
    journeyPolicy === "HOOMA_PLACE_DESTINATION" || journeyPolicy === "HOOMA_PLACE_PICKUP";
  const pickMeUp = journeyPolicy === "CURRENT_LOCATION_PICKUP";
  const [savedRequest, setSavedRequest] = useState<RideRequestForOwner | null>(null);
  const [loadingExisting, setLoadingExisting] = useState(editing);
  const [saving, setSaving] = useState(false);
  // A ref, not state: a second submit in the same tick must see the first one already in flight.
  const savingRef = useRef(false);
  /** One key per ride being posted, kept across retries so a lost answer never posts it twice. */
  const creationKeyRef = useRef("");
  const [error, setError] = useState("");
  const audience = useRequestAudience({ editing, existingRequest });
  const [expiryVersion, setExpiryVersion] = useState(0);

  // The Match Day rules come from the create shortcut, or from the leg stored on an existing request.
  const matchDayRide = editing
    ? existingRequest?.matchDayLeg !== undefined && existingRequest?.matchDayLeg !== null
    : shortcut === "match-day";
  const destinationPolicy =
    direction === "TO"
      ? hoomaPlaces
        ? ("placeOrEvent" as const)
        : matchDayRide
          ? ("pitchOrStadium" as const)
          : undefined
      : undefined;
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

  useEffect(() => {
    if (!requestId) return;
    let active = true;
    setLoadingExisting(true);
    setError("");
    void api
      .manageRequest(requestId)
      .then((request) => {
        if (!active) return;
        setExistingRequest(request);
        setRideContext(request.context);
        setDestination(
          destinationFormState(request.destination, request.customDestinationLocation),
        );
        // The stored Match Day leg or endpoint policy fixes the direction; the stored pickup fixes its mode.
        setDirection(
          request.matchDayLeg === "OFF_GAME" || request.endpointPolicy === "HOOMA_PLACE_PICKUP"
            ? "FROM"
            : "TO",
        );
        setPickupMode(request.pickupEventId ? "EVENT" : request.pickupPlaceId ? "PLACE" : "MANUAL");
        setPickupAreaLabel(request.pickupAreaLabel);
        setPickupLocation(request.pickupLocation ?? null);
        setStadiumPickupText(request.pickupLocation?.label ?? "");
        setPickupPlaceId(request.pickupPlaceId ?? "");
        setPickupEventId(request.pickupEventId ?? "");
        setDesiredDepartureAt(dateTimeInputValueFromIso(request.desiredDepartureAt));
        setExpiresAt(dateTimeInputValueFromIso(request.expiresAt));
        setPassengerCount(String(request.passengerCount));
        setCompensation(compensationFormStateFromTerms(request.compensationTerms));
        setNote(request.note ?? "");
        audience.setChoice(request.audience.scope === "GLOBAL" ? "GLOBAL" : "SAVED");
        audience.setDirty(false);
        // A saved audience is not a new choice: the community picker stays blank until the owner picks one.
      })
      .catch((reason) => {
        if (active) setError(protectedError(reason, "Unable to load this Ride request"));
      })
      .finally(() => {
        if (active) setLoadingExisting(false);
      });
    return () => {
      active = false;
    };
  }, [api, protectedError, requestId]);

  useEffect(() => {
    const expiresAt = existingRequest?.expiresAt;
    if (!expiresAt || Date.parse(expiresAt) <= Date.now()) return;
    const timer = window.setTimeout(
      () => setExpiryVersion((value) => value + 1),
      Math.min(Date.parse(expiresAt) - Date.now() + 1, 2_147_000_000),
    );
    return () => window.clearTimeout(timer);
  }, [existingRequest?.expiresAt, expiryVersion]);

  const readOnly = editing && !requestIsEditable(existingRequest);

  /** Only the active mode is sent, so a reference can never override a newly chosen manual point. */
  function pickupSubmission(): RidePickupInput | null {
    if (pickupMode === "PLACE")
      return pickupPlaceId ? { type: "PLACE", placeId: pickupPlaceId } : null;
    if (pickupMode === "EVENT")
      return pickupEventId ? { type: "EVENT", eventId: pickupEventId } : null;
    return pickupLocation;
  }

  /**
   * True while the form still shows the pickup stored on the request. An edit omits the pickup then,
   * so the server keeps the stored point; only a changed pickup (a confirmed device point or a new
   * reference) is sent as a replacement.
   */
  function pickupMatchesStored(): boolean {
    if (!existingRequest) return false;
    const current = pickupSubmission();
    if (existingRequest.pickupEventId) {
      return (
        current !== null &&
        "type" in current &&
        current.type === "EVENT" &&
        current.eventId === existingRequest.pickupEventId
      );
    }
    if (existingRequest.pickupPlaceId) {
      return (
        current !== null &&
        "type" in current &&
        current.type === "PLACE" &&
        current.placeId === existingRequest.pickupPlaceId
      );
    }
    const stored = existingRequest.pickupLocation ?? null;
    if (stored === null || current === null) return stored === current;
    if ("type" in current) return false;
    return (
      current.label === stored.label &&
      current.latitude === stored.latitude &&
      current.longitude === stored.longitude
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editing && !requestIsEditable(existingRequest)) return;
    if (savingRef.current) return;
    if (audience.invalid) {
      setError(audience.blockReason());
      return;
    }
    if (pickupMode !== "MANUAL" && pickupSubmission() === null) {
      setError("Choose the pickup before saving this Ride request.");
      return;
    }
    // A Match Day stadium, as destination or Off The Game pickup, needs a confirmed map point.
    if (
      matchDayRide &&
      direction === "TO" &&
      destination.type === "CUSTOM" &&
      !destination.customDestinationLocation
    ) {
      setError("Confirm the stadium on the map before saving this Match Day Ride request.");
      return;
    }
    if (matchDayRide && direction === "FROM" && pickupMode === "MANUAL" && !pickupLocation) {
      setError("Confirm the stadium pickup on the map before saving this Match Day Ride request.");
      return;
    }
    if (
      pickMeUp &&
      (currentPosition.status === "locating" || currentPosition.candidate || !pickupLocation)
    ) {
      setError(
        "Confirm your current location as the pickup point before sharing this Ride request.",
      );
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError("");
    const idempotencyKey = (creationKeyRef.current ||= crypto.randomUUID());
    try {
      const baseInput = {
        context: matchDayRide ? "MATCHDAY" : rideContext,
        destination: destinationInput(destination),
        pickupAreaLabel: pickupAreaLabel.trim(),
        ...(editing && pickupMatchesStored() ? {} : { pickupLocation: pickupSubmission() }),
        desiredDepartureAt: toIsoDateTime(desiredDepartureAt),
        passengerCount: Number(passengerCount),
        compensationTerms: buildRideRequestCompensationTerms(compensation),
        note: note.trim() || null,
        expiresAt: toIsoDateTime(expiresAt),
      };

      const saved = requestId
        ? await api.updateRequest(requestId, {
            ...baseInput,
            ...(audience.dirty
              ? {
                  audience: buildRideRequestAudience(
                    writableAudienceChoice(audience.choice),
                    audience.selectedCommunityId,
                    audience.selectedCommunityIds,
                  ),
                }
              : {}),
          } satisfies RideRequestUpdateInput)
        : await api.createRequest({
            ...baseInput,
            idempotencyKey,
            ...(matchDayRide ? { matchDayLeg: direction === "TO" ? "TO_GAME" : "OFF_GAME" } : {}),
            ...(journeyPolicy ? { endpointPolicy: journeyPolicy } : {}),
            audience: buildRideRequestAudience(
              writableAudienceChoice(audience.choice),
              audience.selectedCommunityId,
              audience.selectedCommunityIds,
            ),
          } satisfies RideRequestCreateInput);
      creationKeyRef.current = "";
      setExistingRequest(saved);
      setSavedRequest(saved);
      audience.setDirty(false);
    } catch (reason) {
      const detail = protectedError(reason, "Unable to save Ride request");
      const audienceRefused =
        reason instanceof HoomaApiError &&
        (reason.code === "RIDE_REQUEST_COMMUNITY_TARGET_FORBIDDEN" ||
          reason.code === "RIDE_REQUEST_COMMUNITY_AUDIENCE_EMPTY");
      setError(audienceRefused ? t("rideSharing.saveFailed") : detail);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  /** Pick Me Up's only pickup choice: the requester's current device position, confirmed explicitly. */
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
      <label className="play-field">
        <span>Pickup area</span>
        <input
          className="play-input"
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
          <button type="button" className="ride-action" onClick={() => choosePickupMode("MANUAL")}>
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

  if (editing && loadingExisting) {
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel">Loading your Ride request...</p>
      </div>
    );
  }

  if (editing && !existingRequest && error) {
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel error">{error}</p>
      </div>
    );
  }

  const switchFields = (
    <>
      {hoomaPlaces && !editing ? (
        <RideChoiceSwitch
          label="HOOMA Places direction"
          selectedId={direction}
          options={[
            { id: "TO", title: "Ride To HOOMA Places" },
            { id: "FROM", title: "Pick Up From HOOMA Places" },
          ]}
          onSelect={(id) => chooseDirection(id === "FROM" ? "FROM" : "TO")}
        />
      ) : null}
      {hoomaPlaces && editing ? (
        <p className="ride-shortcut-guidance">
          HOOMA Places direction:{" "}
          <strong>
            {direction === "TO" ? "Ride To HOOMA Places" : "Pick Up From HOOMA Places"}
          </strong>
          . It is fixed once this Ride request is created.
        </p>
      ) : null}
      {matchDayRide && !editing ? (
        <RideChoiceSwitch
          label="Match Day direction"
          selectedId={direction}
          options={[
            { id: "TO", title: "To The Game" },
            { id: "FROM", title: "Off The Game" },
          ]}
          onSelect={(id) => chooseDirection(id === "FROM" ? "FROM" : "TO")}
        />
      ) : null}
      {matchDayRide && editing ? (
        <p className="ride-shortcut-guidance">
          Match Day direction:{" "}
          <strong>{direction === "TO" ? "To The Game" : "Off The Game"}</strong>. It is fixed once
          this Ride request is created.
        </p>
      ) : null}
    </>
  );
  const routeFields = (
    <>
      {journeyEyebrow ? <p className="eyebrow">{journeyEyebrow}</p> : null}
      {pickMeUp ? (
        <CurrentLocationPickup pickMeUp={currentPosition} pickupLocation={pickupLocation} />
      ) : null}
      {pickupVenue}
      {venueShortcut ? null : ordinaryPickup}
      <RideDestinationFields
        destination={destination}
        onChange={setDestination}
        destinationPolicy={destinationPolicy}
        footballScoped={rideContext === "MATCHDAY" && !matchDayRide && !hoomaPlaces && !pickMeUp}
        destinationLabel={shortcut === "pick-me-up" ? "Where are you going?" : undefined}
      />
      {venueShortcut ? ordinaryPickup : null}
    </>
  );
  const departureField = (
    <>
      <label className="play-field">
        <span>Desired departure</span>
        <input
          className="play-input"
          type="datetime-local"
          value={desiredDepartureAt}
          onChange={(event) => setDesiredDepartureAt(event.target.value)}
          required
        />
      </label>
    </>
  );
  const passengerField = (
    <>
      <label className="play-field">
        <span>Passengers</span>
        <input
          className="play-input"
          type="number"
          min="1"
          inputMode="numeric"
          value={passengerCount}
          onChange={(event) => setPassengerCount(event.target.value)}
          required
        />
      </label>
    </>
  );
  const priceFields = (
    <>
      <RideCompensationFields mode="request" value={compensation} onChange={setCompensation} />
    </>
  );
  const expiresField = (
    <>
      <label className="play-field">
        <span>Request expires</span>
        <input
          className="play-input"
          type="datetime-local"
          value={expiresAt}
          onChange={(event) => setExpiresAt(event.target.value)}
          required
        />
      </label>
    </>
  );
  const noteField = (
    <>
      <label className="play-field">
        <span>Note</span>
        <textarea
          className="play-input"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={3}
        />
      </label>
    </>
  );

  if (!editing && !savedRequest) {
    return (
      <RideStepFlow
        label={requestCopy.title}
        onSubmit={submit}
        alert={error}
        summary={
          <p className="play-summary" dir="auto">
            {desiredDepartureAt.replace("T", " ")} - {passengerCount} passenger
            {passengerCount === "1" ? "" : "s"}
          </p>
        }
        publish={{
          label: saving ? t("rideSharing.saving") : t("rideSharing.createRequest"),
          pending: saving,
          disabled: audience.invalid,
        }}
      >
        <PlayStep id="route" title={requestCopy.title}>
          <p className="play-hint">
            {requestCopy.purpose}{" "}
            <a href={`/rides/offers${contextQuery(rideContext)}`}>Browse offers</a>
          </p>
          {switchFields}
          {routeFields}
          <RecentRequests api={api} rideContext={rideContext} />
        </PlayStep>
        <PlayStep id="when" title="When and how many?">
          {departureField}
          <PlayStepper
            label="Passengers"
            min={1}
            required
            value={passengerCount}
            onChange={setPassengerCount}
          />
          {expiresField}
        </PlayStep>
        <PlayStep id="share" title="Price and who sees it">
          {priceFields}
          <RequestShareFields
            audience={audience}
            editing={editing}
            existingRequest={existingRequest}
          />
          {noteField}
        </PlayStep>
      </RideStepFlow>
    );
  }

  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-form-page">
        <RideSectionHeader
          showDriveBackLink={!editing}
          eyebrow={editing ? "MY REQUESTS" : requestCopy.eyebrow}
          title={editing ? "Edit Ride request" : requestCopy.title}
          body={
            editing
              ? "Update your Ride request. Changes appear wherever this request is shown."
              : requestCopy.purpose
          }
          actionHref={editing ? "/rides/mine" : `/rides/offers${contextQuery(rideContext)}`}
          actionLabel={editing ? "Back to My Rides" : "Browse offers"}
        />

        {readOnly ? (
          <p className="ride-state panel">
            This Ride request is {existingRequest?.status.toLowerCase()} and is read-only.
          </p>
        ) : null}

        {savedRequest ? (
          <section className="ride-created panel">
            <p className="eyebrow">{editing ? "RIDE REQUEST UPDATED" : "RIDE REQUEST CREATED"}</p>
            <h2>{destinationLabel(savedRequest.destination)}</h2>
            <RideCompensationBadge terms={savedRequest.compensationTerms} mode="request" />
            <p>
              {savedRequest.audience.scope === "COMMUNITY"
                ? t("rideSharing.requestShared", {
                    count: savedRequest.audience.communities.length.toLocaleString(
                      language === "ar" ? "ar-u-nu-latn" : language,
                    ),
                  })
                : t("rideSharing.requestSaved")}
            </p>
            <p>
              {editing
                ? "Your changes are saved."
                : `Your request is live from ${savedRequest.pickupAreaLabel}. You can review or edit it in My Rides.`}
            </p>
            <div className="ride-actions">
              <a className="ride-action ride-action--primary" href="/rides/mine">
                Back to My Rides
              </a>
              {!editing ? (
                <a className="ride-action" href={createAnotherHref}>
                  Create another
                </a>
              ) : null}
            </div>
          </section>
        ) : readOnly ? null : (
          <form className="play-form play-form--page" onSubmit={submit}>
            {switchFields}
            <section className="ride-group">
              {routeFields}
              {departureField}
            </section>
            <section className="ride-group">
              <p className="eyebrow">SEATS</p>
              {passengerField}
            </section>
            {priceFields}
            <RequestShareFields
              audience={audience}
              editing={editing}
              existingRequest={existingRequest}
            />
            <section className="ride-group">
              <p className="eyebrow">DETAILS</p>
              {expiresField}
              {noteField}
            </section>
            {error ? <p className="error">{error}</p> : null}
            <button
              className="ride-action ride-action--primary"
              type="submit"
              data-light-action="positive"
              disabled={saving || audience.invalid}
            >
              {saving
                ? t("rideSharing.saving")
                : t(editing ? "rideSharing.saveRequest" : "rideSharing.createRequest")}
            </button>
          </form>
        )}

        {!editing ? <RecentRequests api={api} rideContext={rideContext} /> : null}
      </section>
    </div>
  );
}
