import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  RidePrivateLocation,
  RideOfferCreateInput,
  RideOfferForOwner,
} from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { PlayStep } from "../events/PlayStepFlow";
import { PlayStepper } from "../events/PlayStepper";
import { createRideApi } from "./api";
import { RideStepFlow } from "./RideStepFlow";
import { RidePhoneVerify } from "./RidePhoneVerify";
import { RideCompensationBadge } from "./RideCompensationBadge";
import {
  RideCompensationFields,
  buildRideOfferCompensationTerms,
  compensationFormStateFromTerms,
  defaultRideCompensationState,
} from "./RideCompensationFields";
import { contextQuery, initialRideContext } from "./RideContextSelector";
import { RideDestinationFields } from "./RideDestinationFields";
import { RideSectionHeader } from "./RideSectionHeader";
import { RideVehiclePhotoPanel } from "./RideVehiclePhotoPanel";
import { RidePrivateLocationSelector } from "./RidePrivateLocationSelector";
import {
  RideStopsEditor,
  stopDraftsFromStops,
  waypointInputsFromDrafts,
  type RideStopDraft,
} from "./RideStopsEditor";
import {
  dateTimeInputValue,
  dateTimeInputValueFromIso,
  destinationFormState,
  destinationInput,
  destinationLabel,
  emptyDestination,
  toIsoDateTime,
} from "./ride-view-model";

/**
 * Presentation-only copy from a Drive shortcut marker: each shortcut's title, eyebrow and purpose on
 * a new offer. It never changes the form rules or the server contract.
 */
const OFFER_SHORTCUT_COPY = new Map<
  string,
  { readonly title: string; readonly eyebrow: string; readonly purpose: string }
>([
  [
    "on-my-way",
    {
      title: "On My Way",
      eyebrow: "ALREADY-PLANNED JOURNEY",
      purpose: "You are already planning a journey. Share the seats you have available for it.",
    },
  ],
]);
/** The ordinary driver offer (Share a Seat). */
const ORDINARY_OFFER_COPY = {
  title: "Share a Seat",
  eyebrow: "DRIVER OFFER",
  purpose:
    "Share available seats in your vehicle. Use the existing driver journey without adding a separate service.",
} as const;

/** Only a shortcut this form still names is honoured. A retired or unknown value opens the ordinary offer. */
function shortcutFromQuery(): string {
  const requested = new URLSearchParams(window.location.search).get("shortcut") ?? "";
  return OFFER_SHORTCUT_COPY.has(requested) ? requested : "";
}

export function RideOfferCreatePage({ offerId }: { readonly offerId?: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const editing = Boolean(offerId);
  const [rideContext, setRideContext] = useState(initialRideContext());
  const [shortcut] = useState(shortcutFromQuery);
  // Each shortcut names its own journey: its own copy and origin and destination prompts.
  const offerCopy = OFFER_SHORTCUT_COPY.get(shortcut) ?? ORDINARY_OFFER_COPY;
  const destinationPrompt = shortcut === "" ? "Address or approved place" : "Where are you going?";
  // A fresh form for the same shortcut or scoped context, so "Create another" keeps the entry it came from.
  const createAnotherHref = `/rides/offers/new?${new URLSearchParams({
    ...(rideContext ? { context: rideContext } : {}),
    ...(shortcut ? { shortcut } : {}),
  }).toString()}`;
  const [destination, setDestination] = useState(emptyDestination);
  const [originAreaLabel, setOriginAreaLabel] = useState("");
  const [originLocation, setOriginLocation] = useState<RidePrivateLocation | null>(null);
  // Only an origin the user changes is sent on edit; an unchanged canonical origin keeps its reference.
  const [originLocationEdited, setOriginLocationEdited] = useState(false);
  const [departureAt, setDepartureAt] = useState(dateTimeInputValue(90));
  const [totalSeats, setTotalSeats] = useState("2");
  const [compensation, setCompensation] = useState(defaultRideCompensationState);
  const [vehicleMake, setVehicleMake] = useState("");
  const [vehicleModel, setVehicleModel] = useState("");
  const [vehicleYear, setVehicleYear] = useState("");
  const [vehicleColor, setVehicleColor] = useState("");
  const [registeredVehicleReviewedAt, setRegisteredVehicleReviewedAt] = useState<string>();
  const [copyDefaultVehiclePhoto, setCopyDefaultVehiclePhoto] = useState(false);
  const [defaultVehicleAvailable, setDefaultVehicleAvailable] = useState(false);
  const [loadingDefaultVehicle, setLoadingDefaultVehicle] = useState(false);
  const [note, setNote] = useState("");
  const [stops, setStops] = useState<RideStopDraft[]>([]);
  const [vehiclePhotoFile, setVehiclePhotoFile] = useState<File | null>(null);
  const vehiclePhotoInput = useRef<HTMLInputElement>(null);
  const vehiclePhotoPreview = useMemo(
    () => (vehiclePhotoFile ? URL.createObjectURL(vehiclePhotoFile) : null),
    [vehiclePhotoFile],
  );

  useEffect(() => {
    return () => {
      if (vehiclePhotoPreview) URL.revokeObjectURL(vehiclePhotoPreview);
    };
  }, [vehiclePhotoPreview]);
  const [existingOffer, setExistingOffer] = useState<RideOfferForOwner | null>(null);
  const [savedOffer, setSavedOffer] = useState<RideOfferForOwner | null>(null);
  const [loadingExisting, setLoadingExisting] = useState(editing);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  /** One key per ride being posted, kept across retries so a lost answer never posts it twice. */
  const creationKeyRef = useRef("");
  const [savedPhotoRevision, setSavedPhotoRevision] = useState(0);
  const [initialPhotoUpload, setInitialPhotoUpload] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!offerId) return;
    let active = true;
    setLoadingExisting(true);
    setError("");
    void api
      .manageOffer(offerId)
      .then(async (offer) => {
        // The owner's own stops carry their exact points, which the public offer does not.
        const ownStops = offer.waypoints.length > 0 ? (await api.offerStops(offerId)).items : [];
        if (!active) return;
        setStops(stopDraftsFromStops(ownStops));
        setExistingOffer(offer);
        setRideContext(offer.context);
        setDestination(destinationFormState(offer.destination, offer.customDestinationLocation));
        setOriginAreaLabel(offer.originAreaLabel);
        setOriginLocation(offer.originLocation ?? null);
        setDepartureAt(dateTimeInputValueFromIso(offer.departureAt));
        setTotalSeats(String(offer.totalSeats));
        setCompensation(compensationFormStateFromTerms(offer.compensationTerms));
        setVehicleMake(offer.vehicleMake ?? "");
        setVehicleModel(offer.vehicleModel ?? "");
        setVehicleYear(offer.vehicleYear === null ? "" : String(offer.vehicleYear));
        setVehicleColor(offer.vehicleColor ?? "");
        setNote(offer.note ?? "");
      })
      .catch((reason) => {
        if (active) setError(protectedError(reason, "Unable to load this Ride offer"));
      })
      .finally(() => {
        if (active) setLoadingExisting(false);
      });
    return () => {
      active = false;
    };
  }, [api, offerId, protectedError]);

  async function useDefaultVehicle() {
    setLoadingDefaultVehicle(true);
    setError("");
    try {
      const saved = await api.getDriverProfile();
      if (!saved.profile) {
        setDefaultVehicleAvailable(false);
        setError("Save a default vehicle in Profile before reusing it here.");
        return;
      }
      setDefaultVehicleAvailable(true);
      setRegisteredVehicleReviewedAt(saved.profile.updatedAt);
      setVehicleMake(saved.profile.make);
      setVehicleModel(saved.profile.model);
      setVehicleYear(saved.profile.year === null ? "" : String(saved.profile.year));
      setVehicleColor(saved.profile.color ?? "");
      setCopyDefaultVehiclePhoto(Boolean(saved.profile.photoMediaId));
    } catch (reason) {
      setError(protectedError(reason, "Unable to load your default vehicle"));
    } finally {
      setLoadingDefaultVehicle(false);
    }
  }

  const readOnly = Boolean(
    existingOffer &&
    (!["OPEN", "FULL"].includes(existingOffer.status) ||
      Date.parse(existingOffer.departureAt) <= Date.now()),
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError("");
    const idempotencyKey = (creationKeyRef.current ||= crypto.randomUUID());
    try {
      // Offers never choose a Match Day leg here, so the payload omits matchDayLeg (immutable once set).
      const sharedInput: Omit<RideOfferCreateInput, "matchDayLeg" | "originLocation"> = {
        context: rideContext,
        destination: destinationInput(destination),
        originAreaLabel: originAreaLabel.trim(),
        departureAt: toIsoDateTime(departureAt),
        totalSeats: Number(totalSeats),
        compensationTerms: buildRideOfferCompensationTerms(compensation),
        vehicleMake: vehicleMake.trim() || null,
        vehicleModel: vehicleModel.trim() || null,
        vehicleYear: vehicleYear ? Number(vehicleYear) : null,
        vehicleColor: vehicleColor.trim() || null,
        note: note.trim() || null,
        waypoints: waypointInputsFromDrafts(stops),
      };

      // An unchanged origin is not sent on edit, so a canonical Place or Event origin keeps its
      // reference. Only an explicit change replaces the origin, and the server then clears the reference.
      const saved = offerId
        ? await api.updateOffer(
            offerId,
            originLocationEdited ? { ...sharedInput, originLocation } : sharedInput,
          )
        : await api.createOffer({
            ...sharedInput,
            idempotencyKey,
            originLocation,
            registeredVehicleReviewedAt,
          });
      const shouldCopyPhoto = copyDefaultVehiclePhoto && !vehiclePhotoFile;
      if (shouldCopyPhoto || (!offerId && vehiclePhotoFile)) setInitialPhotoUpload(true);
      creationKeyRef.current = "";
      setExistingOffer(saved);
      setSavedOffer(saved);
      if (shouldCopyPhoto || (!offerId && vehiclePhotoFile)) {
        try {
          if (shouldCopyPhoto) await api.copyDefaultVehiclePhotoToOffer(saved.id);
          else if (vehiclePhotoFile) await api.replaceOfferVehiclePhoto(saved.id, vehiclePhotoFile);
          setSavedOffer({ ...saved, hasVehiclePhoto: true });
          setVehiclePhotoFile(null);
        } catch (photoReason) {
          setError(
            `${protectedError(photoReason, "Vehicle photo save failed")} The Ride offer was saved; retry the photo below.`,
          );
        } finally {
          setInitialPhotoUpload(false);
        }
      }
    } catch (reason) {
      setError(
        protectedError(
          reason,
          editing ? "Unable to update Ride offer" : "Unable to create Ride offer",
        ),
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  if (editing && loadingExisting) {
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel">Loading your Ride offer...</p>
      </div>
    );
  }

  if (editing && !existingOffer && error) {
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel error">{error}</p>
      </div>
    );
  }

  if (editing && existingOffer && readOnly) {
    return (
      <div className="hooma-lane--content">
        <section className="ride-page ride-form-page">
          <RideSectionHeader
            eyebrow="MY OFFERS"
            title="Ride offer"
            body="Completed, expired and cancelled Ride offers remain visible in My Rides but cannot be edited."
            actionHref="/rides/mine"
            actionLabel="Back to My Rides"
          />
          <section className="ride-created panel">
            <p className="eyebrow">{existingOffer.status}</p>
            <h2>{destinationLabel(existingOffer.destination)}</h2>
            <RideCompensationBadge terms={existingOffer.compensationTerms} />
            <p>This Ride offer is read-only.</p>
            <a
              className="ride-action ride-action--primary"
              href={`/rides/offers/${existingOffer.id}`}
            >
              View offer
            </a>
          </section>
        </section>
      </div>
    );
  }

  const routeFields = (
    <>
      <label className="play-field">
        <span>Where are you leaving from?</span>
        <input
          className="play-input"
          value={originAreaLabel}
          onChange={(event) => setOriginAreaLabel(event.target.value)}
          placeholder="Lac 2, downtown, north gate..."
          required
        />
      </label>
      <small>
        Only a general area appears in public Ride discovery. Keep exact addresses in the private
        selector below.
      </small>
      <RidePrivateLocationSelector
        title="Exact driver origin"
        value={originLocation}
        onChange={(location) => {
          setOriginLocationEdited(true);
          setOriginLocation(location);
        }}
      />
      <RideDestinationFields
        destination={destination}
        onChange={setDestination}
        footballScoped={rideContext === "MATCHDAY"}
        publicMapNotice
        destinationLabel={destinationPrompt}
      />
    </>
  );
  const departureField = (
    <label className="play-field">
      <span>Departure</span>
      <input
        className="play-input"
        type="datetime-local"
        value={departureAt}
        onChange={(event) => setDepartureAt(event.target.value)}
        required
      />
    </label>
  );
  const stopsFields = <RideStopsEditor stops={stops} onChange={setStops} />;
  const priceFields = (
    <RideCompensationFields
      mode="offer"
      value={compensation}
      onChange={setCompensation}
      splitTotal={!editing && shortcut === ""}
    />
  );
  const vehicleFields = (
    <section className="ride-group">
      <p className="eyebrow">VEHICLE</p>
      <button
        className="ride-action"
        type="button"
        disabled={saving || loadingDefaultVehicle}
        onClick={() => void useDefaultVehicle()}
      >
        {loadingDefaultVehicle ? "Loading saved vehicle…" : "Use my saved vehicle"}
      </button>
      {defaultVehicleAvailable ? (
        <label className="play-field">
          <input
            type="checkbox"
            checked={copyDefaultVehiclePhoto}
            onChange={(event) => setCopyDefaultVehiclePhoto(event.target.checked)}
          />
          Copy the saved vehicle photo into this offer
        </label>
      ) : null}
      <div className="ride-form__grid">
        <label className="play-field">
          <span>Vehicle make</span>
          <input
            className="play-input"
            value={vehicleMake}
            onChange={(event) => {
              setRegisteredVehicleReviewedAt(undefined);
              setVehicleMake(event.target.value);
            }}
          />
        </label>
        <label className="play-field">
          <span>Vehicle model</span>
          <input
            className="play-input"
            value={vehicleModel}
            onChange={(event) => {
              setRegisteredVehicleReviewedAt(undefined);
              setVehicleModel(event.target.value);
            }}
          />
        </label>
        <label className="play-field">
          <span>Vehicle year</span>
          <input
            className="play-input"
            type="number"
            inputMode="numeric"
            min="1886"
            max={new Date().getFullYear() + 1}
            value={vehicleYear}
            onChange={(event) => {
              setRegisteredVehicleReviewedAt(undefined);
              setVehicleYear(event.target.value);
            }}
          />
        </label>
        <label className="play-field">
          <span>Vehicle color</span>
          <input
            className="play-input"
            value={vehicleColor}
            onChange={(event) => {
              setRegisteredVehicleReviewedAt(undefined);
              setVehicleColor(event.target.value);
            }}
          />
        </label>
      </div>
      {!editing ? (
        <label className="play-field">
          <span>Optional vehicle photo</span>
          <input
            ref={vehiclePhotoInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            onChange={(event) => {
              setCopyDefaultVehiclePhoto(false);
              setVehiclePhotoFile(event.target.files?.[0] ?? null);
            }}
          />
          {vehiclePhotoFile ? <span>{vehiclePhotoFile.name} selected</span> : null}
          {vehiclePhotoPreview ? (
            <img
              className="ride-photo-preview"
              src={vehiclePhotoPreview}
              alt="Selected vehicle preview"
            />
          ) : null}
          {vehiclePhotoFile ? (
            <button
              className="ride-action"
              type="button"
              disabled={saving}
              onClick={() => {
                setVehiclePhotoFile(null);
                if (vehiclePhotoInput.current) vehiclePhotoInput.current.value = "";
              }}
            >
              Remove selected photo
            </button>
          ) : null}
        </label>
      ) : null}
    </section>
  );
  const noteField = (
    <label className="play-field">
      <span>Note</span>
      <textarea
        className="play-input"
        value={note}
        onChange={(event) => setNote(event.target.value)}
        rows={3}
      />
    </label>
  );

  if (!editing && !savedOffer) {
    return (
      <RideStepFlow
        label={offerCopy.title}
        onSubmit={submit}
        alert={error}
        summary={
          <p className="play-summary" dir="auto">
            {departureAt.replace("T", " ")} - {totalSeats} seats
          </p>
        }
        publish={{ label: saving ? "Creating..." : "Publish offer", pending: saving }}
      >
        <PlayStep id="route" title={offerCopy.title}>
          <p className="play-hint">
            {offerCopy.purpose}{" "}
            <a href={`/rides/offers${contextQuery(rideContext)}`}>View offers</a>
          </p>
          <RidePhoneVerify reason="driver" />
          {routeFields}
        </PlayStep>
        <PlayStep id="when" title="When and how many seats?">
          {departureField}
          <PlayStepper
            label="Available seats"
            min={1}
            required
            value={totalSeats}
            onChange={setTotalSeats}
          />
          {stopsFields}
        </PlayStep>
        <PlayStep id="car" title="Price and car">
          {priceFields}
          {vehicleFields}
          {noteField}
        </PlayStep>
      </RideStepFlow>
    );
  }

  return (
    <div className="hooma-lane--content">
      <section className="ride-page ride-form-page">
        <RideSectionHeader
          showDriveBackLink={!editing}
          eyebrow={editing ? "MY OFFERS" : offerCopy.eyebrow}
          title={editing ? "Edit Ride offer" : offerCopy.title}
          body={
            editing
              ? "Update your Ride offer. Passengers who have already joined stay attached to it."
              : offerCopy.purpose
          }
          actionHref={editing ? "/rides/mine" : `/rides/offers${contextQuery(rideContext)}`}
          actionLabel={editing ? "Back to My Rides" : "View offers"}
        />

        {savedOffer ? (
          <section className="ride-created panel">
            <p className="eyebrow">{editing ? "RIDE OFFER UPDATED" : "RIDE OFFER CREATED"}</p>
            <h2>{destinationLabel(savedOffer.destination)}</h2>
            <RideCompensationBadge terms={savedOffer.compensationTerms} />
            {savedOffer.hasVehiclePhoto ? (
              <img
                className="ride-photo-preview"
                src={`${api.offerPhotoUrl(savedOffer.id)}?v=${savedPhotoRevision}`}
                alt="Vehicle photo"
              />
            ) : null}
            {error ? <p className="ride-state panel error">{error}</p> : null}
            <p>
              {editing
                ? "Your existing Ride offer was updated. Passenger activity stays attached to this same offer."
                : "Your offer is live. You can add or replace the vehicle photo now."}
            </p>
            {initialPhotoUpload ? (
              <p className="ride-state">Saving the selected vehicle photo…</p>
            ) : (
              <RideVehiclePhotoPanel
                offerId={savedOffer.id}
                hasVehiclePhoto={savedOffer.hasVehiclePhoto}
                initialFile={vehiclePhotoFile}
                onPhotoChange={(hasPhoto) => {
                  setSavedOffer((current) =>
                    current ? { ...current, hasVehiclePhoto: hasPhoto } : current,
                  );
                  setSavedPhotoRevision((value) => value + 1);
                  setError("");
                }}
              />
            )}
            <div className="ride-actions">
              <a
                className="ride-action ride-action--primary"
                href={`/rides/offers/${savedOffer.id}`}
              >
                Manage offer
              </a>
              <a className="ride-action" href={editing ? "/rides/mine" : createAnotherHref}>
                {editing ? "Back to My Rides" : "Create another"}
              </a>
            </div>
          </section>
        ) : (
          <form className="play-form play-form--page" onSubmit={submit}>
            <section className="ride-group">
              {routeFields}
              {departureField}
            </section>
            {stopsFields}
            <section className="ride-group">
              <p className="eyebrow">SEATS</p>
              <label className="play-field">
                <span>Available seats</span>
                <input
                  className="play-input"
                  type="number"
                  min="1"
                  inputMode="numeric"
                  value={totalSeats}
                  onChange={(event) => setTotalSeats(event.target.value)}
                  required
                />
              </label>
            </section>
            {priceFields}
            {vehicleFields}
            <section className="ride-group">
              <p className="eyebrow">DETAILS</p>
              {noteField}
            </section>
            {error ? <p className="error">{error}</p> : null}
            <button
              className="ride-action ride-action--primary"
              data-light-action="positive"
              type="submit"
              disabled={saving}
            >
              {saving
                ? editing
                  ? "Saving..."
                  : "Creating..."
                : editing
                  ? "Save Ride offer"
                  : "Publish offer"}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
