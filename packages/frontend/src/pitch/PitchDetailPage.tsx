import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { PublicPitch } from "@hooma/contracts/pitch";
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
  const [error, setError] = useState("");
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
        setError(reason instanceof Error ? reason.message : "Unable to load Pitch");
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
  const currentError = errorPlaceId === placeId ? error : "";

  if (loading || (!currentItem && !currentError))
    return (
      <div className="hooma-lane--content">
        <p className="status">Loading pitch…</p>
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
            <h1>Pitch unavailable</h1>
            <p className="muted">This pitch is not currently approved or publicly available.</p>
            <a className="pitch-back-link" href="/pitch">
              Back to Pitch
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
      ? "See field rates"
      : "Rates being set";
  // The full description lives in the About card; the hero shows only the short summary.
  const heroDescription =
    currentItem.summary ?? (place.description ? null : "Rent this football pitch through HOOMA.");

  return (
    <section className="pitch-detail-page">
      <div className="hooma-lane--nav">
        <nav className="pitch-actions" aria-label="Pitch sections">
          <a className="pitch-action pitch-action--active" href="/pitch">
            Pitches
          </a>
          <a className="pitch-action pitch-action--primary" href="/pitch/new">
            Add a Pitch
          </a>
        </nav>
      </div>

      <div className="hooma-lane--content">
        <div className="pitch-detail-toolbar">
          <a className="pitch-back-link" href="/pitch" aria-label="Back to Pitch">
            ← Pitch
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

      <div className="hooma-lane--content">
        <header className="pitch-detail-hero">
          <p className="pitch-detail-hero__eyebrow">PITCH RENTAL</p>
          <h1>{place.name}</h1>
          {heroDescription ? (
            <p className="pitch-detail-hero__description">{heroDescription}</p>
          ) : null}
          <div className="pitch-detail-rate" aria-label="Hourly rental price">
            <strong>{rate}</strong>
            <span>{startingRate ? `${startingRate.currency} / hour, starting from` : ""}</span>
          </div>
        </header>
      </div>

      {place.images.length || place.imageUrl ? (
        <div className="hooma-lane--media">
          <PlaceGallery place={place} />
        </div>
      ) : null}

      <div className="hooma-lane--content">
        <div className="place-info-grid pitch-info-grid">
          <article className="pitch-info-card--wide">
            <div className="place-info-card__heading">
              <InfoIcon />
              <span>About</span>
            </div>
            <strong>{place.description || currentItem.summary || "—"}</strong>
          </article>
          <article className="pitch-info-card--wide pitch-contact-card">
            <div className="pitch-contact-card__address">
              <div className="pitch-contact-card__label">
                <PinIcon size={30} />
                <span>Address</span>
              </div>
              <strong dir="auto">{place.address}</strong>
              {!place.houma && place.city ? (
                <span className="place-info-card__secondary">{place.city}</span>
              ) : null}
            </div>
            <div className="pitch-contact-card__houma">
              {place.houma ? (
                <span className="pitch-contact-card__houma-label">HOOMA :</span>
              ) : null}
              <a
                className="pitch-contact-card__pill pitch-contact-card__pill--map"
                href={openStreetMapHref(place)}
                target="_blank"
                rel="noreferrer"
              >
                <PinIcon size={26} />
                <span>{place.houma || "View on map"}</span>
              </a>
            </div>
            {place.phone ? (
              <a
                className="pitch-contact-card__pill pitch-contact-card__pill--phone"
                href={`tel:${place.phone}`}
                aria-label={`Call ${place.phone}`}
              >
                <PhoneIcon size={30} />
                <span>{place.phone}</span>
              </a>
            ) : null}
            {place.email || place.websiteUrl ? (
              <div className="pitch-contact-card__more">
                {place.email ? <a href={`mailto:${place.email}`}>{place.email}</a> : null}
                {place.websiteUrl ? (
                  <a href={place.websiteUrl} target="_blank" rel="noreferrer">
                    Website
                  </a>
                ) : null}
              </div>
            ) : null}
          </article>
        </div>
      </div>

      <div className="hooma-lane--content">
        <div className="pitch-detail-actions">
          {place.phone ? (
            <a
              className="pitch-detail-action pitch-detail-action--primary"
              href={`tel:${place.phone}`}
            >
              <PhoneIcon size={18} />
              Contact venue
            </a>
          ) : null}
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
          <PlaceLocationMap place={place} />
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
