import { pickupMatchesStoredOf, pickupSubmissionOf, type PickupMode } from "./ride-request-pickup";
import { useRideRequestPreview } from "./use-ride-request-preview";
import { useRideRequestAudience } from "./use-ride-request-audience";
import { usePickMeUpPickup } from "./use-pick-me-up-pickup";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { RideRequestForOwner, RidePrivateLocation } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import {
  compensationFormStateFromTerms,
  defaultRideCompensationState,
} from "./RideCompensationFields";
import { initialRideContext } from "./RideContextSelector";
import { buildRideRequestCreateInput, buildRideRequestUpdateInput } from "./ride-request-payload";
import {
  ORDINARY_REQUEST_COPY,
  REQUEST_SHORTCUT_COPY,
  readShortcut,
  shortcutEndpointPolicy,
} from "./shortcut-specs";
import {
  dateTimeInputValue,
  dateTimeInputValueFromIso,
  destinationFormState,
  emptyDestination,
  type DestinationFormState,
} from "./ride-view-model";

function requestIsEditable(request: RideRequestForOwner | null): boolean {
  return Boolean(
    request && request.status === "OPEN" && Date.parse(request.expiresAt) > Date.now(),
  );
}

export function useRideRequestDraft(requestId: string | undefined) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const editing = Boolean(requestId);
  const {
    audienceChoice,
    setAudienceChoice,
    audienceDirty,
    setAudienceDirty,
    selectedCommunityId,
    setSelectedCommunityId,
    memberships,
    membershipsFailed,
    loadingMemberships,
    hasCommunityMemberships,
    selectedMembership,
    communityChoiceAvailable,
    communityAudienceInvalid,
    communityAudienceBlockReason,
    audienceHelp,
    chooseAudience,
  } = useRideRequestAudience(editing);
  const [rideContext, setRideContext] = useState(initialRideContext());
  // Only a shortcut this form still names is honoured. A retired or unknown value opens the ordinary request.
  const [shortcut] = useState(() => readShortcut(REQUEST_SHORTCUT_COPY));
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
  /** One pickup mode is active at a time. Switching clears every other reference and manual point. */
  function choosePickupMode(next: PickupMode) {
    if (next === pickupMode) return;
    resetPickMeUp();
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
  const { publicRequests, loadingRequests, previewError } = useRideRequestPreview({
    api,
    editing,
    rideContext,
  });
  const [pickupAreaLabel, setPickupAreaLabel] = useState("");
  const [pickupLocation, setPickupLocation] = useState<RidePrivateLocation | null>(null);
  const {
    pickMeUpCandidate,
    pickMeUpStatus,
    pickMeUpMessage,
    locatePickMeUp,
    confirmPickMeUp,
    resetPickMeUp,
  } = usePickMeUpPickup({ editing, setPickupLocation, setPickupAreaLabel });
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
  const [error, setError] = useState("");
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
        setAudienceChoice(request.audience.scope === "GLOBAL" ? "GLOBAL" : "SAVED");
        setAudienceDirty(false);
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

  const pickupState = { pickupMode, pickupPlaceId, pickupEventId, pickupLocation };
  const pickupSubmission = () => pickupSubmissionOf(pickupState);
  const pickupMatchesStored = () => pickupMatchesStoredOf(existingRequest, pickupState);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editing && !requestIsEditable(existingRequest)) return;
    if (savingRef.current) return;
    if (communityAudienceInvalid) {
      setError(communityAudienceBlockReason());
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
    if (pickMeUp && (pickMeUpStatus === "locating" || pickMeUpCandidate || !pickupLocation)) {
      setError(
        "Confirm your current location as the pickup point before sharing this Ride request.",
      );
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      const draft = {
        context: matchDayRide ? ("MATCHDAY" as const) : rideContext,
        destination,
        pickupAreaLabel,
        pickup: editing && pickupMatchesStored() ? undefined : { value: pickupSubmission() },
        desiredDepartureAt,
        passengerCount,
        compensation,
        note,
        expiresAt,
      };
      const audience = { choice: audienceChoice, communityId: selectedCommunityId };
      const saved = requestId
        ? await api.updateRequest(
            requestId,
            buildRideRequestUpdateInput(draft, audienceDirty ? audience : null),
          )
        : await api.createRequest(
            buildRideRequestCreateInput(draft, audience, {
              matchDayLeg: matchDayRide ? (direction === "TO" ? "TO_GAME" : "OFF_GAME") : null,
              endpointPolicy: journeyPolicy,
            }),
          );
      setExistingRequest(saved);
      setSavedRequest(saved);
      setAudienceDirty(false);
    } catch (reason) {
      setError(
        protectedError(
          reason,
          editing ? "Unable to update Ride request" : "Unable to create Ride request",
        ),
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return {
    requestId,
    transport,
    protectedError,
    api,
    editing,
    rideContext,
    setRideContext,
    shortcut,
    createAnotherHref,
    requestCopy,
    direction,
    setDirection,
    pickupMode,
    setPickupMode,
    pickupPlaceId,
    setPickupPlaceId,
    pickupEventId,
    setPickupEventId,
    pickMeUpCandidate,
    pickMeUpStatus,
    pickMeUpMessage,
    choosePickupMode,
    chooseDirection,
    locatePickMeUp,
    confirmPickMeUp,
    destination,
    setDestination,
    pickupAreaLabel,
    setPickupAreaLabel,
    pickupLocation,
    setPickupLocation,
    stadiumPickupText,
    setStadiumPickupText,
    desiredDepartureAt,
    setDesiredDepartureAt,
    expiresAt,
    setExpiresAt,
    passengerCount,
    setPassengerCount,
    compensation,
    setCompensation,
    note,
    setNote,
    audienceChoice,
    setAudienceChoice,
    audienceDirty,
    setAudienceDirty,
    selectedCommunityId,
    setSelectedCommunityId,
    memberships,
    membershipsFailed,
    existingRequest,
    setExistingRequest,
    journeyPolicy,
    hoomaPlaces,
    pickMeUp,
    savedRequest,
    setSavedRequest,
    publicRequests,
    loadingRequests,
    previewError,
    loadingMemberships,
    loadingExisting,
    setLoadingExisting,
    saving,
    setSaving,
    savingRef,
    error,
    setError,
    expiryVersion,
    setExpiryVersion,
    matchDayRide,
    destinationPolicy,
    pickupOptions,
    placeSource,
    placeLabel,
    eventSource,
    eventLabelText,
    hasCommunityMemberships,
    selectedMembership,
    communityChoiceAvailable,
    communityAudienceInvalid,
    communityAudienceBlockReason,
    audienceHelp,
    readOnly,
    chooseAudience,
    pickupSubmission,
    pickupMatchesStored,
    submit,
  };
}

export type RideRequestDraft = ReturnType<typeof useRideRequestDraft>;
