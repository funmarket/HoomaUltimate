import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  PlaceSubmissionOrigin,
  PlaceSuggestionResult,
  PublicPlaceSummary,
} from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { PageBanner } from "../page-banner/PageBanner";
import type { PublicEvent } from "../events/api";
import { useEventApi } from "../events/useEventApi";
import { createPitchApi } from "../pitch/api";
import { WatchSectionNavigation } from "../watch/WatchSectionNavigation";
import { createBrowserDeviceLocation } from "../maps/device/browser-device-location";
import { createDeviceLocationSession } from "../maps/device/device-location-session";
import { matchesPlaceQuery, nearbyPlaces } from "./place-discovery";
import { createPlacesApi } from "./api";
import { PlaceForm } from "./PlaceForm";

export { PlaceDetailPage } from "./PlaceDetailPage";

type PlaceFormInput = Parameters<Parameters<typeof PlaceForm>[0]["onSubmit"]>[0];

function locationLabel(place: PublicPlaceSummary): string {
  return [place.houma, place.city].filter(Boolean).join(" · ") || place.address;
}

function nextEventTime(event: PublicEvent): string {
  const startsAt = new Date(event.startsAt);
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: event.timezone,
    }).format(startsAt);
  } catch {
    return startsAt.toLocaleString(undefined, {
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
}

function PlaceDirectoryCard({
  place,
  nextEvent,
}: {
  readonly place: PublicPlaceSummary;
  readonly nextEvent?: PublicEvent | undefined;
}) {
  return (
    <a className="place-card place-card--directory" href={`/places/${place.id}`}>
      <div className="place-card__copy">
        {place.category ? <span className="eyebrow">{place.category}</span> : null}
        <h2>{place.name}</h2>
        <p>{locationLabel(place)}</p>
        <small>{place.address}</small>
        {nextEvent ? (
          <div>
            <p className="eyebrow">NEXT · {nextEventTime(nextEvent)}</p>
            <strong>{nextEvent.title}</strong>
          </div>
        ) : null}
      </div>
      <div className="place-card__media">
        {place.imageUrl ? <img src={place.imageUrl} alt="" /> : <span>HOOMA</span>}
      </div>
    </a>
  );
}

function duplicateMatchLabel(result: PlaceSuggestionResult): string {
  switch (result.matchedBy) {
    case "PHONE":
      return "the same canonical phone number";
    case "WEBSITE":
      return "the same canonical website";
    case "NAME_COORDINATES":
      return "the same name and coordinates";
    case "NAME_ADDRESS":
    default:
      return "the same normalized name and address";
  }
}

export function PlacesPage() {
  const { transport } = useHoomaFrontend();
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const pitchApi = useMemo(() => createPitchApi(transport), [transport]);
  const eventApi = useEventApi();
  const [places, setPlaces] = useState<PublicPlaceSummary[]>([]);
  const [watchEvents, setWatchEvents] = useState<PublicEvent[]>([]);
  const [spotOrigin, setSpotOrigin] = useState<PlaceSubmissionOrigin>("OWNER");
  const [error, setError] = useState("");

  const [query, setQuery] = useState("");
  const [nearbyPoint, setNearbyPoint] = useState<GeographicCoordinates | null>(null);
  const [locationPending, setLocationPending] = useState(false);
  const [locationError, setLocationError] = useState("");
  const locationRequest = useRef<AbortController | null>(null);

  useEffect(() => () => locationRequest.current?.abort(), []);

  async function locate() {
    locationRequest.current?.abort();
    const request = new AbortController();
    locationRequest.current = request;
    const session = createDeviceLocationSession(createBrowserDeviceLocation());
    setLocationError("");
    setLocationPending(true);
    try {
      const result = await session.acquire(
        { freshness: "FRESH_REQUIRED", maximumAgeMs: 0, timeoutMs: 10_000, highAccuracy: true },
        request.signal,
      );
      if (request.signal.aborted) return;
      if (result.ok) setNearbyPoint(result.location.coordinates);
      else setLocationError("Unable to get your location. You can still search Spots.");
    } catch {
      if (!request.signal.aborted)
        setLocationError("Unable to get your location. You can still search Spots.");
    } finally {
      session.dispose();
      if (!request.signal.aborted) {
        setLocationPending(false);
        locationRequest.current = null;
      }
    }
  }

  useEffect(() => {
    void Promise.all([placesApi.list(), pitchApi.list()])
      .then(([allPlaces, pitches]) => {
        const pitchPlaceIds = new Set(pitches.map((pitch) => pitch.place.id));
        setPlaces(allPlaces.filter((place) => !pitchPlaceIds.has(place.id)));
      })
      .catch((reason) =>
        setError(reason instanceof Error ? reason.message : "Unable to load Spots"),
      );
    void eventApi
      .publicWatch()
      .then((page) => setWatchEvents(page.items))
      .catch(() => setWatchEvents([]));
  }, [placesApi, pitchApi, eventApi]);

  const matchingPlaces = useMemo(() => {
    const matches = places.filter((place) => matchesPlaceQuery(place, query));
    return nearbyPoint ? nearbyPlaces(matches, nearbyPoint) : matches;
  }, [places, query, nearbyPoint]);
  const visiblePlaces = matchingPlaces.filter((place) => place.submissionOrigin === spotOrigin);
  const unclassifiedPlaces = matchingPlaces.filter((place) => place.submissionOrigin === null);

  const nextEventByPlace = useMemo(() => {
    const now = Date.now();
    const upcoming = watchEvents
      .filter(
        (event) =>
          event.placeId &&
          event.status !== "COMPLETED" &&
          Number.isFinite(new Date(event.startsAt).getTime()) &&
          new Date(event.startsAt).getTime() >= now,
      )
      .sort(
        (left, right) => new Date(left.startsAt).getTime() - new Date(right.startsAt).getTime(),
      );
    const byPlace = new Map<string, PublicEvent>();
    for (const event of upcoming) {
      if (event.placeId && !byPlace.has(event.placeId)) byPlace.set(event.placeId, event);
    }
    return byPlace;
  }, [watchEvents]);

  return (
    <section className="place-page">
      <PageBanner placementId="PLACES_TOP" className="page-banner--places" />

      <div className="hooma-lane--nav">
        <WatchSectionNavigation active="spots" />
      </div>

      <div className="hooma-lane--nav">
        <div className="place-source-tabs" role="tablist" aria-label="Spot source">
          <button
            type="button"
            role="tab"
            aria-selected={spotOrigin === "OWNER"}
            className={spotOrigin === "OWNER" ? "place-source-tab is-active" : "place-source-tab"}
            onClick={() => setSpotOrigin("OWNER")}
          >
            By Owner
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={spotOrigin === "FANHUB"}
            className={spotOrigin === "FANHUB" ? "place-source-tab is-active" : "place-source-tab"}
            onClick={() => setSpotOrigin("FANHUB")}
          >
            FanHub
          </button>
        </div>
      </div>

      <div className="hooma-lane--content">
        <label className="hooma-field">
          <span>Search Spots</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <button
          type="button"
          className="hooma-outline-control hooma-action"
          disabled={locationPending}
          onClick={() => {
            if (nearbyPoint) setNearbyPoint(null);
            else void locate();
          }}
        >
          {locationPending
            ? "Finding your location…"
            : nearbyPoint
              ? "Clear nearby filter"
              : "Use my current location"}
        </button>
        {nearbyPoint ? <p role="status">Showing Spots within 25 km, closest first.</p> : null}
        {locationError ? <p role="alert">{locationError}</p> : null}
      </div>

      {error ? (
        <div className="hooma-lane--content">
          <p className="error">{error}</p>
        </div>
      ) : null}
      <div className="hooma-lane--content">
        <div className="place-directory">
          {visiblePlaces.map((place) => (
            <PlaceDirectoryCard
              key={place.id}
              place={place}
              nextEvent={nextEventByPlace.get(place.id)}
            />
          ))}
          {!visiblePlaces.length && !error ? (
            <p className="muted">
              {query.trim() || nearbyPoint
                ? "No matching Spots."
                : spotOrigin === "OWNER"
                  ? "No owner-submitted Spots yet."
                  : "No FanHub Spots yet."}
            </p>
          ) : null}
        </div>
      </div>

      {unclassifiedPlaces.length ? (
        <div className="hooma-lane--content">
          <section className="panel">
            <p className="eyebrow">SOURCE PENDING VERIFICATION</p>
            <p className="muted">
              These existing Places predate durable source tracking. HOOMA keeps them visible
              without inventing whether they were added by an owner or FanHub.
            </p>
            <div className="place-directory">
              {unclassifiedPlaces.map((place) => (
                <PlaceDirectoryCard
                  key={place.id}
                  place={place}
                  nextEvent={nextEventByPlace.get(place.id)}
                />
              ))}
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}

export function AddPlacePage() {
  const { transport, protectedError } = useHoomaFrontend();
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const [submissionOrigin, setSubmissionOrigin] = useState<PlaceSubmissionOrigin>("FANHUB");
  const [error, setError] = useState("");
  const [submissionResult, setSubmissionResult] = useState<PlaceSuggestionResult | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(input: PlaceFormInput) {
    const { imageFiles, ...placeInput } = input;
    void imageFiles;
    setPending(true);
    setError("");
    try {
      const result = await placesApi.suggest({ ...placeInput, submissionOrigin });
      setSubmissionResult(result);
    } catch (reason) {
      setError(protectedError(reason, "Unable to submit Place"));
    } finally {
      setPending(false);
    }
  }

  if (submissionResult) {
    const placeId = submissionResult.place.id;
    if (submissionResult.outcome === "EXISTING") {
      const activeApproved = submissionResult.status === "APPROVED" && !submissionResult.archivedAt;
      return (
        <div className="hooma-lane--content">
          <section className="place-page">
            <div className="place-submitted panel">
              <p className="eyebrow">EXISTING PLACE FOUND</p>
              <h1>No duplicate created</h1>
              <p>
                HOOMA found {duplicateMatchLabel(submissionResult)} for{" "}
                {submissionResult.place.name}. The existing canonical Place was kept.
              </p>
              {submissionResult.archivedAt ? (
                <p className="muted">
                  This Place is archived. A new physical Place was not created because that would
                  duplicate the canonical venue record.
                </p>
              ) : submissionResult.status === "PENDING" ? (
                <p className="muted">This Place is already waiting for App Admin review.</p>
              ) : null}
              <div className="place-detail-actions">
                {activeApproved ? (
                  <a className="place-primary-link" href={`/places/${placeId}`}>
                    View existing Place
                  </a>
                ) : null}
                {activeApproved && submissionOrigin === "OWNER" ? (
                  <a href={`/places/${placeId}?claim=1`}>Claim this Place</a>
                ) : null}
                <a href="/places">Back to Spots</a>
              </div>
            </div>
          </section>
        </div>
      );
    }

    return (
      <div className="hooma-lane--content">
        <section className="place-page">
          <div className="place-submitted panel">
            <p className="eyebrow">SUBMITTED</p>
            <h1>Place submitted</h1>
            <p>
              {submissionOrigin === "OWNER"
                ? "The App Admin will review this Spot first. Your ownership claim stays separate and can be verified after the Place itself is approved."
                : "The App Admin will review this Spot. Community suggestions appear in FanHub. If the real owner claims it later, the same canonical Place is kept and the FanHub source remains unchanged."}
            </p>
            <div className="place-detail-actions">
              <a className="place-primary-link" href={`/places/${placeId}/edit`}>
                Manage submitted Place
              </a>
              <a href="/watch">Back to Watch</a>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="hooma-lane--content">
      <section className="place-page place-form-page">
        <header className="place-page__header place-form-page__header">
          <div>
            <p className="eyebrow">ADD A PLACE</p>
            <h1>Add a Watch Spot</h1>
            <p>Add a café, lounge, restaurant or other place where people can watch together.</p>
          </div>
        </header>

        <section className="panel place-source-choice">
          <p className="eyebrow">WHO IS ADDING THIS SPOT?</p>
          <div className="place-source-tabs" role="tablist" aria-label="Place submission source">
            <button
              type="button"
              role="tab"
              aria-selected={submissionOrigin === "OWNER"}
              className={
                submissionOrigin === "OWNER" ? "place-source-tab is-active" : "place-source-tab"
              }
              onClick={() => setSubmissionOrigin("OWNER")}
            >
              By Owner
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={submissionOrigin === "FANHUB"}
              className={
                submissionOrigin === "FANHUB" ? "place-source-tab is-active" : "place-source-tab"
              }
              onClick={() => setSubmissionOrigin("FANHUB")}
            >
              FanHub
            </button>
          </div>
          <p className="muted">
            {submissionOrigin === "OWNER"
              ? "Choose By Owner only when you own or manage this business. This creates an ownership claim on the same Place; verification remains a separate Admin decision."
              : "FanHub is for any registered HOOMA member suggesting a Spot for the community. Suggesting it does not make you its owner."}
          </p>
        </section>

        <PlaceForm submitLabel="Submit Place" pending={pending} onSubmit={submit} />
        {error ? <p className="error">{error}</p> : null}
      </section>
    </div>
  );
}
