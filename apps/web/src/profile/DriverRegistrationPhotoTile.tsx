import { useEffect, useState } from "react";
import type { RideDriverRegistrationSlot } from "@hooma/contracts/rides";
import type { createRideApi } from "@hooma/frontend/profile";

const guideBySlot = {
  FACE: "D05-FACE",
  FRONT: "D06-FRONT",
  REAR: "D07-REAR",
  LEFT: "D08-LEFT",
  RIGHT: "D09-RIGHT",
  PLATE: "D10-PLATE",
} satisfies Record<RideDriverRegistrationSlot, string>;

export function DriverRegistrationPhotoTile({
  api,
  slot,
  label,
  hint,
  mediaId,
  disabled,
  onCapture,
}: {
  api: ReturnType<typeof createRideApi>;
  slot: RideDriverRegistrationSlot;
  label: string;
  hint: string | undefined;
  mediaId: string | undefined;
  disabled: boolean;
  onCapture: () => void;
}) {
  const [savedUrl, setSavedUrl] = useState("");
  const [previewError, setPreviewError] = useState(false);
  const [previewAttempt, setPreviewAttempt] = useState(0);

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

  return (
    <div className="driver-card-photo">
      <button
        className="driver-card-photo__main"
        type="button"
        aria-label={`${mediaId ? "Replace" : "Add"} ${label}${slot === "FACE" ? "" : " photo"}`}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={onCapture}
      >
        <span className="driver-card-photo__image">
          {savedUrl ? (
            <img src={savedUrl} alt={`${label} preview`} />
          ) : mediaId ? (
            <span className="driver-card-photo__empty">Preview pending</span>
          ) : (
            <img
              src={`/brand/profile/${guideBySlot[slot]}.webp`}
              width="480"
              height="320"
              loading="lazy"
              alt=""
            />
          )}
        </span>
        <span>
          <strong>{label}</strong>
          {hint ? <small>({hint})</small> : null}
        </span>
        <span className="driver-card-photo__mark" aria-hidden="true">
          {mediaId ? "✓" : "+"}
        </span>
      </button>
      {mediaId ? <span className="driver-card-photo__saved">Photo saved</span> : null}
      {previewError ? (
        <button type="button" onClick={() => setPreviewAttempt((value) => value + 1)}>
          Retry preview
        </button>
      ) : null}
    </div>
  );
}
