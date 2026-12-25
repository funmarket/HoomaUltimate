import { useEffect, useState } from "react";
import type { createRideApi } from "@hooma/frontend/profile";

type RideApi = ReturnType<typeof createRideApi>;

export function OfferVehiclePhoto({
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
