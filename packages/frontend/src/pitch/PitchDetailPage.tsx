import { HoomaBackIcon } from "@hooma/ui/shell";
import { Link } from "react-router-dom";
import {
  Calendar,
  ChevronRight,
  CirclePlus,
  Ellipsis,
  Map as MapIcon,
  Navigation,
  Phone,
  Share2,
} from "lucide-react";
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
import { PinIcon } from "../ui/HoomaIcons";
import { PitchDetailSheet } from "./PitchDetailSheet";
import { createPitchApi } from "./api";
import { PitchVenueDirections } from "./PitchVenueDirections";
import { PitchFieldCards } from "./PitchFieldCards";
import { PitchPlaceAvailability } from "./PitchPlaceAvailability";
import { formatPitchHourlyRate } from "./pricing";

type Sheet = "book" | "map" | "directions" | "contact" | "details" | "more";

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
  const [sheet, setSheet] = useState<Sheet | null>(null);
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
    setSheet(
      new URLSearchParams(window.location.search).has("bookResource") &&
        new URLSearchParams(window.location.search).has("bookStartsAt")
        ? "book"
        : null,
    );
    setSelectedResourceId("");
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
      setMessage(t("claimSent"));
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
  const description = currentItem.summary || place.description || t("rentThroughHooma");

  const details = currentItem.listingDetails;
  const where = [place.houma, venueGeographyLabel(place.city, place.countryCode, language)]
    .filter(Boolean)
    .join(" · ");
  const hasContact = Boolean(place.phone || place.email || place.websiteUrl);
  const claimable = !hasActiveVerifiedOwnership;
  const hasMore = verifiedOwner || canEditListing || claimable;
  const close = () => setSheet(null);

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: place.name, url });
      else {
        await navigator.clipboard.writeText(url);
        setMessage(t("linkCopied"));
      }
    } catch {
      // Closing the device share menu is not an error.
    }
  }

  return (
    <section className="pitch-detail-page">
      <div className="hooma-lane--content">
        <div className="pitch-detail-toolbar">
          <a className="hooma-back-link" href="/pitch" aria-label={t("back")}>
            <HoomaBackIcon />
            {t("pitchBack")}
          </a>
          <div>
            <button
              type="button"
              className="pitch-detail-icon"
              aria-label={t("sharePitch")}
              onClick={() => void share()}
            >
              <Share2 size={20} />
            </button>
            {hasMore ? (
              <button
                type="button"
                className="pitch-detail-icon"
                aria-label={t("moreActions")}
                onClick={() => setSheet("more")}
              >
                <Ellipsis size={20} />
              </button>
            ) : null}
          </div>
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
            {t("footballPitchCategory")}
            {place.submissionOrigin ? (
              <span>{t(place.submissionOrigin === "FANHUB" ? "byFanOption" : "ownerOption")}</span>
            ) : null}
          </p>
          <div className="pitch-detail-hero__identity">
            <div>
              <h1 dir="auto">{place.name}</h1>
              {where ? (
                <p className="pitch-detail-hero__where" dir="auto">
                  <PinIcon size={16} /> {where}
                </p>
              ) : null}
            </div>
            <div className="pitch-detail-rate" aria-label={t("hourlyPrice")}>
              <strong>{startingRate ? `${rate} ${startingRate.currency}` : rate}</strong>
              <span>{startingRate ? t("fromPerHour") : ""}</span>
            </div>
          </div>
          {details ? (
            <div className="pitch-detail-hero__formats">
              <span>{t(details.environment)}</span>
              <span>{t(details.surfaceType)}</span>
              <span>{details.formats.map(footballFormatLabel).join(" · ")}</span>
            </div>
          ) : null}
          <div className="pitch-detail-quick-actions">
            <Link
              className="pitch-detail-action"
              to={`/events/new?${new URLSearchParams({ type: "PLAY", placeId: place.id })}`}
            >
              <CirclePlus size={19} /> {t("createMatchAtPitch")}
            </Link>
            <button
              className="pitch-detail-action pitch-detail-action--primary"
              type="button"
              onClick={() => setSheet("book")}
            >
              <Calendar size={19} /> {t("bookPitchShort")}
            </button>
          </div>
          <div className="pitch-detail-shortcuts">
            <button type="button" onClick={() => setSheet("map")}>
              <MapIcon size={18} /> {t("mapAction")}
            </button>
            <button type="button" onClick={() => setSheet("directions")}>
              <Navigation size={18} /> {t("directionsAction")}
            </button>
            {hasContact ? (
              <button type="button" onClick={() => setSheet("contact")}>
                <Phone size={18} /> {t("contact")}
              </button>
            ) : null}
          </div>
        </header>
      </div>

      <div className="hooma-lane--content">
        <nav className="pitch-detail-tabs" aria-label={t("sections")}>
          <a href="#pitch-about">{t("about")}</a>
          <a href="#pitch-games">{t("gamesTab")}</a>
        </nav>
      </div>

      <div className="hooma-lane--content">
        <section
          id="pitch-about"
          className="pitch-detail-about"
          aria-labelledby="pitch-about-heading"
        >
          <h2 id="pitch-about-heading">{t("aboutThisPitch")}</h2>
          <div className="pitch-detail-about__panel">
            <p dir="auto">{description}</p>
            {place.description && place.description !== description ? (
              <p dir="auto">{place.description}</p>
            ) : null}
            {details?.facilities.length ? (
              <ul>
                {details.facilities.map((facility) => (
                  <li key={facility}>{t(facility)}</li>
                ))}
              </ul>
            ) : null}
            <button type="button" onClick={() => setSheet("details")}>
              {t("allDetails")} <ChevronRight size={18} />
            </button>
          </div>
        </section>
      </div>

      {hasFieldRates ? (
        <div className="hooma-lane--content">
          <PitchFieldCards
            fields={fieldRates}
            selectedResourceId={selectedResourceId}
            onSelect={(resourceId) => {
              setSelectedResourceId(resourceId);
              setSheet("book");
            }}
          />
        </div>
      ) : null}

      <div id="pitch-games" className="hooma-lane--content">
        <PitchUpcomingGames key={place.id} placeId={place.id} />
      </div>

      {message ? (
        <div className="hooma-lane--content">
          <p className="success" role="status">
            {message}
          </p>
        </div>
      ) : null}
      {currentError ? (
        <div className="hooma-lane--content">
          <p className="error">{currentError}</p>
        </div>
      ) : null}

      {sheet === "more" ? (
        <PitchDetailSheet title={t("moreActions")} onClose={close}>
          <div className="pitch-sheet-fields">
            {verifiedOwner ? (
              <a
                className="pitch-btn"
                href={`/pitch/manage?placeId=${encodeURIComponent(place.id)}`}
              >
                {t("managePitchTitle")}
              </a>
            ) : null}
            {canEditListing ? (
              <a className="pitch-btn" href={`/pitch/edit?placeId=${encodeURIComponent(place.id)}`}>
                {t("editPitchTitle")}
              </a>
            ) : null}
            {claimable ? (
              <button
                type="button"
                className="pitch-btn"
                onClick={() => {
                  close();
                  setClaimOpen(true);
                }}
              >
                {t("ownPitch")}
              </button>
            ) : null}
          </div>
        </PitchDetailSheet>
      ) : null}

      {claimOpen && claimable ? (
        <PitchDetailSheet title={place.name} onClose={() => setClaimOpen(false)}>
          <form className="pitch-sheet-fields" onSubmit={(event) => void claim(event)}>
            <h3>{t("claimPitch")}</h3>
            <p className="pitch-note">{t("claimInfo")}</p>
            <label>
              {t("claimEvidence")}
              <textarea name="evidence" minLength={10} required />
            </label>
            {currentError ? <p className="error">{currentError}</p> : null}
            <button className="pitch-btn pitch-btn--primary" type="submit" disabled={claimPending}>
              {claimPending ? t("submittingPitch") : t("submitClaim")}
            </button>
          </form>
        </PitchDetailSheet>
      ) : null}

      {sheet === "book" ? (
        <PitchDetailSheet title={t("bookPitchShort")} onClose={close}>
          <PitchPlaceAvailability
            requestedResourceId={selectedResourceId}
            onResourceChange={setSelectedResourceId}
            placeId={place.id}
            placeName={place.name}
            {...(startingRate
              ? { rateLabel: `${rate} ${startingRate.currency} / ${t("hour")}` }
              : {})}
            placePhone={place.phone ?? null}
            timeZone={place.timezone}
            resources={
              currentItem.resourcePricing?.rates.map(({ resourceId, name }) => ({
                resourceId,
                name,
              })) ?? []
            }
          />
        </PitchDetailSheet>
      ) : null}

      {sheet === "map" || sheet === "directions" ? (
        <PitchDetailSheet
          title={t(sheet === "map" ? "mapAction" : "directionsAction")}
          onClose={close}
        >
          <PlaceLocationMap place={place} markerSrc="/brand/map-pin-registered-pitch.svg" />
          {hasMapCoordinates(place) ? (
            <PitchVenueDirections
              placeId={place.id}
              summary={t("directionsAction")}
              summaryClassName="pitch-btn pitch-btn--primary"
              previewShown
            />
          ) : (
            <a
              className="pitch-btn"
              href={openStreetMapHref(place)}
              target="_blank"
              rel="noreferrer"
            >
              {t("viewMap")}
            </a>
          )}
        </PitchDetailSheet>
      ) : null}

      {sheet === "contact" ? (
        <PitchDetailSheet title={t("contact")} onClose={close}>
          <div className="pitch-sheet-fields">
            {place.phone ? (
              <a
                className="pitch-btn pitch-btn--primary"
                href={`tel:${place.phone}`}
                aria-label={t("call", { phone: place.phone })}
              >
                <Phone size={19} /> <bdi dir="ltr">{place.phone}</bdi>
              </a>
            ) : null}
            {place.email ? (
              <a className="pitch-btn" href={`mailto:${place.email}`}>
                {place.email}
              </a>
            ) : null}
            {place.websiteUrl ? (
              <a className="pitch-btn" href={place.websiteUrl} target="_blank" rel="noreferrer">
                {t("website")}
              </a>
            ) : null}
          </div>
        </PitchDetailSheet>
      ) : null}

      {sheet === "details" ? (
        <PitchDetailSheet title={t("allDetails")} onClose={close}>
          <p className="pitch-noticebox">
            <strong dir="auto">{place.name}</strong>
            <span dir="auto">
              {place.address}
              {where ? ` · ${where}` : ""}
            </span>
            {details ? (
              <span>
                <br />
                {t(details.environment)} · {t(details.surfaceType)} ·{" "}
                {details.formats.map(footballFormatLabel).join(" / ")}
              </span>
            ) : null}
          </p>
          {details?.facilities.length ? (
            <div className="pitch-sheet-fields">
              <h3>{t("facilities")}</h3>
              <ul className="pitch-facility-grid">
                {details.facilities.map((facility) => (
                  <li key={facility}>{t(facility)}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <button type="button" className="pitch-btn" onClick={close}>
            {t("closeSheet")}
          </button>
        </PitchDetailSheet>
      ) : null}
    </section>
  );
}
