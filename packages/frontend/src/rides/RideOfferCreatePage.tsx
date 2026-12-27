import { Link, useLocation } from "react-router-dom";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { RideOfferCreateInput, RideOfferForOwner } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { PlayStep } from "../events/PlayStepFlow";
import { PlayStepper } from "../events/PlayStepper";
import { createRideApi } from "./api";
import { OFFER_COPY } from "./offer-form/copy";
import { OfferSaved } from "./offer-form/OfferSaved";
import { OfferVehicleFields } from "./offer-form/OfferVehicleFields";
import { useOfferVehicle } from "./offer-form/useOfferVehicle";
import { PAST_ROUTE_ERROR } from "./request-form/past-route";
import { RideStepFlow } from "./RideStepFlow";
import {
  DriverBlockedPrompt,
  isDriverBlock,
  type DriverBlock,
} from "./offer-form/DriverBlockedPrompt";
import { RideCompensationBadge } from "./RideCompensationBadge";
import {
  RideCompensationFields,
  buildRideOfferCompensationTerms,
  compensationFormStateFromTerms,
  defaultRideCompensationState,
} from "./RideCompensationFields";
import { contextQuery, initialRideContext } from "./RideContextSelector";
import { RideDestinationFields } from "./RideDestinationFields";
import { RidePageHead } from "./RidePageHead";
import { PublicAreaField, type AreaSpot } from "./PublicAreaField";
import { useApprovedPlaces } from "./RideApprovedPlaceSelect";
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

const noOrigin: AreaSpot = { addressText: "", areaLabel: "", location: null };

function originOf(offer: RideOfferForOwner): AreaSpot {
  const location = offer.originLocation ?? null;
  return {
    addressText: location?.label ?? offer.originAreaLabel,
    areaLabel: offer.originAreaLabel,
    location,
  };
}

/** Every opening is a fresh form, also when "Create another" leads to the page already shown. */
export function RideOfferCreatePage(props: { readonly offerId?: string }) {
  return <RideOfferForm key={useLocation().key} {...props} />;
}

function RideOfferForm({ offerId }: { readonly offerId?: string }) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const editing = Boolean(offerId);
  const [rideContext, setRideContext] = useState(initialRideContext());
  // A fresh form in the same scoped context, so "Create another" keeps the entry it came from.
  const createAnotherHref = `/rides/offers/new${contextQuery(rideContext)}`;
  const [destination, setDestination] = useState(emptyDestination);
  const [origin, setOrigin] = useState<AreaSpot>(noOrigin);
  const { places: originPlaces } = useApprovedPlaces("places", true);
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
  const [blocked, setBlocked] = useState<DriverBlock | null>(null);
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
        setOrigin(originOf(offer));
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
        setOrigin(originOf(offer));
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
        originAreaLabel: origin.areaLabel.trim(),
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
            originLocationEdited
              ? { ...sharedInput, originLocation: origin.location }
              : sharedInput,
          )
        : await api.createOffer({
            ...sharedInput,
            idempotencyKey,
            originLocation: origin.location,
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
      const code = reason instanceof HoomaApiError ? reason.code : undefined;
      if (isDriverBlock(code)) setBlocked(code);
      else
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
        <p className="ride-state">
          {editing ? "Loading your Ride offer..." : "Filling in your route..."}
        </p>
      </div>
    );
  }

  if (editing && !existingOffer && error) {
    return (
      <div className="hooma-lane--content">
        <p className="ride-state error">{error}</p>
      </div>
    );
  }

  if (editing && existingOffer && readOnly) {
    return (
      <div className="hooma-lane--content">
        <section className="ride-page">
          <RidePageHead
            title="Ride offer"
            body="Completed, expired and cancelled Ride offers remain visible in My Rides but cannot be edited."
            backTo="/rides/mine"
          />
          <section className="ride-card">
            <p className="ride-heading">{existingOffer.status}</p>
            <h2>{destinationLabel(existingOffer.destination)}</h2>
            <RideCompensationBadge terms={existingOffer.compensationTerms} />
            <p>This Ride offer is read-only.</p>
            <Link
              className="ride-button ride-button--main"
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
      <PublicAreaField
        label="Where are you leaving from?"
        spot={origin}
        places={originPlaces}
        hint="Typed text is shown publicly. Choose an address, a HOOMA place or a MAP point to keep the exact spot private."
        onChange={(change) => {
          if (change.location !== undefined) setOriginLocationEdited(true);
          setOrigin((current) => ({ ...current, ...change }));
        }}
      />
      <RideDestinationFields
        destination={destination}
        onChange={setDestination}
        footballScoped={rideContext === "MATCHDAY"}
        publicMapNotice
        destinationLabel="Where are you going?"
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
  const stopsFields = (
    <RideStopsEditor
      stops={stops}
      near={origin.location ?? destination.customDestinationLocation}
      onChange={setStops}
    />
  );
  const priceFields = (
    <RideCompensationFields
      mode="offer"
      value={compensation}
      onChange={setCompensation}
      splitTotal={!editing}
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
      <>
        {blocked ? (
          <div className="hooma-lane--content">
            <DriverBlockedPrompt block={blocked} onClose={() => setBlocked(null)} />
          </div>
        ) : null}
        <RideStepFlow
          label={OFFER_COPY.title}
          onSubmit={submit}
          alert={error}
          summary={
            <p className="play-summary" dir="auto">
              {departureAt.replace("T", " ")} - {totalSeats} seats
            </p>
          }
          publish={{ label: saving ? "Creating..." : "Publish offer", pending: saving }}
        >
          <PlayStep id="route" title={OFFER_COPY.title}>
            <p className="play-hint">
              {OFFER_COPY.purpose}{" "}
              <Link to={`/rides/offers${contextQuery(rideContext)}`}>View offers</Link>
            </p>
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
      </>
    );
  }

  return (
    <div className="hooma-lane--content">
      <section className="ride-page">
        <RidePageHead
          title={editing ? "Edit Ride offer" : OFFER_COPY.title}
          body={
            editing
              ? "Update your Ride offer. Passengers who have already joined stay attached to it."
              : OFFER_COPY.purpose
          }
          backTo={editing ? "/rides/mine" : "/rides"}
        >
          {editing ? null : (
            <Link className="ride-head__action" to={`/rides/offers${contextQuery(rideContext)}`}>
              View offers
            </Link>
          )}
        </RidePageHead>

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
              <h2 className="ride-heading">Details</h2>
              {noteField}
            </section>
            {error ? <p className="error">{error}</p> : null}
            <button className="ride-button ride-button--main" type="submit" disabled={saving}>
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
