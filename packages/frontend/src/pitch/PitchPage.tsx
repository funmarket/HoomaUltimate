import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { PublicPitch } from "@hooma/contracts/pitch";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useHoomaFrontend } from "../context";
import { createBrowserDeviceLocation } from "../maps/device/browser-device-location";
import {
  createDeviceLocationSession,
  type DeviceLocationSession,
} from "../maps/device/device-location-session";
import { PageBanner } from "../page-banner/PageBanner";
import { createPitchApi } from "./api";
import { PitchAvailabilityResults } from "./PitchAvailabilityResults";
import { PitchBookingAttemptRecovery } from "./PitchBookingAttemptRecovery";
import { PitchReservationSheet } from "./PitchReservationSheet";
import { CrosshairIcon } from "../ui/HoomaIcons";
import { PitchSearchBar } from "./PitchSearchBar";
import { PitchTicket } from "./PitchTicket";
import { parsePitchSearchFilters, serializePitchSearchFilters } from "./pitch-search-state";
import { pitchBookingInteractionContext } from "./pitch-booking-interaction";
import {
  pitchReservationTargetFromSlot,
  pitchReservationTargetKey,
} from "./pitch-reservation-target";
import { usePitchReservation } from "./usePitchReservation";
import { usePitchAvailabilitySearch } from "./usePitchAvailabilitySearch";

type PitchSource = "OWNER" | "FANHUB" | "LEGACY";

export function PitchPage() {
  const { api: hoomaApi, transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [searchParams, setSearchParams] = useSearchParams();
  const searchKey = searchParams.toString();
  const today = localDateString();
  const filters = useMemo(() => parsePitchSearchFilters(searchKey, today), [searchKey, today]);
  const filterQuery = serializePitchSearchFilters(filters);
  const searchActive = searchParams.has("date");
  const [nearbyLocation, setNearbyLocation] = useState<GeographicCoordinates | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [nearbyRevision, setNearbyRevision] = useState(0);
  const [nearbyPending, setNearbyPending] = useState(false);
  const [nearbyError, setNearbyError] = useState("");
  const nearbyRequest = useRef(0);
  const deviceSession = useRef<DeviceLocationSession | null>(null);
  const locationAbort = useRef<AbortController | null>(null);
  function reservationContext(params: URLSearchParams): string {
    const query = serializePitchSearchFilters(parsePitchSearchFilters(params.toString(), today));
    return `${pitchBookingInteractionContext(params, params.has("date"), query)}:nearby-${nearbyRevision}`;
  }
  const selectedBookingResourceId = searchParams.get("bookResource");
  const searchContext = reservationContext(searchParams);
  const rebookResourceId = searchParams.get("rebookResourceId");
  const rebookPreferredStart = searchParams.get("rebookPreferredStart");
  const [items, setItems] = useState<PublicPitch[]>([]);
  const availabilityQuery = useMemo(
    () => ({
      ...filters,
      ...(selectedBookingResourceId ? { resourceId: selectedBookingResourceId } : {}),
      ...(nearbyLocation
        ? { lat: nearbyLocation.latitude, lng: nearbyLocation.longitude, radiusKm: 25 }
        : {}),
    }),
    [filters, nearbyLocation, selectedBookingResourceId],
  );
  const [activeSource, setActiveSource] = useState<PitchSource>("OWNER");
  const [error, setError] = useState("");
  const reservationFlow = usePitchReservation({
    hoomaApi,
    api,
    protectedError,
    searchParams,
    setSearchParams,
    contextFor: reservationContext,
  });
  const { reservation, pendingSlot, recovery: bookingRecovery } = reservationFlow;
  const {
    availability,
    loading: availabilityLoading,
    error: availabilityError,
  } = usePitchAvailabilitySearch(
    api,
    availabilityQuery,
    searchContext,
    searchActive,
    protectedError,
  );

  useEffect(
    () => () => {
      nearbyRequest.current += 1;
      locationAbort.current?.abort();
      deviceSession.current?.dispose();
      locationAbort.current = null;
      deviceSession.current = null;
    },
    [],
  );

  async function searchNearby() {
    nearbyRequest.current += 1;
    const requestId = nearbyRequest.current;
    locationAbort.current?.abort();
    deviceSession.current?.dispose();
    const controller = new AbortController();
    const session = createDeviceLocationSession(createBrowserDeviceLocation());
    locationAbort.current = controller;
    deviceSession.current = session;
    setNearbyPending(true);
    setNearbyError("");
    try {
      const result = await session.acquire(
        {
          freshness: "FRESH_REQUIRED",
          timeoutMs: 10_000,
          maximumAgeMs: 0,
          highAccuracy: true,
        },
        controller.signal,
      );
      if (requestId !== nearbyRequest.current) return;
      if (!result.ok) {
        const messages = {
          PERMISSION_DENIED: "Location permission was denied. You can still search by area.",
          UNAVAILABLE: "Your location is unavailable. You can still search by area.",
          TIMEOUT: "Location took too long. Try again or search by area.",
          UNSUPPORTED: "This device does not support location. You can still search by area.",
          CANCELLED: "",
          INVALID_OPTIONS: "Location could not be requested. Try again.",
          INVALID_POSITION: "Your device returned an invalid location. Try again.",
          STALE_POSITION: "A fresh location was unavailable. Try again.",
          LOW_ACCURACY: "Your location was not accurate enough. Try again.",
        } as const;
        setNearbyError(messages[result.reason]);
        return;
      }
      setNearbyLocation(result.location.coordinates);
      setNearbyRevision((revision) => revision + 1);
      if (!searchParams.has("date")) setSearchParams(serializePitchSearchFilters(filters));
    } catch {
      if (requestId === nearbyRequest.current)
        setNearbyError("Unable to get your location. You can still search by area.");
    } finally {
      if (requestId === nearbyRequest.current) {
        setNearbyPending(false);
        session.dispose();
        deviceSession.current = null;
        locationAbort.current = null;
      }
    }
  }

  useEffect(() => {
    setError("");
    void api
      .list()
      .then(setItems)
      .catch((reason) =>
        setError(reason instanceof Error ? reason.message : "Unable to load Pitch"),
      );
  }, [api]);

  const grouped = useMemo(
    () => ({
      OWNER: items.filter((item) => item.directorySource === "OWNER"),
      FANHUB: items.filter((item) => item.directorySource === "FANHUB"),
      LEGACY: items.filter((item) => item.directorySource == null),
    }),
    [items],
  );

  const visibleItems = grouped[activeSource];

  const sourceSummary =
    activeSource === "OWNER"
      ? `${visibleItems.length} ${visibleItems.length === 1 ? "pitch" : "pitches"} in By Owner`
      : activeSource === "FANHUB"
        ? `${visibleItems.length} ${visibleItems.length === 1 ? "pitch" : "pitches"} from FanHub`
        : `${visibleItems.length} ${visibleItems.length === 1 ? "pitch" : "pitches"} with source pending`;

  return (
    <section className="pitch-page">
      <PageBanner placementId="PITCH_TOP" className="page-banner--pitch" />
      <div className="hooma-lane--content">
        <section className="pitch-availability-search" aria-labelledby="pitch-search-heading">
          <div>
            <p className="pitch-detail-hero__eyebrow">FIND A FIELD</p>
            <h1 id="pitch-search-heading">Search available pitches</h1>
            <p className="muted">
              Availability and prices come from each venue’s current schedule.
            </p>
          </div>
          <PitchSearchBar
            key={filterQuery}
            filters={filters}
            open={filtersOpen}
            onOpenChange={setFiltersOpen}
            onSearch={(nextFilters) => {
              setFiltersOpen(false);
              nearbyRequest.current += 1;
              locationAbort.current?.abort();
              deviceSession.current?.dispose();
              setNearbyLocation(null);
              setNearbyRevision((revision) => revision + 1);
              setNearbyPending(false);
              setNearbyError("");
              reservationFlow.close();
              setSearchParams(serializePitchSearchFilters(nextFilters));
            }}
          />
          <div className="pitch-search-nearby">
            <div className="pitch-search-actions">
              <button type="button" onClick={() => void searchNearby()} disabled={nearbyPending}>
                <CrosshairIcon size={20} />
                <span className="pitch-search-nearby__long">
                  {nearbyPending ? "Finding your location…" : "Use my current location"}
                </span>
                <span className="pitch-search-nearby__short" aria-hidden="true">
                  {nearbyPending ? "Finding…" : "Near me"}
                </span>
              </button>
              <Link className="pitch-action pitch-action--active" to="/pitch/bookings">
                My bookings
              </Link>
            </div>
            <p className="muted">
              Uses one fresh location for this search; it is not saved to your profile.
            </p>
            {nearbyLocation ? (
              <p className="muted" role="status">
                Searching within 25 km of your current location.
              </p>
            ) : null}
            {nearbyError ? (
              <p className="error" role="alert">
                {nearbyError}
              </p>
            ) : null}
          </div>
        </section>
      </div>

      <div className="hooma-lane--content">
        <PitchBookingAttemptRecovery
          attempts={bookingRecovery.attempts}
          pendingAttemptKey={bookingRecovery.pendingAttemptKey}
          changedQuotes={bookingRecovery.changedQuotes}
          onRetry={(attempt, paymentMethod) =>
            void bookingRecovery.retryUncertainBooking(attempt, paymentMethod)
          }
        />
        {!reservation && reservationFlow.error ? (
          <p className="error" role="alert">
            {reservationFlow.error}
          </p>
        ) : null}
      </div>

      {searchActive ? (
        <div className="hooma-lane--content">
          <section className="pitch-availability" aria-live="polite">
            {rebookResourceId ? (
              <p className="muted" role="status">
                Rebooking defaults are prefilled. Choose an available time for the same field; the
                current price and reservation rules will be checked again.
                {rebookPreferredStart ? ` Preferred venue time: ${rebookPreferredStart}.` : ""}
              </p>
            ) : null}
            {availabilityLoading ? <p className="status">Checking real availability…</p> : null}
            {availabilityError ? <p className="error">{availabilityError}</p> : null}
            {searchParams.has("bookResource") &&
            searchParams.has("bookStartsAt") &&
            availability &&
            !availabilityLoading &&
            !availability.items.some(
              (slot) =>
                slot.resourceId === searchParams.get("bookResource") &&
                slot.startsAt === searchParams.get("bookStartsAt"),
            ) ? (
              <p className="muted" role="status">
                The selected field and time are no longer available. Choose another time to
                continue.
              </p>
            ) : null}
            {availability && !availabilityLoading && !availabilityError ? (
              <PitchAvailabilityResults
                slots={availability.items.filter(
                  (slot) => !rebookResourceId || slot.resourceId === rebookResourceId,
                )}
                bookingIntent={
                  searchParams.has("bookResource") && searchParams.has("bookStartsAt")
                    ? {
                        resourceId: searchParams.get("bookResource")!,
                        startsAt: searchParams.get("bookStartsAt")!,
                      }
                    : null
                }
                onBook={(slot) => void reservationFlow.open(pitchReservationTargetFromSlot(slot))}
                pending={pendingSlot}
              />
            ) : null}
          </section>
        </div>
      ) : null}

      <div className="hooma-lane--content">
        <a className="pitch-add-action" href="/pitch/new">
          <span aria-hidden="true">+</span>
          Add a Pitch
        </a>
      </div>

      <div className="hooma-lane--nav">
        <div className="pitch-source-tabs" role="tablist" aria-label="Pitch source">
          <button
            type="button"
            role="tab"
            aria-selected={activeSource === "OWNER"}
            className={activeSource === "OWNER" ? "pitch-source-tab is-active" : "pitch-source-tab"}
            onClick={() => setActiveSource("OWNER")}
          >
            <span>By Owner</span>
            <small>{grouped.OWNER.length}</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSource === "FANHUB"}
            className={
              activeSource === "FANHUB" ? "pitch-source-tab is-active" : "pitch-source-tab"
            }
            onClick={() => setActiveSource("FANHUB")}
          >
            <span>FanHub</span>
            <small>{grouped.FANHUB.length}</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSource === "LEGACY"}
            className={
              activeSource === "LEGACY" ? "pitch-source-tab is-active" : "pitch-source-tab"
            }
            onClick={() => setActiveSource("LEGACY")}
          >
            <span>Source pending</span>
            <small>{grouped.LEGACY.length}</small>
          </button>
        </div>
      </div>

      {error ? (
        <div className="hooma-lane--content">
          <p className="error">{error}</p>
        </div>
      ) : null}

      <div className="hooma-lane--content">
        <div className="pitch-directory-heading">
          <strong>{sourceSummary}</strong>
        </div>
      </div>

      <div className="hooma-lane--content">
        <div className="pitch-directory">
          {visibleItems.map((item) => (
            <PitchTicket item={item} key={item.id} />
          ))}

          {!visibleItems.length && !error ? (
            <div className="pitch-empty panel">
              <h2>No pitches in this section yet</h2>
              <p className="muted">
                {activeSource === "LEGACY"
                  ? "Approved historical pitches with unresolved source will appear here."
                  : "Approved pitches will appear here when available."}
              </p>
            </div>
          ) : null}
        </div>
      </div>

      {reservation ? (
        <div className="hooma-lane--content">
          <PitchReservationSheet
            target={reservation.target}
            quote={reservation.quote}
            placePhone={reservationFlow.placePhone}
            paymentMethod={reservationFlow.paymentMethod}
            onPaymentMethodChange={reservationFlow.setPaymentMethod}
            onConfirm={(method) => void reservationFlow.confirm(method)}
            onClose={reservationFlow.close}
            confirming={
              reservation.quote !== null &&
              pendingSlot === pitchReservationTargetKey(reservation.target)
            }
            error={reservationFlow.error}
            notice={reservationFlow.notice}
          />
        </div>
      ) : null}
    </section>
  );
}

function localDateString(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
