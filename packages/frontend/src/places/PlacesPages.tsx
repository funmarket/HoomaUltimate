import { useEffect, useMemo, useState } from "react";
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
import { NearbyLocationControl, NEARBY_RADIUS_KM } from "../maps/device/NearbyLocationControl";
import { useNearbyDevicePosition } from "../maps/device/useNearbyDevicePosition";
import { matchesPlaceQuery } from "./place-discovery";
import { createPlacesApi } from "./api";
import { PlaceForm } from "./PlaceForm";
import { usePlacesText, type PlacesText } from "./use-places-text";

export { PlaceDetailPage } from "./PlaceDetailPage";

type PlaceFormInput = Parameters<Parameters<typeof PlaceForm>[0]["onSubmit"]>[0];

function locationLabel(place: PublicPlaceSummary): string {
  return [place.houma, place.city].filter(Boolean).join(" · ") || place.address;
}

function nextEventTime(event: PublicEvent, locale?: string): string {
  const startsAt = new Date(event.startsAt);
  try {
    return new Intl.DateTimeFormat(locale, {
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: event.timezone,
    }).format(startsAt);
  } catch {
    return startsAt.toLocaleString(locale, {
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
}

function PlaceDirectoryCard({
  place,
  nextEvent,
  t,
  locale,
}: {
  readonly place: PublicPlaceSummary;
  readonly nextEvent?: PublicEvent | undefined;
  readonly t: PlacesText;
  readonly locale: string | undefined;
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
            <p className="eyebrow">
              {t("next", {
                time: nextEventTime(nextEvent, locale),
              })}
            </p>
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
  const { t, language } = usePlacesText();
  const locale = language === "en" ? undefined : language;
  const { transport } = useHoomaFrontend();
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const pitchApi = useMemo(() => createPitchApi(transport), [transport]);
  const eventApi = useEventApi();
  const [places, setPlaces] = useState<PublicPlaceSummary[]>([]);
  const [watchEvents, setWatchEvents] = useState<PublicEvent[]>([]);
  const [spotOrigin, setSpotOrigin] = useState<PlaceSubmissionOrigin>("OWNER");
  const [error, setError] = useState("");

  const [query, setQuery] = useState("");
  const nearby = useNearbyDevicePosition("You can still search Spots.");
  const nearbyPoint = nearby.point;

  useEffect(() => {
    let active = true;
    void Promise.all([
      nearbyPoint ? placesApi.nearby(nearbyPoint, NEARBY_RADIUS_KM) : placesApi.list(),
      pitchApi.list(),
    ])
      .then(([allPlaces, pitches]) => {
        if (!active) return;
        const pitchPlaceIds = new Set(pitches.map((pitch) => pitch.place.id));
        setPlaces(allPlaces.filter((place) => !pitchPlaceIds.has(place.id)));
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to load Spots");
      });
    return () => {
      active = false;
    };
  }, [placesApi, pitchApi, nearbyPoint]);

  useEffect(() => {
    void eventApi
      .publicWatch()
      .then((page) => setWatchEvents(page.items))
      .catch(() => setWatchEvents([]));
  }, [eventApi]);

  const matchingPlaces = useMemo(
    () => places.filter((place) => matchesPlaceQuery(place, query)),
    [places, query],
  );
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
        <WatchSectionNavigation active="spots" translateLabel={t} />
      </div>

      <div className="hooma-lane--nav">
        <div className="place-source-tabs" role="tablist" aria-label={t("source")}>
          <button
            type="button"
            role="tab"
            aria-selected={spotOrigin === "OWNER"}
            className={spotOrigin === "OWNER" ? "place-source-tab is-active" : "place-source-tab"}
            onClick={() => setSpotOrigin("OWNER")}
          >
            {t("byOwner")}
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
          <span>{t("search")}</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <NearbyLocationControl
          nearby={nearby}
          noun="Spots"
          labels={{
            finding: t("findingLocation"),
            clear: t("clearNearby"),
            locate: t("useLocation"),
            showing: t("nearby", { radius: NEARBY_RADIUS_KM }),
            error: t("locationError"),
          }}
        />
      </div>

      {error ? (
        <div className="hooma-lane--content">
          <p className="error">{language === "en" ? error : t("loadSpots")}</p>
        </div>
      ) : null}
      <div className="hooma-lane--content">
        <div className="place-directory">
          {visiblePlaces.map((place) => (
            <PlaceDirectoryCard
              key={place.id}
              place={place}
              t={t}
              locale={locale}
              nextEvent={nextEventByPlace.get(place.id)}
            />
          ))}
          {!visiblePlaces.length && !error ? (
            <p className="muted">
              {query.trim() || nearbyPoint
                ? t("noMatches")
                : spotOrigin === "OWNER"
                  ? t("emptyOwner")
                  : t("emptyFans")}
            </p>
          ) : null}
        </div>
      </div>

      {unclassifiedPlaces.length ? (
        <div className="hooma-lane--content">
          <section className="panel">
            <p className="eyebrow">{t("pendingSource")}</p>
            <p className="muted">{t("pendingSourceNote")}</p>
            <div className="place-directory">
              {unclassifiedPlaces.map((place) => (
                <PlaceDirectoryCard
                  key={place.id}
                  place={place}
                  t={t}
                  locale={locale}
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
