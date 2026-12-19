import { createDeviceLocation } from "../maps/device/create-device-location";
import {
  createDeviceLocationSession,
  type DeviceLocationSession,
} from "../maps/device/device-location-session";
import type { DeviceLocationFailure } from "../maps/device/device-location";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  PublicRideRequest,
  RideRequestForOwner,
  RidePickupInput,
  RidePrivateLocation,
} from "@hooma/contracts/rides";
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
import { startRideLifecycleRefresh } from "./ride-discovery-refresh";
import {
  dateTimeInputValue,
  dateTimeInputValueFromIso,
  destinationFormState,
  errorMessage,
  emptyDestination,
  type DestinationFormState,
} from "./ride-view-model";

function requestIsEditable(request: RideRequestForOwner | null): boolean {
  return Boolean(
    request && request.status === "OPEN" && Date.parse(request.expiresAt) > Date.now(),
  );
}

/** The one pickup mode in effect: an approved Place, a published Event, or a private point. */
type PickupMode = "PLACE" | "EVENT" | "MANUAL";
type PickMeUpCandidate = {
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracy: number;
};
type PickMeUpStatus = "idle" | "locating" | "candidate" | "failed";

/** The label stored for a current-device pickup. Reverse geocoding is not required. */
const CURRENT_LOCATION_LABEL = "Current location";

/** Plain-language copy for a failed device position: denied permission, timeout or unavailable. */
function pickMeUpFailure(code: DeviceLocationFailure): string {
  if (code === "PERMISSION_DENIED")
    return "Location permission was denied. Allow location for this site, then try again.";
  if (code === "TIMEOUT") return "Finding your location took too long. Try again in an open area.";
  return "Your current position is unavailable. Check device location settings, then try again.";
}
import { useRideRequestAudience } from "./use-ride-request-audience";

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
  const [pickMeUpCandidate, setPickMeUpCandidate] = useState<PickMeUpCandidate | null>(null);
  const [pickMeUpStatus, setPickMeUpStatus] = useState<PickMeUpStatus>("idle");
  const [pickMeUpMessage, setPickMeUpMessage] = useState("");
  const pickMeUpAttempt = useRef(0);
  const pickMeUpDevice = useRef<{
    session: DeviceLocationSession;
    controller: AbortController;
    stopPermission: () => void;
  } | null>(null);
  function releasePickMeUpDevice() {
    const acquisition = pickMeUpDevice.current;
    pickMeUpDevice.current = null;
    if (!acquisition) return;
    acquisition.controller.abort();
    acquisition.stopPermission();
    acquisition.session.dispose();
  }
  useEffect(
    () => () => {
      pickMeUpAttempt.current += 1;
      releasePickMeUpDevice();
    },
    [],
  );
  /** One pickup mode is active at a time. Switching clears every other reference and manual point. */
  function choosePickupMode(next: PickupMode) {
    if (next === pickupMode) return;
    pickMeUpAttempt.current += 1;
    releasePickMeUpDevice();
    setPickupMode(next);
    setPickupPlaceId("");
    setPickupEventId("");
    setPickupAreaLabel("");
    setStadiumPickupText("");
    setPickupLocation(null);
    setPickMeUpCandidate(null);
    setPickMeUpStatus("idle");
    setPickMeUpMessage("");
  }
  function chooseDirection(next: "TO" | "FROM") {
    if (next === direction) return;
    setDirection(next);
    setDestination(next === "TO" ? { ...emptyDestination, type: "PLACE" } : emptyDestination);
    choosePickupMode(next === "FROM" && (hoomaPlaces || matchDayRide) ? "PLACE" : "MANUAL");
  }
  /**
   * Reads the requester's current device position. Nothing is stored until the requester confirms it.
   * A new request starts without a point; an edit keeps the stored point until a replacement is confirmed.
   */
  async function locatePickMeUp() {
    const attempt = ++pickMeUpAttempt.current;
    releasePickMeUpDevice();
    if (!editing) {
      setPickupLocation(null);
      setPickupAreaLabel("");
    }
    setPickMeUpMessage("");
    setPickMeUpCandidate(null);
    setPickMeUpStatus("locating");
    // Acquire lazily on the explicit action; reuse the original Global GPS authority.
    const session = createDeviceLocationSession(createDeviceLocation());
    const controller = new AbortController();
    const acquisition = { session, controller, stopPermission: () => {} };
    pickMeUpDevice.current = acquisition;
    let previousPermission = session.getPermission();
    acquisition.stopPermission = session.subscribePermission(() => {
      const permission = session.getPermission();
      const revoked =
        permission === "DENIED" || (permission === "PROMPT" && previousPermission === "GRANTED");
      previousPermission = permission;
      if (!revoked || pickMeUpDevice.current !== acquisition) return;
      pickMeUpAttempt.current += 1;
      releasePickMeUpDevice();
      // Withdraw only the unconfirmed candidate; an edit's saved point remains domain-owned.
      setPickMeUpCandidate(null);
      setPickMeUpStatus("failed");
      setPickMeUpMessage(
        permission === "DENIED"
          ? pickMeUpFailure("PERMISSION_DENIED")
          : "Location permission changed. Allow location for this site, then try again.",
      );
    });
    const result = await session.acquire(
      {
        freshness: "FRESH_REQUIRED",
        highAccuracy: true,
        timeoutMs: 15_000,
        maximumAgeMs: 0,
      },
      controller.signal,
    );
    if (attempt !== pickMeUpAttempt.current || controller.signal.aborted) return;
    if (!result.ok) {
      releasePickMeUpDevice();
      setPickMeUpStatus("failed");
      setPickMeUpMessage(pickMeUpFailure(result.reason));
      return;
    }
    setPickMeUpCandidate({
      ...result.location.coordinates,
      accuracy: result.location.accuracyMeters,
    });
    setPickMeUpStatus("candidate");
  }
  /** Stores the confirmed device position as the same private point a manual pickup uses. */
  function confirmPickMeUp() {
    if (!pickMeUpCandidate) return;
    pickMeUpAttempt.current += 1;
    releasePickMeUpDevice();
    setPickupLocation({
      label: CURRENT_LOCATION_LABEL,
      latitude: pickMeUpCandidate.latitude,
      longitude: pickMeUpCandidate.longitude,
    });
    setPickupAreaLabel(CURRENT_LOCATION_LABEL);
    setPickMeUpCandidate(null);
    setPickMeUpStatus("idle");
  }
  // A new Match Day To The Game or HOOMA Places To ride starts on its first venue, not an empty choice.
  const [destination, setDestination] = useState<DestinationFormState>(() =>
    !editing &&
    (shortcut === "match-day" ||
      shortcutEndpointPolicy(shortcut, "TO") === "HOOMA_PLACE_DESTINATION")
      ? { ...emptyDestination, type: "PLACE" }
      : emptyDestination,
  );
  const [pickupAreaLabel, setPickupAreaLabel] = useState("");
  const [pickupLocation, setPickupLocation] = useState<RidePrivateLocation | null>(null);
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
  const [publicRequests, setPublicRequests] = useState<PublicRideRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(true);
  const [previewError, setPreviewError] = useState("");
  const [loadingExisting, setLoadingExisting] = useState(editing);
  const [saving, setSaving] = useState(false);
  // A ref, not state: a second submit in the same tick must see the first one already in flight.
  const savingRef = useRef(false);
  const [error, setError] = useState("");
  const requestPreviewGeneration = useRef(0);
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
    if (editing) {
      setLoadingRequests(false);
      setPublicRequests([]);
      return;
    }
    let active = true;
    const generation = ++requestPreviewGeneration.current;
    setLoadingRequests(true);
    void api
      .listRequests({ limit: 10, context: rideContext })
      .then((page) => {
        if (active && generation === requestPreviewGeneration.current) {
          setPublicRequests(page.items);
          setPreviewError("");
        }
      })
      .catch((reason) => {
        if (active && generation === requestPreviewGeneration.current)
          setPreviewError(errorMessage(reason, "Recent Ride requests could not be loaded"));
      })
      .finally(() => {
        if (active && generation === requestPreviewGeneration.current) setLoadingRequests(false);
      });
    return () => {
      active = false;
    };
  }, [api, editing, rideContext]);

  useEffect(
    () =>
      startRideLifecycleRefresh(async () => {
        if (editing) return;
        const generation = ++requestPreviewGeneration.current;
        try {
          const page = await api.listRequests({ limit: 10, context: rideContext });
          if (generation === requestPreviewGeneration.current) {
            setPublicRequests(page.items);
            setPreviewError("");
            setLoadingRequests(false);
          }
        } catch (reason) {
          if (generation === requestPreviewGeneration.current) {
            setPreviewError(errorMessage(reason, "Recent Ride requests could not be refreshed"));
            setLoadingRequests(false);
          }
        }
      }),
    [api, editing, rideContext],
  );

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
    setPickMeUpCandidate,
    pickMeUpStatus,
    setPickMeUpStatus,
    pickMeUpMessage,
    setPickMeUpMessage,
    pickMeUpAttempt,
    pickMeUpDevice,
    releasePickMeUpDevice,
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
    setPublicRequests,
    loadingRequests,
    setLoadingRequests,
    previewError,
    setPreviewError,
    loadingMemberships,
    loadingExisting,
    setLoadingExisting,
    saving,
    setSaving,
    savingRef,
    error,
    setError,
    requestPreviewGeneration,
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
