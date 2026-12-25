import { Link, useLocation } from "react-router-dom";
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
import { OFFER_SHORTCUT_COPY, ORDINARY_OFFER_COPY, shortcutFromQuery } from "./offer-form/copy";
import { OfferSaved } from "./offer-form/OfferSaved";
import { OfferVehicleFields } from "./offer-form/OfferVehicleFields";
import { useOfferVehicle } from "./offer-form/useOfferVehicle";
import { PAST_ROUTE_ERROR } from "./request-form/past-route";
import { RideStepFlow } from "./RideStepFlow";
import { RideDriverReadiness } from "./RideDriverReadiness";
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

/** Every opening is a fresh form, also when "Create another" leads to the page already shown. */
export function RideOfferCreatePage(props: { readonly offerId?: string }) {
  return <RideOfferForm key={useLocation().key} {...props} />;
}

/**
 * Presentation-only copy from a Drive shortcut marker: each shortcut's title, eyebrow and purpose on
 * a new offer. It never changes the form rules or the server contract.
 */
function RideOfferForm({ offerId }: { readonly offerId?: string }) {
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
  const [error, setError] = useState("");
  const vehicle = useOfferVehicle(api, setError);
  const { load: loadVehicle } = vehicle;
  const [note, setNote] = useState("");
  const [stops, setStops] = useState<RideStopDraft[]>([]);
  const [existingOffer, setExistingOffer] = useState<RideOfferForOwner | null>(null);
  const [savedOffer, setSavedOffer] = useState<RideOfferForOwner | null>(null);
  // A past offer to repeat fills in its route only; time, seats and payment start fresh.
  const [again] = useState(() =>
    editing ? null : new URLSearchParams(window.location.search).get("again"),
  );
  const [loadingExisting, setLoadingExisting] = useState(editing || Boolean(again));
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  /** One key per ride being posted, kept across retries so a lost answer never posts it twice. */
  const creationKeyRef = useRef("");
  const [initialPhotoUpload, setInitialPhotoUpload] = useState(false);

  const prefillVehicle = vehicle.prefill;
  useEffect(() => {
    if (offerId) return;
    const controller = new AbortController();
    void prefillVehicle(controller.signal);
    return () => controller.abort();
  }, [offerId, prefillVehicle]);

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
        loadVehicle(offer);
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
  }, [api, loadVehicle, offerId, protectedError]);

  useEffect(() => {
    if (!again) return;
    let active = true;
    void api
      .manageOffer(again)
      .then((offer) => {
        if (!active) return;
        setDestination(destinationFormState(offer.destination, offer.customDestinationLocation));
        setOriginAreaLabel(offer.originAreaLabel);
        setOriginLocation(offer.originLocation ?? null);
      })
      .catch(() => {
        if (active) setError(PAST_ROUTE_ERROR);
      })
      .finally(() => {
        if (active) setLoadingExisting(false);
      });
    return () => {
      active = false;
    };
  }, [again, api]);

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
        vehicleMake: vehicle.make.trim() || null,
        vehicleModel: vehicle.model.trim() || null,
        vehicleYear: vehicle.year ? Number(vehicle.year) : null,
        vehicleColor: vehicle.color.trim() || null,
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
            registeredVehicleReviewedAt: vehicle.reviewedAt,
          });
      const shouldCopyPhoto = vehicle.copyDefaultPhoto && !vehicle.photoFile;
      if (shouldCopyPhoto || (!offerId && vehicle.photoFile)) setInitialPhotoUpload(true);
      creationKeyRef.current = "";
      setExistingOffer(saved);
      setSavedOffer(saved);
      if (shouldCopyPhoto || (!offerId && vehicle.photoFile)) {
        try {
          if (shouldCopyPhoto) await api.copyDefaultVehiclePhotoToOffer(saved.id);
          else if (vehicle.photoFile)
            await api.replaceOfferVehiclePhoto(saved.id, vehicle.photoFile);
          setSavedOffer({ ...saved, hasVehiclePhoto: true });
          vehicle.setPhotoFile(null);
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

  if (loadingExisting) {
    return (
      <div className="hooma-lane--content">
        <p className="ride-state panel">
          {editing ? "Loading your Ride offer..." : "Filling in your route..."}
        </p>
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
            <Link
              className="ride-action ride-action--primary"
              to={`/rides/offers/${existingOffer.id}`}
            >
              View offer
            </Link>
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
            <Link to={`/rides/offers${contextQuery(rideContext)}`}>View offers</Link>
          </p>
          <RideDriverReadiness />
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
          <OfferVehicleFields vehicle={vehicle} editing={editing} saving={saving} />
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
          <OfferSaved
            api={api}
            offer={savedOffer}
            editing={editing}
            error={error}
            uploadingPhoto={initialPhotoUpload}
            initialPhoto={vehicle.photoFile}
            createAnotherHref={createAnotherHref}
            onPhotoChange={(hasPhoto) => {
              setSavedOffer((current) =>
                current ? { ...current, hasVehiclePhoto: hasPhoto } : current,
              );
              setError("");
            }}
          />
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
            <OfferVehicleFields vehicle={vehicle} editing={editing} saving={saving} />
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
