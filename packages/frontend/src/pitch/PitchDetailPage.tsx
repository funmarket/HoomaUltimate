import { HoomaBackIcon } from "@hooma/ui/shell";
import { Link } from "react-router-dom";
import { Calendar, CirclePlus } from "lucide-react";
import { PitchUpcomingGames } from "./PitchUpcomingGames";
import { venueGeographyLabel } from "../maps/venue-geography-label";
import { usePitchText } from "./use-pitch-text";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { PublicPitch } from "@hooma/contracts/pitch";
import { footballFormatLabel } from "@hooma/contracts";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { PlaceGallery } from "../places/PlaceGallery";
import { PlaceLocationMap } from "../places/PlaceLocationMap";
import { hasMapCoordinates, openStreetMapHref } from "../places/place-map-location";
import { createPlacesApi } from "../places/api";
import { InfoIcon, PhoneIcon, PinIcon } from "../ui/HoomaIcons";
import { createPitchApi } from "./api";
import { PitchVenueDirections } from "./PitchVenueDirections";
import { PitchFieldCards } from "./PitchFieldCards";
import { PitchPlaceAvailability } from "./PitchPlaceAvailability";
import { formatPitchHourlyRate } from "./pricing";

export function PitchDetailPage({ placeId }: { readonly placeId: string }) {
  const { t, language } = usePitchText();
  const { transport, protectedError } = useHoomaFrontend();
  const pitchApi = useMemo(() => createPitchApi(transport), [transport]);
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const [item, setItem] = useState<PublicPitch | null>(null);
  const [loading, setLoading] = useState(true);
  const [verifiedOwner, setVerifiedOwner] = useState(false);
  const [canEditListing, setCanEditListing] = useState(false);
  const claimRequested = new URLSearchParams(window.location.search).get("claim") === "1";
  const [claimOpen, setClaimOpen] = useState(false);
  const [selectedResourceId, setSelectedResourceId] = useState("");
  const [claimPending, setClaimPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>("");
  const [errorPlaceId, setErrorPlaceId] = useState<string | null>(null);
  const requestSequence = useRef(0);
  const currentPlaceId = useRef(placeId);
  currentPlaceId.current = placeId;

  useEffect(() => {
    const sequence = ++requestSequence.current;
    const isCurrentRequest = () =>
      requestSequence.current === sequence && currentPlaceId.current === placeId;
    setLoading(true);
    setItem(null);
    setVerifiedOwner(false);
    setCanEditListing(false);
    setClaimOpen(false);
    setClaimPending(false);
    setMessage("");
    setError("");
    setErrorPlaceId(null);
    void pitchApi
      .get(placeId)
      .then((pitch) => {
        if (!isCurrentRequest()) return;
        setItem(pitch);
        setClaimOpen(claimRequested && !pitch.hasActiveVerifiedOwnership);
      })
      .catch((reason) => {
        if (!isCurrentRequest()) return;
        setError(reason instanceof Error ? reason.message : null);
        setErrorPlaceId(placeId);
      })
      .finally(() => {
        if (isCurrentRequest()) setLoading(false);
      });

    void placesApi
      .ownershipStatus(placeId)
      .then((status) => {
        if (isCurrentRequest()) setVerifiedOwner(status.verified);
      })
      .catch((reason) => {
        if (!isCurrentRequest()) return;
        if (reason instanceof HoomaApiError && [401, 403].includes(reason.status)) return;
      });

    void pitchApi
      .getListingEditor(placeId)
      .then(() => {
        if (isCurrentRequest()) setCanEditListing(true);
      })
      .catch(() => {
        if (isCurrentRequest()) setCanEditListing(false);
      });

    return () => {
      if (requestSequence.current === sequence) requestSequence.current += 1;
    };
  }, [claimRequested, pitchApi, placesApi, placeId]);

  async function claim(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const claimPlaceId = placeId;
    const sequence = requestSequence.current;
    const isCurrentClaim = () =>
      requestSequence.current === sequence && currentPlaceId.current === claimPlaceId;
    setClaimPending(true);
    setError("");
    setErrorPlaceId(null);
    setMessage("");
    try {
      await placesApi.claimOwnership(claimPlaceId, {
        evidence: String(data.get("evidence") ?? ""),
      });
      if (!isCurrentClaim()) return;
      setClaimOpen(false);
      setMessage("Ownership claim submitted for App review.");
    } catch (reason) {
      if (isCurrentClaim()) {
        setError(protectedError(reason, "Unable to submit ownership claim"));
        setErrorPlaceId(claimPlaceId);
      }
    } finally {
      if (isCurrentClaim()) setClaimPending(false);
    }
  }

  const currentItem = item?.place.id === placeId ? item : null;
  const currentError = errorPlaceId === placeId ? (error ?? t("pitchLoadError")) : "";

  if (loading || (!currentItem && !currentError))
    return (
      <div className="hooma-lane--content">
        <p className="status">{t("loadingPitch")}</p>
      </div>
    );
  if (currentError && !currentItem)
    return (
      <div className="hooma-lane--content">
        <p className="error">{currentError}</p>
      </div>
    );
  if (!currentItem) {
    return (
      <section className="pitch-detail-page">
        <div className="hooma-lane--content">
          <div className="panel pitch-empty">
            <h1>{t("pitchUnavailable")}</h1>
            <p className="muted">{t("notPublic")}</p>
            <a className="hooma-back-link" href="/pitch">
              <HoomaBackIcon />
              {t("back")}
            </a>
          </div>
        </div>
      </section>
    );
  }

  const place = currentItem.place;
  const hasActiveVerifiedOwnership = currentItem.hasActiveVerifiedOwnership;
  // The only public price is derived from field pricing: that is what quotes and bookings charge.
  const startingRate = currentItem.resourcePricing?.startingRate;
  const fieldRates = currentItem.resourcePricing?.rates ?? [];
  const hasFieldRates = fieldRates.length > 0;
  const rate = startingRate
    ? formatPitchHourlyRate(startingRate.amountMinor, startingRate.currency)
    : hasFieldRates
      ? t("fieldRates")
      : t("ratesPending");
  const description = currentItem.summary ?? place.description ?? t("rentThroughHooma");

  return (
    <section className="pitch-detail-page">
      <div className="hooma-lane--content">
        <div className="pitch-detail-toolbar">
          <a className="hooma-back-link" href="/pitch" aria-label={t("back")}>
            <HoomaBackIcon />
            Pitch
          </a>
          {verifiedOwner ? (
            <a
              className="pitch-owner-link pitch-owner-link--toolbar"
              href={`/pitch/manage?placeId=${encodeURIComponent(place.id)}`}
            >
              Manage pitch
            </a>
          ) : null}
          {canEditListing ? (
            <a
              className="pitch-owner-link pitch-owner-link--toolbar"
              href={`/pitch/edit?placeId=${encodeURIComponent(place.id)}`}
            >
              Edit Pitch
            </a>
          ) : null}
        </div>
      </div>

      {place.images.length || place.imageUrl ? (
        <div className="hooma-lane--media pitch-detail-media">
          <PlaceGallery place={place} />
        </div>
      ) : (
        <div className="hooma-lane--media pitch-detail-media">
          <div className="pitch-detail-media__fallback">
            <img src="/community-now/hooma-pitch-fallback.webp" alt="" />
            <span>{t("noPhoto")}</span>
          </div>
        </div>
      )}

      <div className="hooma-lane--content">
        <header className="pitch-detail-hero">
          <p className="pitch-detail-hero__eyebrow">
            {t("rental")}
            {currentItem.place.submissionOrigin ? (
              <>
                {" "}
                ·{" "}
                {t(currentItem.place.submissionOrigin === "FANHUB" ? "byFanOption" : "ownerOption")}
              </>
            ) : null}
          </p>
          <div className="pitch-detail-hero__identity">
            <div>
              <h1 dir="auto">{place.name}</h1>
              <p className="pitch-detail-hero__description" dir="auto">
                {description}
              </p>
            </div>
            <div className="pitch-detail-rate" aria-label={t("hourlyPrice")}>
              <strong>{rate}</strong>
              <span>
                {startingRate ? t("startingHourly", { currency: startingRate.currency }) : ""}
              </span>
            </div>
          </div>
          {currentItem.listingDetails ? (
            <div className="pitch-detail-hero__formats">
              <span>{t(currentItem.listingDetails.environment)}</span>
              <span>{t(currentItem.listingDetails.surfaceType)}</span>
              {currentItem.listingDetails.formats.map((format) => (
                <span key={format}>{footballFormatLabel(format)}</span>
              ))}
            </div>
          ) : null}
          <div className="pitch-detail-quick-actions">
            <Link
              className="pitch-detail-action pitch-detail-action--secondary"
              to={`/events/new?${new URLSearchParams({ type: "PLAY", placeId: place.id })}`}
            >
              <CirclePlus size={20} /> {t("createMatchAtPitch")}
            </Link>
            <button
              className="pitch-detail-action pitch-detail-action--primary"
              type="button"
              onClick={() =>
                document.getElementById("pitch-book")?.scrollIntoView({ block: "start" })
              }
            >
              <Calendar size={20} /> {t("bookPitchShort")}
            </button>
          </div>
        </header>
      </div>

      <div className="hooma-lane--content">
        <section className="pitch-contact-card" aria-labelledby="pitch-address-heading">
          <h2 id="pitch-address-heading">
            <PinIcon size={24} /> {t("address")}
          </h2>
          <p className="pitch-contact-card__address" dir="auto">
            {place.address}
          </p>
          {place.city || place.countryCode ? (
            <p className="pitch-contact-card__city" dir="auto">
              {venueGeographyLabel(place.city, place.countryCode, language)}
            </p>
          ) : null}
          <div className="pitch-contact-card__houma">
            <strong>HOOMA:</strong>
            <a
              href={openStreetMapHref(place)}
              target="_blank"
              rel="noreferrer"
              aria-label={place.houma ? t("viewArea", { area: place.houma }) : t("viewMap")}
            >
              <PinIcon size={19} /> <bdi>{place.houma || t("viewMap")}</bdi>
            </a>
          </div>
          {place.phone || place.email || place.websiteUrl ? (
            <div className="pitch-contact-card__links">
              {place.phone ? (
                <a
                  className="pitch-contact-card__phone"
                  href={`tel:${place.phone}`}
                  aria-label={t("call", { phone: place.phone })}
                >
                  <span>
                    <PhoneIcon size={25} />
                  </span>
                  <bdi dir="ltr">{place.phone}</bdi>
                </a>
              ) : null}
              {place.email ? <a href={`mailto:${place.email}`}>{place.email}</a> : null}
              {place.websiteUrl ? (
                <a href={place.websiteUrl} target="_blank" rel="noreferrer">
                  {t("website")}
                </a>
              ) : null}
            </div>
          ) : null}
        </section>
      </div>

      <div className="hooma-lane--content">
        <section className="pitch-detail-about" aria-labelledby="pitch-about-heading">
          <h2 id="pitch-about-heading">
            <InfoIcon /> {t("about")}
          </h2>
          <p dir="auto">{place.description || currentItem.summary || "—"}</p>
          {currentItem.listingDetails ? (
            <dl className="pitch-detail-about__facts">
              <div>
                <dt>{t("environment")}</dt>
                <dd>{t(currentItem.listingDetails.environment)}</dd>
              </div>
              <div>
                <dt>{t("surface")}</dt>
                <dd>{t(currentItem.listingDetails.surfaceType)}</dd>
              </div>
              <div>
                <dt>{t("formats")}</dt>
                <dd>{currentItem.listingDetails.formats.map(footballFormatLabel).join(" · ")}</dd>
              </div>
              {currentItem.listingDetails.facilities.length ? (
                <div>
                  <dt>{t("facilities")}</dt>
                  <dd>
                    {currentItem.listingDetails.facilities
                      .map((facility) => t(facility))
                      .join(" · ")}
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : null}
        </section>
      </div>

      <div className="hooma-lane--content">
        <PitchUpcomingGames key={place.id} placeId={place.id} />
      </div>

      <div className="hooma-lane--content">
        <div className="pitch-detail-actions">
          {!hasActiveVerifiedOwnership ? (
            <button
              className="pitch-detail-action pitch-detail-action--secondary"
              type="button"
              onClick={() => setClaimOpen((value) => !value)}
            >
              Own this pitch?
            </button>
          ) : null}
        </div>
      </div>

      <div className="hooma-lane--content">
        {hasMapCoordinates(place) ? (
          <PitchVenueDirections placeId={place.id} />
        ) : (
          <PlaceLocationMap place={place} markerSrc="/brand/map-pin-registered-pitch.svg" />
        )}
      </div>

      {claimOpen && !hasActiveVerifiedOwnership ? (
        <div className="hooma-lane--content">
          <form className="panel pitch-claim-form" onSubmit={(event) => void claim(event)}>
            <div>
              <p className="eyebrow">CLAIM THIS PITCH</p>
              <h2>{place.name}</h2>
              <p className="muted">Tell the App Admin how you own or manage this venue.</p>
            </div>
            <label>
              Ownership or management evidence
              <textarea name="evidence" minLength={10} required />
            </label>
            <button type="submit" disabled={claimPending}>
              {claimPending ? "Submitting…" : "Submit claim"}
            </button>
          </form>
        </div>
      ) : null}

      {message ? (
        <div className="hooma-lane--content">
          <p className="success">{message}</p>
        </div>
      ) : null}
      {currentError ? (
        <div className="hooma-lane--content">
          <p className="error">{currentError}</p>
        </div>
      ) : null}

      {hasFieldRates ? (
        <div className="hooma-lane--content">
          <PitchFieldCards
            fields={fieldRates}
            selectedResourceId={selectedResourceId}
            onSelect={(resourceId) => {
              setSelectedResourceId(resourceId);
              document.getElementById("pitch-book")?.scrollIntoView({ block: "start" });
            }}
          />
        </div>
      ) : null}

      <div className="hooma-lane--content">
        <PitchPlaceAvailability
          requestedResourceId={selectedResourceId}
          onResourceChange={setSelectedResourceId}
          placeId={place.id}
          placeName={place.name}
          placePhone={place.phone ?? null}
          timeZone={place.timezone}
          resources={
            currentItem.resourcePricing?.rates.map(({ resourceId, name }) => ({
              resourceId,
              name,
            })) ?? []
          }
        />
      </div>
    </section>
  );
}
