import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { RidePrivateLocation, RideOfferForOwner } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import {
  compensationFormStateFromTerms,
  defaultRideCompensationState,
} from "./RideCompensationFields";
import { initialRideContext } from "./RideContextSelector";
import { buildRideOfferCreateInput, buildRideOfferUpdateInput } from "./ride-offer-payload";
import { OFFER_SHORTCUT_COPY, ORDINARY_OFFER_COPY, readShortcut } from "./shortcut-specs";
import { stopDraftsFromStops, type RideStopDraft } from "./RideStopsEditor";
import {
  dateTimeInputValue,
  dateTimeInputValueFromIso,
  destinationFormState,
  emptyDestination,
} from "./ride-view-model";

export function useRideOfferDraft(offerId: string | undefined) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const editing = Boolean(offerId);
  const [rideContext, setRideContext] = useState(initialRideContext());
  const [shortcut] = useState(() => readShortcut(OFFER_SHORTCUT_COPY));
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
    try {
      const draft = {
        context: rideContext,
        destination,
        originAreaLabel,
        departureAt,
        totalSeats,
        compensation,
        vehicleMake,
        vehicleModel,
        vehicleYear,
        vehicleColor,
        note,
        stops,
      };
      // An unchanged origin is not sent on edit, so a canonical Place or Event origin keeps its
      // reference. Only an explicit change replaces the origin, and the server then clears the reference.
      const saved = offerId
        ? await api.updateOffer(
            offerId,
            buildRideOfferUpdateInput(draft, originLocationEdited ? { originLocation } : null),
          )
        : await api.createOffer(
            buildRideOfferCreateInput(draft, originLocation, registeredVehicleReviewedAt),
          );
      const shouldCopyPhoto = copyDefaultVehiclePhoto && !vehiclePhotoFile;
      if (shouldCopyPhoto || (!offerId && vehiclePhotoFile)) setInitialPhotoUpload(true);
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

  return {
    offerId,
    transport,
    protectedError,
    api,
    editing,
    rideContext,
    setRideContext,
    shortcut,
    offerCopy,
    destinationPrompt,
    createAnotherHref,
    destination,
    setDestination,
    originAreaLabel,
    setOriginAreaLabel,
    originLocation,
    setOriginLocation,
    originLocationEdited,
    setOriginLocationEdited,
    departureAt,
    setDepartureAt,
    totalSeats,
    setTotalSeats,
    compensation,
    setCompensation,
    vehicleMake,
    setVehicleMake,
    vehicleModel,
    setVehicleModel,
    vehicleYear,
    setVehicleYear,
    vehicleColor,
    setVehicleColor,
    registeredVehicleReviewedAt,
    setRegisteredVehicleReviewedAt,
    copyDefaultVehiclePhoto,
    setCopyDefaultVehiclePhoto,
    defaultVehicleAvailable,
    setDefaultVehicleAvailable,
    loadingDefaultVehicle,
    setLoadingDefaultVehicle,
    note,
    setNote,
    stops,
    setStops,
    vehiclePhotoFile,
    setVehiclePhotoFile,
    vehiclePhotoInput,
    vehiclePhotoPreview,
    existingOffer,
    setExistingOffer,
    savedOffer,
    setSavedOffer,
    loadingExisting,
    setLoadingExisting,
    saving,
    setSaving,
    savingRef,
    savedPhotoRevision,
    setSavedPhotoRevision,
    initialPhotoUpload,
    setInitialPhotoUpload,
    error,
    setError,
    useDefaultVehicle,
    readOnly,
    submit,
  };
}

export type RideOfferDraft = ReturnType<typeof useRideOfferDraft>;
