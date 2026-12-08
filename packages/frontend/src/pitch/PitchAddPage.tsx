import { useMemo, useState } from "react";
import type { PlaceSubmissionOrigin } from "@hooma/contracts/places";
import type { PitchRentalCurrency, PitchPlaceSuggestionResult } from "@hooma/contracts/pitch";
import { SUPPORTED_CASH_CURRENCIES } from "@hooma/contracts/money";
import { useHoomaFrontend } from "../context";
import { PlaceForm, type PlaceFormInput } from "../places/PlaceForm";
import { createPlacesApi } from "../places/api";
import { createPitchApi } from "./api";
import { pitchRateToMinor } from "./pricing";
import { detectedVenueLocation } from "../places/venue-timezone";
import {
  PitchRegistrationTimeZone,
  initialZoneDraft,
  resolveRegistrationZone,
} from "./PitchRegistrationTimeZone";

const PITCH_RENTAL_CURRENCIES: readonly PitchRentalCurrency[] = SUPPORTED_CASH_CURRENCIES;

function duplicatePitchResult(result: PitchPlaceSuggestionResult, origin: PlaceSubmissionOrigin) {
  const placeId = result.place.id;
  const activeApproved = result.status === "APPROVED" && !result.archivedAt;

  return (
    <div className="hooma-lane--content">
      <section className="place-page">
        <div className="place-submitted panel">
          <p className="eyebrow">EXISTING PLACE FOUND</p>
          <h1>No duplicate created</h1>
          <p>
            HOOMA already has this venue as a canonical Place. The existing venue and its source
            history were kept.
          </p>
          {result.archivedAt ? (
            <p className="muted">
              This Place is archived. A new physical Place was not created because that would
              duplicate the canonical venue record.
            </p>
          ) : result.status === "PENDING" ? (
            <p className="muted">This Place is already waiting for App Admin review.</p>
          ) : null}
          <div className="place-detail-actions">
            {activeApproved ? (
              <a className="place-primary-link" href={`/places/${placeId}`}>
                View existing Place
              </a>
            ) : null}
            {activeApproved && origin === "OWNER" ? (
              <a href={`/pitch/manage?placeId=${encodeURIComponent(placeId)}`}>
                Continue Pitch setup after ownership is verified
              </a>
            ) : null}
            {activeApproved && origin === "OWNER" ? (
              <a href={`/places/${placeId}?claim=1`}>Claim this Place</a>
            ) : null}
            <a href="/pitch">Back to Pitch</a>
          </div>
        </div>
      </section>
    </div>
  );
}

function submittedPitchResult(origin: PlaceSubmissionOrigin) {
  return (
    <div className="hooma-lane--content">
      <section className="place-page">
        <div className="place-submitted panel">
          <p className="eyebrow">SUBMITTED</p>
          <h1>Pitch submitted</h1>
          <p>
            {origin === "OWNER"
              ? "The App Admin will review this Pitch and its ownership claim separately. No verified ownership or management authority is granted until approval."
              : "The App Admin will review this FanHub Pitch submission. If the real owner claims it later, the same canonical Place is kept and the FanHub source remains unchanged."}
          </p>
          <div className="place-detail-actions">
            <a href="/pitch">Back to Pitch</a>
          </div>
        </div>
      </section>
    </div>
  );
}

function pitchPricingSection(
  value: string,
  currency: PitchRentalCurrency,
  setValue: (value: string) => void,
  setCurrency: (currency: PitchRentalCurrency) => void,
) {
  return (
    <section className="hooma-form__section">
      <div className="hooma-form__section-heading">
        <span>04</span>
        <div>
          <h2>Rental price</h2>
          <p>
            The hourly price reviewed with this application. After approval, each field has its own
            price in Manage Pitch, and customers see those field prices.
          </p>
        </div>
      </div>
      <div className="hooma-form__grid">
        <label className="hooma-field">
          <span>Hourly rental price *</span>
          <input
            name="pitchHourlyRate"
            type="number"
            min="0"
            step="0.001"
            inputMode="decimal"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            required
          />
        </label>
        <label className="hooma-field">
          <span>Currency *</span>
          <select
            name="pitchCurrency"
            value={currency}
            onChange={(event) => setCurrency(event.target.value as PitchRentalCurrency)}
            required
          >
            {PITCH_RENTAL_CURRENCIES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}

export function PitchAddPage() {
  const { transport, protectedError } = useHoomaFrontend();
  const pitchApi = useMemo(() => createPitchApi(transport), [transport]);
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const [submissionOrigin, setSubmissionOrigin] = useState<PlaceSubmissionOrigin>("OWNER");
  const [hourlyRate, setHourlyRate] = useState("");
  const [currency, setCurrency] = useState<PitchRentalCurrency>("TND");
  const [submissionResult, setSubmissionResult] = useState<PitchPlaceSuggestionResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const detectedZone = useMemo(detectedVenueLocation, []);
  const [zoneDraft, setZoneDraft] = useState(() => initialZoneDraft(detectedZone));

  async function submit(input: PlaceFormInput) {
    const { imageFiles, ...place } = input;
    // One value feeds both the displayed zone and the payload; a half-typed correction blocks the
    // submission instead of silently dropping or altering the zone.
    const venueZone = submissionOrigin === "OWNER" ? resolveRegistrationZone(zoneDraft) : null;
    if (venueZone === "invalid") {
      setError("Enter a valid venue country code and IANA time zone, or clear both.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const result = await pitchApi.suggestPlace({
        place: { ...place, submissionOrigin },
        pitch: { hourlyRateMinor: pitchRateToMinor(Number(hourlyRate), currency), currency },
        // Only an owner registration carries the venue zone, and only as the owner confirmed it.
        ...(venueZone ? { venueLocation: venueZone } : {}),
      });
      if (submissionOrigin === "OWNER" && result.outcome === "CREATED" && imageFiles.length) {
        for (const file of imageFiles) await placesApi.uploadImage(result.place.id, file);
      }
      setSubmissionResult(result);
    } catch (reason) {
      setError(protectedError(reason, "Unable to submit Pitch"));
    } finally {
      setPending(false);
    }
  }

  if (submissionResult) {
    return submissionResult.outcome === "EXISTING"
      ? duplicatePitchResult(submissionResult, submissionOrigin)
      : submittedPitchResult(submissionOrigin);
  }

  return (
    <div className="hooma-lane--content">
      <section className="place-page place-form-page pitch-form-page hooma-canvas-fields">
        <header className="place-page__header place-form-page__header">
          <div>
            <p className="eyebrow">ADD A PITCH</p>
            <h1>Add a football pitch</h1>
            <p>
              Add the real venue details and hourly rental price, then choose whether this is
              submitted By Owner or through FanHub.
            </p>
          </div>
        </header>

        <section className="panel pitch-source-choice">
          <p className="eyebrow">WHO IS ADDING THIS PITCH?</p>
          <div className="place-source-tabs" role="tablist" aria-label="Pitch submission source">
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
              ? "Admin review required — A Pitch submitted By Owner and its ownership claim are reviewed separately. Submitting as owner does not grant verified ownership or management access until approved."
              : "FanHub is for a registered HOOMA member adding a Pitch for the community. This does not grant ownership or management authority."}
          </p>
        </section>

        <PlaceForm
          submitLabel="Add Pitch"
          pending={pending}
          showMenu={false}
          maxImages={submissionOrigin === "OWNER" ? 3 : 4}
          allowUploads={submissionOrigin === "OWNER"}
          extraSection={
            <>
              {pitchPricingSection(hourlyRate, currency, setHourlyRate, setCurrency)}
              {submissionOrigin === "OWNER" ? (
                <PitchRegistrationTimeZone
                  detected={detectedZone}
                  draft={zoneDraft}
                  onChange={setZoneDraft}
                />
              ) : null}
            </>
          }
          onSubmit={submit}
        />
        {error ? <p className="error">{error}</p> : null}
      </section>
    </div>
  );
}
