import { useEffect, useRef, useState } from "react";
import type { RideDriverRegistrationSlot } from "@hooma/contracts/rides";
import type { createRideApi } from "@hooma/frontend";

export function DriverRegistrationPhotoTile({
  api,
  slot,
  label,
  hint,
  mediaId,
  disabled,
  upload,
}: {
  api: ReturnType<typeof createRideApi>;
  slot: RideDriverRegistrationSlot;
  label: string;
  hint: string | undefined;
  mediaId: string | undefined;
  disabled: boolean;
  upload: (slot: RideDriverRegistrationSlot, file: File) => Promise<void>;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<File | null>(null);
  const [pendingUrl, setPendingUrl] = useState("");
  const [savedUrl, setSavedUrl] = useState("");
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [previewAttempt, setPreviewAttempt] = useState(0);

  useEffect(() => {
    setPendingUrl("");
    if (!selected) return;
    const url = URL.createObjectURL(selected);
    setPendingUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selected]);

  useEffect(() => {
    setSavedUrl("");
    setPreviewError(false);
    if (!mediaId) return;
    const controller = new AbortController();
    let url: string | undefined;
    void api.getDriverRegistrationPhoto(slot, controller.signal).then(
      (blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setSavedUrl(url);
      },
      () => {
        if (!controller.signal.aborted) setPreviewError(true);
      },
    );
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [api, mediaId, previewAttempt, slot]);

  async function send(file: File) {
    setSelected(file);
    setError("");
    setUploading(true);
    try {
      await upload(slot, file);
      setSelected(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Photo couldn’t be saved. Try again.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className={`driver-card-photo${hint ? " driver-card-photo--wide" : ""}`}>
      <div className="driver-card-photo__main">
        {pendingUrl || savedUrl ? (
          <img src={pendingUrl || savedUrl} alt={`${label} preview`} />
        ) : (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          >
            {slot === "FACE" ? (
              <>
                <circle cx="12" cy="7" r="4" />
                <path d="M4 22v-2a8 8 0 0 1 16 0v2Z" />
              </>
            ) : slot === "PLATE" ? (
              <>
                <rect x="2" y="6" width="20" height="12" rx="2" />
                <path d="M6 10v4m4-4h3m-3 4h3m3-4h3m-3 4h3" />
              </>
            ) : (
              <path d="m4 10 2-5h12l2 5m-17 0h18v8H3zm3 5h2m8 0h2m-13 3v2m14-2v2" />
            )}
          </svg>
        )}
        <div>
          <strong>{label}</strong>
          {hint ? <small>{hint}</small> : null}
        </div>
        <span className="driver-card-photo__mark" aria-hidden="true">
          {mediaId ? "✓" : "+"}
        </span>
      </div>
      <div className="driver-card-photo__actions">
        <button
          type="button"
          aria-label={`${mediaId ? "Replace" : "Choose"} ${label} photo`}
          disabled={disabled || uploading}
          onClick={() => picker.current?.click()}
        >
          {mediaId ? "Replace" : "Choose"}
        </button>
        <button
          type="button"
          aria-label={`Take ${label} photo`}
          disabled={disabled || uploading}
          onClick={() => camera.current?.click()}
        >
          Camera
        </button>
      </div>
      <input
        ref={picker}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void send(file);
        }}
      />
      <input
        ref={camera}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp"
        capture={slot === "FACE" ? "user" : "environment"}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void send(file);
        }}
      />
      {uploading ? (
        <div role="status" className="driver-card-photo__message">
          Uploading… <progress aria-label={`Uploading ${label}`} />
        </div>
      ) : null}
      {error ? (
        <div className="driver-card-photo__message" role="alert">
          {error} {mediaId ? "Your previous photo is still saved." : ""}{" "}
          {selected ? (
            <button type="button" disabled={disabled} onClick={() => void send(selected)}>
              Retry upload
            </button>
          ) : null}
        </div>
      ) : mediaId && !uploading ? (
        <span className="driver-card-photo__message">Photo saved</span>
      ) : null}
      {previewError ? (
        <button type="button" onClick={() => setPreviewAttempt((value) => value + 1)}>
          Retry preview
        </button>
      ) : null}
    </div>
  );
}
