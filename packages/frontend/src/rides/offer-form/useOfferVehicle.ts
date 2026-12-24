import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RideOfferForOwner } from "@hooma/contracts/rides";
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

  /** Shows the vehicle stored on an offer being edited. */
  const load = useCallback((offer: RideOfferForOwner) => {
    setVehicleMake(offer.vehicleMake ?? "");
    setVehicleModel(offer.vehicleModel ?? "");
    setVehicleYear(offer.vehicleYear === null ? "" : String(offer.vehicleYear));
    setVehicleColor(offer.vehicleColor ?? "");
  }, []);

  /** A typed change means the saved default was not reviewed as it stands. */
  const edited = (set: (value: string) => void) => (value: string) => {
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
