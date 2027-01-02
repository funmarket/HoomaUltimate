import { placeExternalImageInputSchema, type PlaceManagementState } from "@hooma/contracts/places";
import { useRef, useState } from "react";
import { venueError, VenueFeedbackError } from "../venues/venue-presentation";
import { selectVenuePhotoFiles } from "./venue-photo-files";
import { useVenuesText } from "../venues/use-venues-text";
import type { createPlacesApi } from "./api";

/** Existing authorized Places gallery methods. Reads after each actual write; no local second gallery. */
export function VenuePlaceGalleryEditor({
  place,
  api,
  onChange,
}: {
  place: PlaceManagementState;
  api: ReturnType<typeof createPlacesApi>;
  onChange: (place: PlaceManagementState) => void;
}) {
  const { t } = useVenuesText();
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const picker = useRef<HTMLInputElement>(null);
  const limit = place.mediaImageLimit;
  const full = limit === null || place.images.length >= limit;
  async function run(action: () => Promise<unknown>) {
    if (lock.current || limit === null) return;
    lock.current = true;
    setBusy(true);
    setError("");
    let failure: unknown;
    try {
      await action();
    } catch (reason) {
      failure = reason;
    }
    try {
      onChange(await api.manage(place.id));
    } catch (reason) {
      failure ??= reason;
    } finally {
      if (failure) setError(venueError(failure, t, "saveError"));
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="venue-prototype-fields">
      <p className="venue-prototype-note">{t("galleryChangesSaved")}</p>
      <label className="venue-prototype-field">
        {t("venueGalleryLink")}
        <input
          type="url"
          value={link}
          disabled={busy || full}
          onChange={(event) => setLink(event.currentTarget.value)}
        />
      </label>
      <button
        className="venue-prototype-outline"
        type="button"
        disabled={busy || full || !link.trim()}
        onClick={() => {
          const parsed = placeExternalImageInputSchema.safeParse({ url: link });
          if (!parsed.success) {
            setError(t("photoLinkInvalid"));
            return;
          }
          void run(async () => {
            await api.addExternalImage(place.id, parsed.data);
            setLink("");
          });
        }}
      >
        {t("venueAddPhotoLink")}
      </button>
      <button
        type="button"
        className="venue-prototype-outline"
        disabled={busy || full}
        onClick={() => picker.current?.click()}
      >
        {t("placePhotoUpload")}
      </button>
      <input
        ref={picker}
        hidden
        multiple
        type="file"
        aria-label={t("placePhotoUpload")}
        disabled={busy || full}
        accept="image/jpeg,image/png,image/webp"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          const { selected, errors } = selectVenuePhotoFiles(
            files,
            place.images.length,
            limit ?? 0,
            t,
          );
          if (!selected.length) {
            if (errors.length) setError(errors.join(" "));
            return;
          }
          void run(async () => {
            const failures = [...errors];
            for (const file of selected) {
              try {
                await api.uploadImage(place.id, file);
              } catch (reason) {
                failures.push(`${file.name}: ${venueError(reason, t, "saveError")}`);
              }
            }
            if (failures.length) throw new VenueFeedbackError(failures.join(" "));
          });
        }}
      />
      {error ? <p role="alert">{error}</p> : null}
      <div className="venue-prototype-assets">
        {place.images.map((image, index) => (
          <figure key={image.id}>
            <img src={image.imageUrl} alt={t("placePhotoLink", { number: index + 1 })} />
            <button
              type="button"
              className={index === 0 ? "venues-primary" : "venue-prototype-outline"}
              disabled={busy || limit === null}
              aria-pressed={index === 0}
              onClick={() =>
                void run(() =>
                  api.reorderImages(place.id, {
                    imageIds: [
                      image.id,
                      ...place.images.filter((item) => item.id !== image.id).map((item) => item.id),
                    ],
                  }),
                )
              }
            >
              {t(index === 0 ? "venueCover" : "venueSetCover")}
            </button>
            <button
              type="button"
              className="venue-prototype-outline"
              disabled={busy || limit === null}
              onClick={() => void run(() => api.deleteImage(place.id, image.id))}
            >
              {t("remove")}
            </button>
          </figure>
        ))}
      </div>
    </div>
  );
}
