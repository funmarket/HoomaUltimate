import type { MeResponse } from "@hooma/contracts";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  PublicRideRequest,
  RideRequestAudienceCommand,
  RideRequestAudienceCommunity,
  RideEndpointPolicy,
  RideRequestCreateInput,
  RideRequestForOwner,
  RideRequestUpdateInput,
  RidePickupInput,
  RidePrivateLocation,
} from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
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
import type { PublicEvent } from "@hooma/contracts/events";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { contextQuery, initialRideContext } from "./RideContextSelector";
import { AddressField, RideDestinationFields } from "./RideDestinationFields";
import { RideSectionHeader } from "./RideSectionHeader";
import { RidePrivateLocationSelector } from "./RidePrivateLocationSelector";
import { startRideLifecycleRefresh } from "./ride-discovery-refresh";
import {
  dateTimeInputValue,
  dateTimeInputValueFromIso,
  destinationFormState,
  destinationInput,
  destinationLabel,
  errorMessage,
  emptyDestination,
  toIsoDateTime,
  type DestinationFormState,
} from "./ride-view-model";

type RideRequestAudienceChoice =
  "GLOBAL" | "ONE" | "ALL_CURRENT" | "ATHLETES_ONE" | "ATHLETES_ALL" | "SAVED";
type WritableRideRequestAudienceChoice = Exclude<RideRequestAudienceChoice, "SAVED">;
type HoomaMembership = MeResponse["communities"][number];

const communityAudienceCopy = "Join or create a HOOMA to share this Ride request with a community.";
const athletesAudienceCopy = "Join an Athletes community to share this Ride request with it.";

function requestIsEditable(request: RideRequestForOwner | null): boolean {
  return Boolean(
    request && request.status === "OPEN" && Date.parse(request.expiresAt) > Date.now(),
  );
}

function buildRideRequestAudience(
  choice: WritableRideRequestAudienceChoice,
  selectedCommunityId: string,
  selectedAthletesCommunityId: string,
): RideRequestAudienceCommand {
  if (choice === "ONE") {
    return { scope: "COMMUNITY", selection: "ONE", communityId: selectedCommunityId };
  }
  if (choice === "ALL_CURRENT") {
    return { scope: "COMMUNITY", selection: "ALL_CURRENT" };
  }
  if (choice === "ATHLETES_ONE") {
    return {
      scope: "ATHLETES_COMMUNITY",
      selection: "ONE",
      athletesCommunityId: selectedAthletesCommunityId,
    };
  }
  if (choice === "ATHLETES_ALL") {
    return { scope: "ATHLETES_COMMUNITY", selection: "ALL_CURRENT" };
  }
  return { scope: "GLOBAL" };
}

function writableAudienceChoice(
  choice: RideRequestAudienceChoice,
): WritableRideRequestAudienceChoice {
  if (choice === "SAVED") {
    throw new Error("Choose a new Ride request audience before replacing the saved audience");
  }
  return choice;
}

function audienceSuccessMessage(request: RideRequestForOwner, editing: boolean): string {
  const prefix = editing ? "Your Ride request is updated" : "Your Ride request is live";
  if (request.audience.scope === "GLOBAL") return `${prefix} in Ride.`;
  if (request.audience.scope === "ATHLETES_COMMUNITY") {
    const names = request.audience.athletesCommunities.map((community) => community.name);
    return `${prefix} for ${names.join(", ")}.`;
  }
  const count = request.audience.communities.length;
  if (count === 1) {
    return `${prefix} in HOOMA NOW for ${request.audience.communities[0]?.name}.`;
  }
  return `${prefix} in HOOMA NOW for ${count} HOOMAs.`;
}

function savedAudienceLabel(request: RideRequestForOwner): string {
  if (request.audience.scope === "GLOBAL") return "Everyone";
  if (request.audience.scope === "ATHLETES_COMMUNITY") {
    return request.audience.athletesCommunities.map((community) => community.name).join(", ");
  }
  return request.audience.communities.map((community) => community.name).join(", ");
}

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
function pickMeUpFailure(code: number | "unavailable"): string {
  if (code === 1)
    return "Location permission was denied. Allow location for this site, then try again.";
  if (code === 3) return "Finding your location took too long. Try again in an open area.";
  return "Your current position is unavailable. Check device location settings, then try again.";
}

/** A published Event's public area: its venue's HOOMA or city, else its venue name, else its title. */
function eventAreaLabel(eventItem: PublicEvent): string {
  return eventItem.place?.houma ?? eventItem.place?.city ?? eventItem.venueName ?? eventItem.title;
}

/** Each shortcut's title, eyebrow and purpose in the page header, as the Drive design specification names them. */
const REQUEST_SHORTCUT_COPY = new Map<
  string,
  { readonly title: string; readonly eyebrow: string; readonly purpose: string }
>([
  [
    "match-day",
    {
      title: "Match Day Ride",
      eyebrow: "FOOTBALL JOURNEYS",
      purpose:
        "Travel to a football venue or request a pickup from one. The chosen direction changes only the football endpoint.",
    },
  ],
  [
    "hooma-places",
    {
      title: "HOOMA Places",
      eyebrow: "CANONICAL DESTINATIONS AND PICKUPS",
      purpose:
        "Travel to an existing HOOMA place or request pickup from one. Published Events are also eligible.",
    },
  ],
  [
    "pick-me-up",
    {
      title: "Pick Me Up",
      eyebrow: "CURRENT LOCATION ONLY",
      purpose:
        "Request a ride from wherever you are now. The pickup is always freshly acquired from the device.",
    },
  ],
]);
/** The ordinary passenger request (Request a Ride), including a football-scoped or general entry. */
const ORDINARY_REQUEST_COPY = {
  title: "Request a Ride",
  eyebrow: "PASSENGER REQUEST",
  purpose: "Find a lift to a destination.",
} as const;

/**
 * The endpoint policy a create shortcut starts with. Only the three endpoint restrictions are
 * stored; every other shortcut is presentation only and stores nothing.
 */
function shortcutEndpointPolicy(
  shortcut: string,
  direction: "TO" | "FROM",
): RideEndpointPolicy | null {
  if (shortcut === "hooma-places") {
    return direction === "FROM" ? "HOOMA_PLACE_PICKUP" : "HOOMA_PLACE_DESTINATION";
  }
  if (shortcut === "pick-me-up") return "CURRENT_LOCATION_PICKUP";
  return null;
}

export function RideRequestCreatePage({ requestId }: { readonly requestId?: string }) {
  const { api: hoomaApi, transport, protectedError } = useHoomaFrontend();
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
  const [pickMeUpCandidate, setPickMeUpCandidate] = useState<PickMeUpCandidate | null>(null);
  const [pickMeUpStatus, setPickMeUpStatus] = useState<PickMeUpStatus>("idle");
  const [pickMeUpMessage, setPickMeUpMessage] = useState("");
  const pickMeUpAttempt = useRef(0);
  useEffect(
    () => () => {
      pickMeUpAttempt.current += 1;
    },
    [],
  );
  /** One pickup mode is active at a time. Switching clears every other reference and manual point. */
  function choosePickupMode(next: PickupMode) {
    if (next === pickupMode) return;
    pickMeUpAttempt.current += 1;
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
  function locatePickMeUp() {
    const attempt = ++pickMeUpAttempt.current;
    if (!editing) {
      setPickupLocation(null);
      setPickupAreaLabel("");
    }
    setPickMeUpMessage("");
    setPickMeUpCandidate(null);
    if (!navigator.geolocation) {
      setPickMeUpStatus("failed");
      setPickMeUpMessage(pickMeUpFailure("unavailable"));
      return;
    }
    setPickMeUpStatus("locating");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (attempt !== pickMeUpAttempt.current) return;
        const { latitude, longitude, accuracy } = position.coords;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          setPickMeUpStatus("failed");
          setPickMeUpMessage(pickMeUpFailure("unavailable"));
          return;
        }
        setPickMeUpCandidate({ latitude, longitude, accuracy });
        setPickMeUpStatus("candidate");
      },
      (error) => {
        if (attempt !== pickMeUpAttempt.current) return;
        setPickMeUpStatus("failed");
        setPickMeUpMessage(pickMeUpFailure(error.code));
      },
      // maximumAge 0 asks for a fresh fix, not a cached position from an earlier location.
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  }
  /** Stores the confirmed device position as the same private point a manual pickup uses. */
  function confirmPickMeUp() {
    if (!pickMeUpCandidate) return;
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
  const [audienceChoice, setAudienceChoice] = useState<RideRequestAudienceChoice>("GLOBAL");
  const [audienceDirty, setAudienceDirty] = useState(false);
  const [selectedCommunityId, setSelectedCommunityId] = useState("");
  const [memberships, setMemberships] = useState<HoomaMembership[]>([]);
  const [membershipsFailed, setMembershipsFailed] = useState(false);
  const [selectedAthletesCommunityId, setSelectedAthletesCommunityId] = useState("");
  const [athletesMemberships, setAthletesMemberships] = useState<RideRequestAudienceCommunity[]>(
    [],
  );
  const [athletesMembershipsFailed, setAthletesMembershipsFailed] = useState(false);
  const [loadingAthletesMemberships, setLoadingAthletesMemberships] = useState(true);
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
  const [loadingMemberships, setLoadingMemberships] = useState(true);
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

  const hasCommunityMemberships = memberships.length > 0;
  const selectedMembership = memberships.some((community) => community.id === selectedCommunityId);
  // Community choices are selectable only after the lookup has answered with at least one membership.
  const communityChoiceAvailable =
    !loadingMemberships && !membershipsFailed && hasCommunityMemberships;
  // Athletes choices follow the same rule: selectable only after an answer with at least one active membership.
  const athletesChoiceAvailable =
    !loadingAthletesMemberships && !athletesMembershipsFailed && athletesMemberships.length > 0;
  const selectedAthletesMembership = athletesMemberships.some(
    (community) => community.id === selectedAthletesCommunityId,
  );
  const athletesAudienceChoice =
    audienceChoice === "ATHLETES_ONE" || audienceChoice === "ATHLETES_ALL";
  // An edit that leaves the audience untouched sends no audience, so a failed lookup never blocks it.
  const communityAudienceInvalid =
    editing && !audienceDirty
      ? false
      : audienceChoice === "SAVED" ||
        (audienceChoice === "ALL_CURRENT" && !communityChoiceAvailable) ||
        (audienceChoice === "ONE" && (!communityChoiceAvailable || !selectedMembership)) ||
        (audienceChoice === "ATHLETES_ALL" && !athletesChoiceAvailable) ||
        (audienceChoice === "ATHLETES_ONE" &&
          (!athletesChoiceAvailable || !selectedAthletesMembership));

  function communityAudienceBlockReason(): string {
    if (athletesAudienceChoice) {
      if (athletesMembershipsFailed)
        return "Your Athletes communities could not be loaded, so this audience cannot be saved. Choose Everyone, or reload the page.";
      if (loadingAthletesMemberships)
        return "Your Athletes communities are still loading, so this audience cannot be saved yet.";
      if (athletesMemberships.length === 0) return athletesAudienceCopy;
      if (audienceChoice === "ATHLETES_ONE")
        return "Choose one Athletes community before saving this Ride request.";
    }
    if (membershipsFailed)
      return "Your HOOMAs could not be loaded, so a community audience cannot be saved. Choose Everyone, or reload the page.";
    if (loadingMemberships)
      return "Your HOOMAs are still loading, so a community audience cannot be saved yet.";
    if (!hasCommunityMemberships) return communityAudienceCopy;
    if (audienceChoice === "ONE") return "Choose one HOOMA before saving this Ride request.";
    return "Choose a new audience before saving this Ride request.";
  }

  const audienceHelp = communityAudienceInvalid
    ? communityAudienceBlockReason()
    : membershipsFailed
      ? "Your HOOMAs could not be loaded, so community audiences are unavailable."
      : athletesMembershipsFailed && athletesAudienceChoice
        ? "Your Athletes communities could not be loaded, so Athletes audiences are unavailable."
        : audienceChoice === "GLOBAL"
          ? "Visible in normal Ride request discovery."
          : audienceChoice === "ONE"
            ? "Only members of the HOOMA you choose can see it."
            : audienceChoice === "ALL_CURRENT"
              ? "Shared with every HOOMA where you are currently a member; the server resolves them when you save."
              : audienceChoice === "ATHLETES_ONE"
                ? "Only members of the Athletes community you choose can see it."
                : audienceChoice === "ATHLETES_ALL"
                  ? "Shared with every Athletes community where you are currently a member; the server resolves them when you save."
                  : "";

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

  useEffect(() => {
    let active = true;
    setLoadingAthletesMemberships(true);
    void api
      .listAthletesAudienceCommunities()
      .then((rows) => {
        if (!active) return;
        setAthletesMemberships(rows);
        setAthletesMembershipsFailed(false);
        // A chosen Athletes community that is no longer eligible is cleared; another is never substituted.
        setSelectedAthletesCommunityId((current) =>
          rows.some((community) => community.id === current) ? current : "",
        );
      })
      .catch(() => {
        if (!active) return;
        setAthletesMemberships([]);
        setAthletesMembershipsFailed(true);
      })
      .finally(() => {
        if (active) setLoadingAthletesMemberships(false);
      });
    return () => {
      active = false;
    };
  }, [api]);

  useEffect(() => {
    let active = true;
    setLoadingMemberships(true);
    void hoomaApi.identity
      .meOptional()
      .then((me) => {
        if (!active) return;
        const rows = me?.communities ?? [];
        setMemberships(rows);
        setMembershipsFailed(false);
        // A chosen HOOMA that is no longer eligible is cleared; another HOOMA is never substituted.
        setSelectedCommunityId((current) =>
          rows.some((community) => community.id === current) ? current : "",
        );
      })
      .catch(() => {
        if (!active) return;
        // The chosen intent is kept, but no community audience can be saved until the lookup succeeds.
        setMemberships([]);
        setMembershipsFailed(true);
      })
      .finally(() => {
        if (active) setLoadingMemberships(false);
      });
    return () => {
      active = false;
    };
  }, [hoomaApi]);

  const readOnly = editing && !requestIsEditable(existingRequest);

  function chooseAudience(choice: WritableRideRequestAudienceChoice) {
    // Only the explicit choice changes the audience. The chosen HOOMA, if any, is kept until it is ineligible.
    setAudienceChoice(choice);
    setAudienceDirty(true);
  }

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
            ...(audienceDirty
              ? {
                  audience: buildRideRequestAudience(
                    writableAudienceChoice(audienceChoice),
                    selectedCommunityId,
                    selectedAthletesCommunityId,
                  ),
                }
              : {}),
          } satisfies RideRequestUpdateInput)
        : await api.createRequest({
            ...baseInput,
            ...(matchDayRide ? { matchDayLeg: direction === "TO" ? "TO_GAME" : "OFF_GAME" } : {}),
            ...(journeyPolicy ? { endpointPolicy: journeyPolicy } : {}),
            audience: buildRideRequestAudience(
              writableAudienceChoice(audienceChoice),
              selectedCommunityId,
              selectedAthletesCommunityId,
            ),
          } satisfies RideRequestCreateInput);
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
            <p>{audienceSuccessMessage(savedRequest, editing)}</p>
            <p>
              {editing
                ? "Your changes are saved."
                : `Your request is live from ${savedRequest.pickupAreaLabel}. You can review or edit it in My Rides.`}
            </p>
            <div className="ride-actions">
              <a className="ride-button ride-button--primary" href="/rides/mine">
                Back to My Rides
              </a>
              {!editing ? (
                <a className="ride-button" href={createAnotherHref}>
                  Create another
                </a>
              ) : null}
            </div>
          </section>
        ) : readOnly ? null : (
          <form className="ride-form ride-form--sectioned panel" onSubmit={submit}>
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
                <strong>{direction === "TO" ? "To The Game" : "Off The Game"}</strong>. It is fixed
                once this Ride request is created.
              </p>
            ) : null}
            <section className="ride-form-section">
              {journeyEyebrow ? <p className="eyebrow">{journeyEyebrow}</p> : null}
              {pickMeUp ? currentLocationPickup : null}
              {pickupVenue}
              {venueShortcut ? null : ordinaryPickup}
              <RideDestinationFields
                destination={destination}
                onChange={setDestination}
                destinationPolicy={destinationPolicy}
                footballScoped={
                  rideContext === "MATCHDAY" && !matchDayRide && !hoomaPlaces && !pickMeUp
                }
                destinationLabel={shortcut === "pick-me-up" ? "Where are you going?" : undefined}
              />
              {venueShortcut ? ordinaryPickup : null}
              <label className="ride-field">
                <span>Desired departure</span>
                <input
                  type="datetime-local"
                  value={desiredDepartureAt}
                  onChange={(event) => setDesiredDepartureAt(event.target.value)}
                  required
                />
              </label>
            </section>
            <section className="ride-form-section">
              <p className="eyebrow">SEATS</p>
              <label className="ride-field">
                <span>Passengers</span>
                <input
                  type="number"
                  min="1"
                  inputMode="numeric"
                  value={passengerCount}
                  onChange={(event) => setPassengerCount(event.target.value)}
                  required
                />
              </label>
            </section>
            <RideCompensationFields
              mode="request"
              value={compensation}
              onChange={setCompensation}
            />
            <section className="ride-form-section ride-share-with">
              <div className="ride-form-section__header">
                <p className="eyebrow">SHARE WITH</p>
              </div>
              {editing && audienceChoice === "SAVED" && existingRequest ? (
                <p className="ride-audience-current">
                  Current saved audience: <strong>{savedAudienceLabel(existingRequest)}</strong>. It
                  stays unchanged unless you choose a new option below.
                </p>
              ) : null}
              <label className="ride-field">
                <span>Share with</span>
                <select
                  value={audienceChoice}
                  onChange={(event) =>
                    chooseAudience(event.target.value as WritableRideRequestAudienceChoice)
                  }
                  aria-describedby="ride-audience-help"
                >
                  <option value="GLOBAL">Everyone</option>
                  <option value="ONE" disabled={!communityChoiceAvailable}>
                    One of my HOOMAs
                  </option>
                  <option value="ALL_CURRENT" disabled={!communityChoiceAvailable}>
                    All my HOOMAs
                  </option>
                  <option value="ATHLETES_ONE" disabled={!athletesChoiceAvailable}>
                    One of my Athletes Communities
                  </option>
                  <option value="ATHLETES_ALL" disabled={!athletesChoiceAvailable}>
                    All my Athletes Communities
                  </option>
                  {audienceChoice === "SAVED" ? (
                    <option value="SAVED" disabled>
                      Saved audience (unchanged)
                    </option>
                  ) : null}
                </select>
              </label>
              {audienceChoice === "ONE" ? (
                <label className="ride-field ride-community-select">
                  <span>Choose one HOOMA</span>
                  <select
                    value={selectedMembership ? selectedCommunityId : ""}
                    onChange={(event) => {
                      setSelectedCommunityId(event.target.value);
                      setAudienceDirty(true);
                    }}
                    disabled={!communityChoiceAvailable}
                    required
                  >
                    <option value="">Choose a HOOMA</option>
                    {memberships.map((community) => (
                      <option key={community.id} value={community.id}>
                        {community.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {audienceChoice === "ATHLETES_ONE" ? (
                <label className="ride-field ride-community-select">
                  <span>Choose one Athletes community</span>
                  <select
                    value={selectedAthletesMembership ? selectedAthletesCommunityId : ""}
                    onChange={(event) => {
                      setSelectedAthletesCommunityId(event.target.value);
                      setAudienceDirty(true);
                    }}
                    disabled={!athletesChoiceAvailable}
                    required
                  >
                    <option value="">Choose an Athletes community</option>
                    {athletesMemberships.map((community) => (
                      <option key={community.id} value={community.id}>
                        {community.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <p className="ride-audience-note" id="ride-audience-help">
                {audienceHelp}
              </p>
            </section>
            <section className="ride-form-section">
              <p className="eyebrow">DETAILS</p>
              <label className="ride-field">
                <span>Request expires</span>
                <input
                  type="datetime-local"
                  value={expiresAt}
                  onChange={(event) => setExpiresAt(event.target.value)}
                  required
                />
              </label>
              <label className="ride-field">
                <span>Note</span>
                <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} />
              </label>
            </section>
            {error ? <p className="error">{error}</p> : null}
            <button
              className="ride-button ride-button--primary"
              type="submit"
              disabled={saving || communityAudienceInvalid}
            >
              {saving
                ? editing
                  ? "Saving..."
                  : "Creating..."
                : editing
                  ? "Save Ride request"
                  : "Request a Ride"}
            </button>
          </form>
        )}

        {!editing ? (
          <section className="ride-request-preview panel">
            <p className="eyebrow">PUBLIC RIDE REQUESTS</p>
            {loadingRequests ? <p className="muted">Loading recent Ride requests...</p> : null}
            {previewError ? <p className="error">{previewError}</p> : null}
            {!loadingRequests && !publicRequests.length ? (
              <p className="muted">No public Ride requests yet.</p>
            ) : null}
            {publicRequests.map((requestItem) => (
              <a
                className="ride-request-row"
                href={`/rides/requests/${encodeURIComponent(requestItem.id)}`}
                key={requestItem.id}
              >
                <strong>{destinationLabel(requestItem.destination)}</strong>
                <span>
                  {requestItem.pickupAreaLabel} - {requestItem.passengerCount} passenger
                  {requestItem.passengerCount === 1 ? "" : "s"}
                </span>
                <RideCompensationBadge terms={requestItem.compensationTerms} mode="request" />
              </a>
            ))}
          </section>
        ) : null}
      </section>
    </div>
  );
}
