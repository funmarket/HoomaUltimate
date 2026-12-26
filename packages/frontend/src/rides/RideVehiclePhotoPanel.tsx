import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";

export function RideVehiclePhotoPanel({
  offerId,
  hasVehiclePhoto,
  initialFile = null,
  disabled = false,
  onPhotoChange,
}: {
  readonly offerId: string;
  readonly hasVehiclePhoto: boolean;
  readonly initialFile?: File | null;
  readonly disabled?: boolean;
  readonly onPhotoChange?: (hasPhoto: boolean) => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createRideApi(transport), [transport]);
  const [file, setFile] = useState<File | null>(initialFile);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await api.replaceOfferVehiclePhoto(offerId, file);
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      onPhotoChange?.(true);
      setError("");
      setMessage("Vehicle photo saved.");
    } catch (reason) {
      setError(protectedError(reason, "Unable to save vehicle photo"));
    } finally {
      setBusy(false);
    }
  }

  async function removePhoto() {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await api.deleteOfferVehiclePhoto(offerId);
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      onPhotoChange?.(false);
      setError("");
      setMessage("Vehicle photo removed.");
    } catch (reason) {
      setError(protectedError(reason, "Unable to remove vehicle photo"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ride-card">
      <form className="play-form ride-group" onSubmit={upload}>
        {previewUrl ? (
          <img className="ride-card__photo" src={previewUrl} alt="Selected vehicle preview" />
        ) : null}
        <label className="play-field">
          <span>{hasVehiclePhoto ? "Replace vehicle photo" : "Vehicle photo"}</span>
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            disabled={disabled || busy}
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </label>
        <div className="ride-actions">
          <button
            className="ride-button ride-button--main"
            type="submit"
            disabled={!file || busy || disabled}
          >
            {busy ? "Saving..." : "Upload photo"}
          </button>
          {hasVehiclePhoto ? (
            <button
              className="ride-button"
              type="button"
              disabled={busy || disabled}
              onClick={() => void removePhoto()}
            >
              Remove photo
            </button>
          ) : null}
        </div>
      </form>
      {message ? <p className="ride-state success">{message}</p> : null}
      {error ? <p className="ride-state error">{error}</p> : null}
    </section>
  );
}
