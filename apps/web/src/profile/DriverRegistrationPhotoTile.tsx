import { useEffect, useState } from "react";
import type { RideDriverRegistrationSlot } from "@hooma/contracts/rides";
import { CarIcon, type createRideApi } from "@hooma/frontend/profile";

import { ProfileIcon } from "./ProfileArtwork";

const captions = {
  FACE: "Clear Face Photo",
  FRONT: "Car Front Photo",
  REAR: "Car Back Photo",
  LEFT: "Left Side Photo",
  RIGHT: "Right Side Photo",
  PLATE: "Clear Plate Photo",
} satisfies Record<RideDriverRegistrationSlot, string>;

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
  mediaId,
  disabled,
  onCapture,
}: {
  api: ReturnType<typeof createRideApi>;
  slot: RideDriverRegistrationSlot;
  label: string;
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
          <span
            className="driver-card-photo__mark"
            data-saved={Boolean(mediaId)}
            aria-hidden="true"
          >
            {mediaId ? (
              "✓"
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                <path d="M4 7h4l2-2h4l2 2h4a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z" />
                <circle cx="12" cy="13" r="3" />
              </svg>
            )}
          </span>
        </span>
        <span className="driver-card-photo__label">
          {slot === "FACE" ? (
            <ProfileIcon name="profile" />
          ) : slot === "PLATE" ? (
            <ProfileIcon name="plate" />
          ) : (
            <CarIcon aria-hidden="true" />
          )}
          <strong>{captions[slot]}</strong>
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
