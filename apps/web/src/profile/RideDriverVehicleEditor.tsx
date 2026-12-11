import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import type { ProfileVisibility } from "@hooma/contracts/profile";
import type { createProfileApi } from "@hooma/frontend";
import type { createRideApi } from "@hooma/frontend";
import { resolveApiPathUrl } from "@hooma/frontend";
import { useHoomaFrontend } from "@hooma/frontend";
import "./ride-driver-profile.css";

type RideApi = ReturnType<typeof createRideApi>;
type ProfileApi = ReturnType<typeof createProfileApi>;
type Vehicle = {
  readonly make: string;
  readonly model: string;
  readonly year: number | null;
  readonly color: string | null;
  readonly photoMediaId: string | null;
  readonly photoUrl: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export function RideDriverVehicleEditor({
  rideApi,
  profileApi,
}: {
  readonly rideApi: RideApi;
  readonly profileApi: ProfileApi;
}) {
  const { transport } = useHoomaFrontend();
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [visibility, setVisibility] = useState<ProfileVisibility | null>(null);
  const [driverStatus, setDriverStatus] = useState(false);
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [color, setColor] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [rideLoading, setRideLoading] = useState(true);
  const [visibilityLoading, setVisibilityLoading] = useState(true);
  const [rideLoadError, setRideLoadError] = useState("");
  const [visibilityLoadError, setVisibilityLoadError] = useState("");
  const [savingVehicle, setSavingVehicle] = useState(false);
  const [savingVisibility, setSavingVisibility] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const vehicleDraftChanged = useRef(false);
  const mounted = useRef(false);

  const loadRideProfile = useCallback(async () => {
    if (!mounted.current) return;
    setRideLoading(true);
    setRideLoadError("");
    try {
      const result = await rideApi.getDriverProfile();
      if (!mounted.current) return;
      setVehicle(result.profile);
      setDriverStatus(result.driverStatus);
      if (!vehicleDraftChanged.current && result.profile) {
        setMake(result.profile.make);
        setModel(result.profile.model);
        setYear(result.profile.year === null ? "" : String(result.profile.year));
        setColor(result.profile.color ?? "");
      }
    } catch (reason) {
      if (!mounted.current) return;
      setRideLoadError(reason instanceof Error ? reason.message : "Unable to load Ride details");
    } finally {
      if (mounted.current) setRideLoading(false);
    }
  }, [rideApi]);

  const loadVisibility = useCallback(async () => {
    if (!mounted.current) return;
    setVisibilityLoading(true);
    setVisibilityLoadError("");
    try {
      const result = await profileApi.visibility();
      if (mounted.current) setVisibility(result);
    } catch (reason) {
      if (!mounted.current) return;
      setVisibilityLoadError(
        reason instanceof Error ? reason.message : "Unable to load Profile visibility",
      );
    } finally {
      if (mounted.current) setVisibilityLoading(false);
    }
  }, [profileApi]);

  useEffect(() => {
    mounted.current = true;
    void loadRideProfile();
    void loadVisibility();
    return () => {
      mounted.current = false;
    };
  }, [loadRideProfile, loadVisibility]);

  async function saveVehicle() {
    setSavingVehicle(true);
    setRideLoadError("");
    setError("");
    setStatus("");
    try {
      const saved = await rideApi.saveDriverProfile({
        make: make.trim(),
        model: model.trim(),
        year: year ? Number(year) : null,
        color: color.trim() || null,
      });
      setVehicle(saved);
      setMake(saved.make);
      setModel(saved.model);
      setYear(saved.year === null ? "" : String(saved.year));
      setColor(saved.color ?? "");
      vehicleDraftChanged.current = false;
      setStatus("Default vehicle saved. Ride offers keep their own vehicle details.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save default vehicle");
    } finally {
      setSavingVehicle(false);
    }
  }

  async function uploadPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    if (!vehicle) {
      setError("Save the vehicle details before uploading its photo.");
      return;
    }
    setUploadingPhoto(true);
    setError("");
    setStatus("");
    try {
      const saved = await rideApi.uploadDriverProfilePhoto(file);
      setVehicle(saved);
      setPhotoFile(null);
      event.target.value = "";
      setStatus("Vehicle photo uploaded and saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Vehicle photo upload failed");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function toggleVisibility(
    key: "showDriverStatusOnPublicProfile" | "showDriverVehicleOnPublicProfile",
    checked: boolean,
  ) {
    if (!visibility) return;
    // Include both Ride fields for compatibility with the previous API's defaulted parser,
    // while excluding preferences owned by other independently saved Profile sections.
    const next = {
      showDriverStatusOnPublicProfile:
        key === "showDriverStatusOnPublicProfile"
          ? checked
          : visibility.showDriverStatusOnPublicProfile,
      showDriverVehicleOnPublicProfile:
        key === "showDriverVehicleOnPublicProfile"
          ? checked
          : visibility.showDriverVehicleOnPublicProfile,
    };
    setSavingVisibility(true);
    setError("");
    setStatus("");
    try {
      const saved = await profileApi.updateVisibility(next);
      setVisibility(saved);
      setStatus("Public Profile visibility saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Visibility could not be saved");
    } finally {
      setSavingVisibility(false);
    }
  }

  async function deleteVehicle() {
    setSavingVehicle(true);
    setError("");
    setStatus("");
    try {
      await rideApi.deleteDriverProfile();
      setVehicle(null);
      setMake("");
      setModel("");
      setYear("");
      setColor("");
      vehicleDraftChanged.current = false;
      setStatus("Default vehicle removed. Existing Ride offers are unchanged.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to remove default vehicle");
    } finally {
      setSavingVehicle(false);
    }
  }

  async function deletePhoto() {
    setUploadingPhoto(true);
    setError("");
    setStatus("");
    try {
      await rideApi.deleteDriverProfilePhoto();
      setVehicle((current) =>
        current ? { ...current, photoMediaId: null, photoUrl: null } : null,
      );
      setStatus("Vehicle photo removed.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to remove vehicle photo");
    } finally {
      setUploadingPhoto(false);
    }
  }

  return (
    <section className="ride-driver-profile" aria-labelledby="ride-driver-profile-heading">
      <h2 id="ride-driver-profile-heading">Drive With HOOMA</h2>
      <p className="muted">
        Save one vehicle to reuse in Ride. This does not verify or grant driving permissions.
      </p>
      {rideLoading ? <p role="status">Loading Ride details…</p> : null}
      {rideLoadError ? (
        <p className="error" role="alert">
          Ride details could not be loaded: {rideLoadError}{" "}
          <button type="button" disabled={rideLoading} onClick={() => void loadRideProfile()}>
            {rideLoading ? "Retrying…" : "Retry Ride details"}
          </button>
        </p>
      ) : null}
      <div className="ride-driver-profile__fields">
        <label>
          Vehicle make
          <input
            value={make}
            maxLength={80}
            onChange={(event) => {
              vehicleDraftChanged.current = true;
              setMake(event.target.value);
            }}
          />
        </label>
        <label>
          Vehicle model
          <input
            value={model}
            maxLength={80}
            onChange={(event) => {
              vehicleDraftChanged.current = true;
              setModel(event.target.value);
            }}
          />
        </label>
        <label>
          Year
          <input
            type="number"
            inputMode="numeric"
            min="1886"
            max={new Date().getFullYear() + 1}
            value={year}
            onChange={(event) => {
              vehicleDraftChanged.current = true;
              setYear(event.target.value);
            }}
          />
        </label>
        <label>
          Color
          <input
            value={color}
            maxLength={40}
            onChange={(event) => {
              vehicleDraftChanged.current = true;
              setColor(event.target.value);
            }}
          />
        </label>
      </div>
      {vehicle?.photoUrl ? (
        <div className="ride-driver-profile__photo-preview">
          <img
            className="ride-driver-profile__photo"
            src={resolveApiPathUrl(vehicle.photoUrl, transport.baseUrl) ?? undefined}
            alt="Your saved vehicle"
          />
          <button
            type="button"
            disabled={uploadingPhoto || savingVehicle}
            onClick={() => void deletePhoto()}
          >
            Remove photo
          </button>
        </div>
      ) : null}
      <label className="ride-driver-profile__photo-control">
        Vehicle photo
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          disabled={rideLoading || savingVehicle || uploadingPhoto || !vehicle}
          onChange={(event) => void uploadPhoto(event)}
        />
        {!vehicle ? (
          <span className="muted">Save vehicle details before uploading a photo.</span>
        ) : null}
        {photoFile ? <span>{photoFile.name} selected</span> : null}
      </label>
      <div className="ride-driver-profile__actions">
        <button
          type="button"
          disabled={rideLoading || savingVehicle || uploadingPhoto}
          onClick={() => void saveVehicle()}
        >
          {savingVehicle ? "Saving…" : "Save default vehicle"}
        </button>
        {vehicle ? (
          <button
            type="button"
            disabled={savingVehicle || uploadingPhoto}
            onClick={() => void deleteVehicle()}
          >
            Remove vehicle
          </button>
        ) : null}
        {uploadingPhoto ? <span role="status">Uploading photo…</span> : null}
      </div>
      {visibilityLoading && !visibility ? <p role="status">Loading visibility settings…</p> : null}
      {visibilityLoadError ? (
        <p className="error" role="alert">
          Profile visibility could not be loaded: {visibilityLoadError}{" "}
          <button type="button" disabled={visibilityLoading} onClick={() => void loadVisibility()}>
            {visibilityLoading ? "Retrying…" : "Retry visibility settings"}
          </button>
        </p>
      ) : null}
      {visibility ? (
        <fieldset className="ride-driver-profile__visibility" disabled={savingVisibility}>
          <legend>Public Profile</legend>
          <label>
            <input
              type="checkbox"
              checked={visibility.showDriverStatusOnPublicProfile}
              onChange={(event) =>
                void toggleVisibility("showDriverStatusOnPublicProfile", event.target.checked)
              }
            />
            Show my Ride Driver status
          </label>
          <label>
            <input
              type="checkbox"
              checked={visibility.showDriverVehicleOnPublicProfile}
              onChange={(event) =>
                void toggleVisibility("showDriverVehicleOnPublicProfile", event.target.checked)
              }
            />
            Show vehicle details and photo
          </label>
          <p className="muted">Visibility never grants driving authorization.</p>
        </fieldset>
      ) : null}
      {driverStatus ? (
        <p className="muted">Your persisted Ride history establishes Driver presentation.</p>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {status ? (
        <p className="status" role="status">
          {status}
        </p>
      ) : null}
    </section>
  );
}
