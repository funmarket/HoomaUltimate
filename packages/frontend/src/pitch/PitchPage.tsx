import { BadgeDisclosureScope } from "@hooma/ui/badges";
import { usePitchText } from "./use-pitch-text";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { PublicPitch } from "@hooma/contracts/pitch";
import { placeSubmissionOriginSchema } from "@hooma/contracts/places";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { useHoomaFrontend } from "../context";
import { createDeviceLocation } from "../maps/device/create-device-location";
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

export function PitchPage() {
  const { t } = usePitchText();
  const { api: hoomaApi, transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [searchParams, setSearchParams] = useSearchParams();
  const searchKey = searchParams.toString();
  const today = localDateString();
  const filters = useMemo(() => parsePitchSearchFilters(searchKey, today), [searchKey, today]);
  const { submissionOrigin, ...fieldFilters } = filters;
  const filterQuery = serializePitchSearchFilters(fieldFilters);
  const searchActive = searchParams.has("date");
  const [nearbyLocation, setNearbyLocation] = useState<GeographicCoordinates | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [nearbyRevision, setNearbyRevision] = useState(0);
  const [nearbyPending, setNearbyPending] = useState(false);
  const [nearbyError, setNearbyError] = useState<Parameters<typeof t>[0] | "">("");
  const nearbyRequest = useRef(0);
  const deviceSession = useRef<DeviceLocationSession | null>(null);
  const locationAbort = useRef<AbortController | null>(null);
  function reservationContext(params: URLSearchParams): string {
    const query = serializePitchSearchFilters(parsePitchSearchFilters(params.toString(), today));
    return `${pitchBookingInteractionContext(params, params.has("date"), query)}:duration-${params.get("bookDuration") ?? ""}:nearby-${nearbyRevision}`;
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
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [loadError, setError] = useState<string | null>("");
  const error = loadError ?? t("pitchLoadError");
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
    const session = createDeviceLocationSession(createDeviceLocation());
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
          PERMISSION_DENIED: "locationDenied",
          UNAVAILABLE: "locationUnavailable",
          TIMEOUT: "locationTimeout",
          UNSUPPORTED: "locationUnsupported",
          CANCELLED: "",
          INVALID_OPTIONS: "locationInvalidOptions",
          INVALID_POSITION: "locationInvalid",
          STALE_POSITION: "locationStale",
          LOW_ACCURACY: "locationAccuracy",
        } as const;
        setNearbyError(messages[result.reason]);
        return;
      }
      setNearbyLocation(result.location.coordinates);
      setNearbyRevision((revision) => revision + 1);
      if (!searchParams.has("date")) setSearchParams(serializePitchSearchFilters(filters));
    } catch {
      if (requestId === nearbyRequest.current) setNearbyError("locationError");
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
    const controller = new AbortController();
    setDirectoryLoading(true);
    setItems([]);
    setError("");
    void api
      .list(controller.signal, submissionOrigin)
      .then((next) => {
        if (!controller.signal.aborted) setItems(next);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setDirectoryLoading(false);
      });
    return () => controller.abort();
  }, [api, submissionOrigin]);

  function changeSubmissionOrigin(value: string) {
    const nextOrigin = placeSubmissionOriginSchema.safeParse(value).data;
    const params = new URLSearchParams(serializePitchSearchFilters(filters));
    if (nextOrigin) params.set("submissionOrigin", nextOrigin);
    else params.delete("submissionOrigin");
    if (!searchActive) params.delete("date");
    reservationFlow.close();
    setSearchParams(params);
  }

  return (
    <section className="pitch-page">
      <PageBanner placementId="PITCH_TOP" className="page-banner--pitch" />
      <div className="hooma-lane--content">
        <section className="pitch-availability-search" aria-labelledby="pitch-search-heading">
          <div>
            <p className="pitch-detail-hero__eyebrow">{t("findEyebrow")}</p>
            <h1 id="pitch-search-heading">{t("findTitle")}</h1>
            <p className="muted">{t("liveRates")}</p>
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
          <label className="hooma-touch-field">
            <span>{t("submissionSource")}</span>
            <select
              value={submissionOrigin ?? ""}
              onChange={(event) => changeSubmissionOrigin(event.target.value)}
            >
              <option value="">{t("allSubmissionSources")}</option>
              <option value="OWNER">{t("ownerOption")}</option>
              <option value="FANHUB">{t("byFanOption")}</option>
            </select>
          </label>
          <div className="pitch-search-nearby">
            <div className="pitch-search-actions">
              <button
                type="button"
                onClick={() => void searchNearby()}
                disabled={nearbyPending}
                aria-label={t(nearbyPending ? "findingLocation" : "currentLocation")}
                aria-describedby="pitch-nearby-note"
              >
                <CrosshairIcon size={20} />
                <span aria-hidden="true">{t(nearbyPending ? "finding" : "nearMe")}</span>
              </button>
              <Link className="pitch-action pitch-action--active" to="/pitch/bookings">
                {t("myBookings")}
              </Link>
              <a className="pitch-add-action" href="/pitch/new">
                <span aria-hidden="true">+</span>
                {t("addPitch")}
              </a>
            </div>
            <p id="pitch-nearby-note" className="pitch-search-nearby__note">
              {t("locationPrivacy")}
            </p>
            {nearbyLocation ? (
              <p className="muted" role="status">
                {t("nearbyRadius")}
              </p>
            ) : null}
            {nearbyError ? (
              <p className="error" role="alert">
                {t(nearbyError)}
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
                {t("rebook")}
                {rebookPreferredStart
                  ? ` ${t("preferredTime", { time: rebookPreferredStart })}`
                  : ""}
              </p>
            ) : null}
            {availabilityLoading ? <p className="status">{t("checkingAvailability")}</p> : null}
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
                {t("slotNoLonger")}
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

      {error ? (
        <div className="hooma-lane--content">
          <p className="error">{error}</p>
        </div>
      ) : null}

      <div className="hooma-lane--content">
        {directoryLoading ? <p role="status">{t("loadingPitch")}</p> : null}
        <BadgeDisclosureScope>
          <div className="pitch-directory">
            {items.map((item) => (
              <PitchTicket item={item} key={item.id} />
            ))}
            {!directoryLoading && !items.length && !error ? (
              <div className="pitch-empty panel">
                <p>{submissionOrigin ? t("noPitchesForSource") : t("approvedPitches")}</p>
              </div>
            ) : null}
          </div>
        </BadgeDisclosureScope>
      </div>

      {reservation ? (
        <div className="hooma-lane--content">
          <PitchReservationSheet
            target={reservation.target}
            quote={reservation.quote}
            placePhone={reservationFlow.placePhone}
            paymentMethod={reservationFlow.paymentMethod}
            onPaymentMethodChange={reservationFlow.setPaymentMethod}
            onDurationChange={reservationFlow.changeDuration}
            callbackPhone={reservationFlow.callbackPhone}
            onCallbackPhoneChange={reservationFlow.setCallbackPhone}
            noShowWarning={reservationFlow.noShowWarning}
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
