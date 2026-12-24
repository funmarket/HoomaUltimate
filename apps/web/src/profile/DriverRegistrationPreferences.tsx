import { useEffect, useState } from "react";
import type { ProfileVisibility } from "@hooma/contracts/profile";
import type { createProfileApi, createRideApi } from "@hooma/frontend/profile";
import { ProfileIcon } from "./ProfileArtwork";

type RideApi = ReturnType<typeof createRideApi>;
type ProfileApi = ReturnType<typeof createProfileApi>;
const message = (cause: unknown, fallback: string) =>
  cause instanceof Error ? cause.message : fallback;

export function LegacyVehiclePhoto({
  api,
  hasPhoto,
  busy,
  onUpload,
  onRemove,
}: {
  api: RideApi;
  hasPhoto: boolean;
  busy: boolean;
  onUpload: (file: File) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const [preview, setPreview] = useState("");
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!hasPhoto || !shown) return;
    let active = true;
    let url: string | undefined;
    void api.getDriverProfilePhoto().then(
      (blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setPreview(url);
      },
      () => setPreview(""),
    );
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [api, hasPhoto, shown]);
  return (
    <>
      {preview ? (
        <img
          className="driver-registration__legacy-image"
          src={preview}
          alt="Your default vehicle"
        />
      ) : null}
      {hasPhoto && !shown ? (
        <button type="button" onClick={() => setShown(true)}>
          Show default photo
        </button>
      ) : null}
      <label>
        Default vehicle photo{" "}
        <input
          type="file"
          disabled={busy}
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void onUpload(file);
          }}
        />
      </label>
      {hasPhoto ? (
        <button type="button" disabled={busy} onClick={() => void onRemove()}>
          Remove default photo
        </button>
      ) : null}
    </>
  );
}

export function DriverRegistrationVisibility({ api }: { api: ProfileApi }) {
  const [value, setValue] = useState<ProfileVisibility | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    void api.visibility().then(
      (next) => {
        if (active) setValue(next);
      },
      (cause: unknown) => {
        if (active) setError(message(cause, "Please retry."));
      },
    );
    return () => {
      active = false;
    };
  }, [api, attempt]);

  async function toggle(
    key: "showDriverStatusOnPublicProfile" | "showDriverVehicleOnPublicProfile",
    checked: boolean,
  ) {
    if (!value || saving) return;
    setSaving(true);
    setError("");
    setStatus("");
    try {
      setValue(
        await api.updateVisibility({
          showDriverStatusOnPublicProfile: value.showDriverStatusOnPublicProfile,
          showDriverVehicleOnPublicProfile: value.showDriverVehicleOnPublicProfile,
          [key]: checked,
        }),
      );
      setStatus("Public Profile visibility saved.");
    } catch (cause) {
      setError(message(cause, "Visibility could not be saved."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <fieldset className="profile-privacy" id="profile-privacy" tabIndex={-1} disabled={saving}>
      <legend>
        <ProfileIcon name="eye" /> Public Profile
      </legend>
      {value ? (
        <>
          <label>
            <span>Show my Ride Driver status</span>
            <input
              type="checkbox"
              role="switch"
              checked={value.showDriverStatusOnPublicProfile}
              onChange={(e) =>
                void toggle("showDriverStatusOnPublicProfile", e.currentTarget.checked)
              }
            />
          </label>
          <label>
            <span>Show vehicle details and photo</span>
            <input
              type="checkbox"
              role="switch"
              checked={value.showDriverVehicleOnPublicProfile}
              onChange={(e) =>
                void toggle("showDriverVehicleOnPublicProfile", e.currentTarget.checked)
              }
            />
          </label>
          <p>These preferences never share registration photos or grant driving permissions.</p>
        </>
      ) : !error ? (
        <p role="status">Loading visibility settings…</p>
      ) : null}
      {error ? (
        <p role="alert">
          Profile visibility could not be loaded: {error}{" "}
          <button
            type="button"
            onClick={() => {
              setError("");
              retry((old) => old + 1);
            }}
          >
            Retry visibility settings
          </button>
        </p>
      ) : null}
      {status ? <p role="status">{status}</p> : null}
    </fieldset>
  );
}
