import { useMemo, useState, type FormEvent } from "react";
import { useHoomaFrontend } from "../context";
import { createRideApi } from "./api";
import { RideVehiclePhotoSelector } from "./RideVehiclePhotoSelector";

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

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await api.replaceOfferVehiclePhoto(offerId, file);
      setFile(null);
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
    <section className="ride-photo-panel">
      <form onSubmit={upload}>
        <RideVehiclePhotoSelector
          file={file}
          onChange={setFile}
          disabled={disabled || busy}
          label={hasVehiclePhoto ? "Replace vehicle photo" : "Vehicle photo"}
        />
        <div className="ride-actions">
          <button
            className="ride-button ride-button--primary"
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
      {message ? <p className="success">{message}</p> : null}
      {error ? <p className="error">{error}</p> : null}
    </section>
  );
}
