import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RideDriverProfileResponse, RideOfferForOwner } from "@hooma/contracts/rides";
import { useHoomaFrontend } from "../../context";
import type { createRideApi } from "../api";

/** The offer's vehicle: what the driver typed, the saved default and the chosen photo. */
export function useOfferVehicle(
  api: ReturnType<typeof createRideApi>,
  setError: (message: string) => void,
) {
  const { protectedError } = useHoomaFrontend();
  const [vehicleMake, setVehicleMake] = useState("");
  const [vehicleModel, setVehicleModel] = useState("");
  const [vehicleYear, setVehicleYear] = useState("");
  const [vehicleColor, setVehicleColor] = useState("");
  const [registeredVehicleReviewedAt, setRegisteredVehicleReviewedAt] = useState<string>();
  const [copyDefaultVehiclePhoto, setCopyDefaultVehiclePhoto] = useState(false);
  const [defaultVehicleAvailable, setDefaultVehicleAvailable] = useState(false);
  const [loadingDefaultVehicle, setLoadingDefaultVehicle] = useState(false);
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
  const typed = useRef(false);

  const fill = useCallback((profile: RideDriverProfileResponse) => {
    setDefaultVehicleAvailable(true);
    setRegisteredVehicleReviewedAt(profile.updatedAt);
    setVehicleMake(profile.make);
    setVehicleModel(profile.model);
    setVehicleYear(profile.year === null ? "" : String(profile.year));
    setVehicleColor(profile.color ?? "");
    setCopyDefaultVehiclePhoto(Boolean(profile.photoMediaId));
  }, []);

  /** A new offer starts with the saved vehicle, unless the driver has already typed. */
  const prefill = useCallback(
    async (signal: AbortSignal) => {
      try {
        const saved = await api.getDriverProfile();
        if (!signal.aborted && !typed.current && saved.profile) fill(saved.profile);
      } catch {
        // Nothing to fill in: the button and the fields still work.
      }
    },
    [api, fill],
  );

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
      fill(saved.profile);
    } catch (reason) {
      setError(protectedError(reason, "Unable to load your default vehicle"));
    } finally {
      setLoadingDefaultVehicle(false);
    }
  }

  /** Shows the vehicle stored on an offer being edited. */
  const load = useCallback((offer: RideOfferForOwner) => {
    setVehicleMake(offer.vehicleMake ?? "");
    setVehicleModel(offer.vehicleModel ?? "");
    setVehicleYear(offer.vehicleYear === null ? "" : String(offer.vehicleYear));
    setVehicleColor(offer.vehicleColor ?? "");
  }, []);

  /** A typed change means the saved default was not reviewed as it stands. */
  const edited = (set: (value: string) => void) => (value: string) => {
    typed.current = true;
    setRegisteredVehicleReviewedAt(undefined);
    set(value);
  };

  return {
    make: vehicleMake,
    model: vehicleModel,
    year: vehicleYear,
    color: vehicleColor,
    setMake: edited(setVehicleMake),
    setModel: edited(setVehicleModel),
    setYear: edited(setVehicleYear),
    setColor: edited(setVehicleColor),
    load,
    prefill,
    reviewedAt: registeredVehicleReviewedAt,
    copyDefaultPhoto: copyDefaultVehiclePhoto,
    setCopyDefaultPhoto: setCopyDefaultVehiclePhoto,
    defaultAvailable: defaultVehicleAvailable,
    loadingDefault: loadingDefaultVehicle,
    useDefault: useDefaultVehicle,
    photoFile: vehiclePhotoFile,
    setPhotoFile: setVehiclePhotoFile,
    photoInput: vehiclePhotoInput,
    photoPreview: vehiclePhotoPreview,
  };
}
