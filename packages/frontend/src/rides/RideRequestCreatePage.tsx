import { Link, useLocation } from "react-router-dom";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  RideRequestCreateInput,
  RideRequestForOwner,
  RideRequestUpdateInput,
} from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { PlayStep } from "../events/PlayStepFlow";
import { PlayStepper } from "../events/PlayStepper";
import { createRideApi } from "./api";
import { RequestPickupFields } from "./request-form/RequestPickupFields";
import { RequestSaved } from "./request-form/RequestSaved";
import { useRequestPickup } from "./request-form/useRequestPickup";
import { buildRideRequestAudience, writableAudienceChoice } from "./request-form/audience";
import {
  ORDINARY_REQUEST_COPY,
  REQUEST_SHORTCUT_COPY,
  TRIP_REQUEST_COPY,
  shortcutEndpointPolicy,
} from "./request-form/copy";
import { CurrentLocationPickup } from "./request-form/CurrentLocationPickup";
import { RecentRequests } from "./request-form/RecentRequests";
import { PAST_ROUTE_ERROR, pastRouteFromQuery, readPastRoute } from "./request-form/past-route";
import { NO_TEAMS, RideTeamsFields, completeTeams } from "./request-form/RideTeamsFields";
import { RequestShareFields } from "./request-form/RequestShareFields";
import { TripDriverLine, useTripDriver } from "./request-form/TripDriver";
import { useRequestAudience } from "./request-form/useRequestAudience";
import { RideStepFlow } from "./RideStepFlow";
import {
  RideCompensationFields,
  buildRideRequestCompensationTerms,
  compensationFormStateFromTerms,
  defaultRideCompensationState,
} from "./RideCompensationFields";
import { RideChoiceSwitch } from "./RideChoiceSwitch";
import { contextQuery, initialRideContext } from "./RideContextSelector";
import { RideDestinationFields } from "./RideDestinationFields";
import { RidePageHead } from "./RidePageHead";
import {
  dateTimeInputValue,
  dateTimeInputValueFromIso,
  destinationFormState,
  destinationInput,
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

/** Every opening is a fresh form, also when "Create another" leads to the page already shown. */
export function RideRequestCreatePage(props: { readonly requestId?: string }) {
  return <RideRequestForm key={useLocation().key} {...props} />;
}

function RideRequestForm({ requestId }: { readonly requestId?: string }) {
  const { t } = useHoomaTranslation();
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const editing = Boolean(requestId);
  const [rideContext, setRideContext] = useState(initialRideContext());
  // Only a shortcut this form still names is honoured. A retired or unknown value opens the ordinary request.
  const [shortcut] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get("shortcut") ?? "";
    return REQUEST_SHORTCUT_COPY.has(requested) ? requested : "";
  });
  /** "Plan a Trip With Me": the one driver this new request is for. */
  const [driverUsername] = useState(() =>
    editing ? "" : (new URLSearchParams(window.location.search).get("driver") ?? "").trim(),
  );
  const tripDriver = useTripDriver(api, driverUsername);
  // A fresh form for the same shortcut; the new form starts with no confirmed pickup.
  const createAnotherHref = `/rides/request?${new URLSearchParams({
    ...(rideContext ? { context: rideContext } : {}),
    ...(shortcut ? { shortcut } : {}),
    ...(driverUsername ? { driver: driverUsername } : {}),
  }).toString()}`;
  const requestCopy =
    REQUEST_SHORTCUT_COPY.get(shortcut) ??
    (driverUsername ? TRIP_REQUEST_COPY : ORDINARY_REQUEST_COPY);
  const [direction, setDirection] = useState<"TO" | "FROM">("TO");
  const pickup = useRequestPickup({ editing });
  const { load: loadPickup, suggestArea: suggestPickupArea } = pickup;
  function chooseDirection(next: "TO" | "FROM") {
    if (next === direction) return;
    setDirection(next);
    setDestination(next === "TO" ? { ...emptyDestination, type: "PLACE" } : emptyDestination);
    pickup.chooseMode(next === "FROM" && (hoomaPlaces || matchDayRide) ? "PLACE" : "MANUAL");
  }
  // A new Match Day To The Game or HOOMA Places To ride starts on its first venue, not an empty choice.
  const [destination, setDestination] = useState<DestinationFormState>(() =>
    !editing &&
    (shortcut === "match-day" ||
      shortcutEndpointPolicy(shortcut, "TO") === "HOOMA_PLACE_DESTINATION")
      ? { ...emptyDestination, type: "PLACE" }
      : emptyDestination,
  );
  const [desiredDepartureAt, setDesiredDepartureAt] = useState(dateTimeInputValue(90));
  const [expiresAt, setExpiresAt] = useState(dateTimeInputValue(24 * 60));
  const [passengerCount, setPassengerCount] = useState("1");
  const [compensation, setCompensation] = useState(defaultRideCompensationState);
  const [note, setNote] = useState("");
  const [teams, setTeams] = useState(NO_TEAMS);
  const [existingRequest, setExistingRequest] = useState<RideRequestForOwner | null>(null);
  const oneDriver = driverUsername !== "" || existingRequest?.audience.scope === "DRIVER";
  // Specialized journeys are read from the stored endpoint policy on edit, and from the shortcut on create.
  const journeyPolicy = editing
    ? (existingRequest?.endpointPolicy ?? null)
    : shortcutEndpointPolicy(shortcut, direction);
  const hoomaPlaces =
    journeyPolicy === "HOOMA_PLACE_DESTINATION" || journeyPolicy === "HOOMA_PLACE_PICKUP";
  const pickMeUp = journeyPolicy === "CURRENT_LOCATION_PICKUP";
  const [savedRequest, setSavedRequest] = useState<RideRequestForOwner | null>(null);
  // A past Ride to repeat fills in its route only; time, seats and payment start fresh.
  const [again] = useState(() => (editing ? null : pastRouteFromQuery()));
  const [loadingExisting, setLoadingExisting] = useState(editing || again !== null);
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
  const stadiumRide =
    matchDayRide && (direction === "TO" ? destination.type === "CUSTOM" : pickup.mode === "MANUAL");
  const destinationPolicy =
    direction === "TO"
      ? hoomaPlaces
        ? ("placeOrEvent" as const)
        : matchDayRide
          ? ("pitchOrStadium" as const)
          : undefined
      : undefined;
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
        loadPickup(request);
        setDesiredDepartureAt(dateTimeInputValueFromIso(request.desiredDepartureAt));
        setExpiresAt(dateTimeInputValueFromIso(request.expiresAt));
        setPassengerCount(String(request.passengerCount));
        setCompensation(compensationFormStateFromTerms(request.compensationTerms));
        setNote(request.note ?? "");
        setTeams(request.teams ?? NO_TEAMS);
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
  }, [api, loadPickup, protectedError, requestId]);

  useEffect(() => {
    if (!again) return;
    let active = true;
    void readPastRoute(api, again)
      .then(({ destination: past, direction: pastDirection, request, areaLabel }) => {
        if (!active) return;
        setDestination(past);
        setDirection(pastDirection);
        // Pick Me Up always asks for the passenger's position now, never the one of a past Ride.
        if (shortcut === "pick-me-up") return;
        if (request) loadPickup(request);
        else suggestPickupArea(areaLabel);
      })
      .catch(() => {
        if (active) setError(PAST_ROUTE_ERROR);
      })
      .finally(() => {
        if (active) setLoadingExisting(false);
      });
    return () => {
      active = false;
    };
  }, [again, api, loadPickup, shortcut, suggestPickupArea]);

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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editing && !requestIsEditable(existingRequest)) return;
    if (savingRef.current) return;
    if (tripDriver && tripDriver.status !== "ready") {
      setError("This driver cannot be asked for a trip right now.");
      return;
    }
    if (audience.invalid) {
      setError(audience.blockReason());
      return;
    }
    if (pickup.mode !== "MANUAL" && pickup.submission() === null) {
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
    if (matchDayRide && direction === "FROM" && pickup.mode === "MANUAL" && !pickup.location) {
      setError("Confirm the stadium pickup on the map before saving this Match Day Ride request.");
      return;
    }
    if (
      pickMeUp &&
      (pickup.currentPosition.status === "locating" ||
        pickup.currentPosition.candidate ||
        !pickup.location)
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
        pickupAreaLabel: pickup.areaLabel.trim(),
        ...(editing && pickup.matchesStored(existingRequest)
          ? {}
          : { pickupLocation: pickup.submission() }),
        desiredDepartureAt: toIsoDateTime(desiredDepartureAt),
        passengerCount: Number(passengerCount),
        compensationTerms: buildRideRequestCompensationTerms(compensation),
        note: note.trim() || null,
        expiresAt: toIsoDateTime(expiresAt),
      };
      const namedTeams = stadiumRide ? completeTeams(teams) : null;

      const saved = requestId
        ? await api.updateRequest(requestId, {
            ...baseInput,
            ...(stadiumRide ? { teams: namedTeams } : {}),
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
            ...(namedTeams ? { teams: namedTeams } : {}),
            ...(matchDayRide ? { matchDayLeg: direction === "TO" ? "TO_GAME" : "OFF_GAME" } : {}),
            ...(journeyPolicy ? { endpointPolicy: journeyPolicy } : {}),
            audience: driverUsername
              ? { scope: "DRIVER", username: driverUsername }
              : buildRideRequestAudience(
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

  const venueShortcut = hoomaPlaces || matchDayRide;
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

  if (loadingExisting) {
    return (
      <div className="hooma-lane--content">
        <p className="ride-state">
          {editing ? "Loading your Ride request..." : "Filling in your route..."}
        </p>
      </div>
    );
  }

  if (editing && !existingRequest && error) {
    return (
      <div className="hooma-lane--content">
        <p className="ride-state error">{error}</p>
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
        <p className="ride-state">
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
        <p className="ride-state">
          Match Day direction:{" "}
          <strong>{direction === "TO" ? "To The Game" : "Off The Game"}</strong>. It is fixed once
          this Ride request is created.
        </p>
      ) : null}
    </>
  );
  const teamsFields = stadiumRide ? <RideTeamsFields teams={teams} onChange={setTeams} /> : null;
  const routeFields = (
    <>
      {journeyEyebrow ? <h2 className="ride-heading">{journeyEyebrow}</h2> : null}
      {pickMeUp ? (
        <CurrentLocationPickup pickMeUp={pickup.currentPosition} pickupLocation={pickup.location} />
      ) : null}
      <RequestPickupFields
        part="venue"
        oneDriver={oneDriver}
        pickup={pickup}
        direction={direction}
        matchDayRide={matchDayRide}
        hoomaPlaces={hoomaPlaces}
        pickMeUp={pickMeUp}
      />
      {direction === "FROM" ? teamsFields : null}
      {venueShortcut ? null : (
        <RequestPickupFields
          part="ordinary"
          oneDriver={oneDriver}
          pickup={pickup}
          direction={direction}
          matchDayRide={matchDayRide}
          hoomaPlaces={hoomaPlaces}
          pickMeUp={pickMeUp}
        />
      )}
      <RideDestinationFields
        destination={destination}
        onChange={setDestination}
        destinationPolicy={destinationPolicy}
        footballScoped={rideContext === "MATCHDAY" && !matchDayRide && !hoomaPlaces && !pickMeUp}
        destinationLabel={shortcut === "pick-me-up" ? "Where are you going?" : undefined}
      />
      {direction === "TO" ? teamsFields : null}
      {venueShortcut ? (
        <RequestPickupFields
          part="ordinary"
          oneDriver={oneDriver}
          pickup={pickup}
          direction={direction}
          matchDayRide={matchDayRide}
          hoomaPlaces={hoomaPlaces}
          pickMeUp={pickMeUp}
        />
      ) : null}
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
          disabled: tripDriver ? tripDriver.status !== "ready" : audience.invalid,
        }}
      >
        <PlayStep id="route" title={requestCopy.title}>
          <p className="play-hint">
            {requestCopy.purpose}{" "}
            {tripDriver ? null : (
              <Link to={`/rides/offers${contextQuery(rideContext)}`}>Browse offers</Link>
            )}
          </p>
          {tripDriver ? <TripDriverLine driver={tripDriver} username={driverUsername} /> : null}
          {switchFields}
          {routeFields}
          {tripDriver ? null : <RecentRequests api={api} rideContext={rideContext} />}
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
        <PlayStep id="share" title={tripDriver ? "Price" : "Price and who sees it"}>
          {priceFields}
          {tripDriver ? null : (
            <RequestShareFields
              audience={audience}
              editing={editing}
              existingRequest={existingRequest}
            />
          )}
          {noteField}
        </PlayStep>
      </RideStepFlow>
    );
  }

  return (
    <div className="hooma-lane--content">
      <section className="ride-page">
        <RidePageHead
          title={editing ? "Edit Ride request" : requestCopy.title}
          body={
            editing
              ? "Update your Ride request. Changes appear wherever this request is shown."
              : requestCopy.purpose
          }
          backTo={editing ? "/rides/mine" : "/rides"}
        >
          {editing ? null : (
            <Link className="ride-head__action" to={`/rides/offers${contextQuery(rideContext)}`}>
              Browse offers
            </Link>
          )}
        </RidePageHead>

        {readOnly ? (
          <p className="ride-state">
            This Ride request is {existingRequest?.status.toLowerCase()} and is read-only.
          </p>
        ) : null}

        {savedRequest ? (
          <RequestSaved
            request={savedRequest}
            editing={editing}
            createAnotherHref={createAnotherHref}
          />
        ) : readOnly ? null : (
          <form className="play-form play-form--page" onSubmit={submit}>
            {switchFields}
            <section className="ride-group">
              {routeFields}
              {departureField}
            </section>
            <section className="ride-group">{passengerField}</section>
            {priceFields}
            {/* The driver of a planned trip is fixed once they have been asked. */}
            {oneDriver ? null : (
              <RequestShareFields
                audience={audience}
                editing={editing}
                existingRequest={existingRequest}
              />
            )}
            <section className="ride-group">
              <h2 className="ride-heading">Details</h2>
              {expiresField}
              {noteField}
            </section>
            {error ? <p className="error">{error}</p> : null}
            <button
              className="ride-button ride-button--main"
              type="submit"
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
