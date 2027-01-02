import { useEffect, useRef, useState } from "react";
import { placeExternalImageInputSchema } from "@hooma/contracts/places";
import { useVenuesText } from "../venues/use-venues-text";
import { selectVenuePhotoFiles } from "./venue-photo-files";
export type VenuePlacePhoto =
  { id: string; kind: "link"; url: string } | { id: string; kind: "file"; file: File };

function PhotoThumbnail({ photo, index }: { photo: VenuePlacePhoto; index: number }) {
  const { t } = useVenuesText();
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (photo.kind === "link") return;
    const url = URL.createObjectURL(photo.file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  return (
    <img
      src={photo.kind === "link" ? photo.url : preview}
      alt={t("placePhotoLink", { number: index + 1 })}
      referrerPolicy="no-referrer"
    />
  );
}

export function VenuePlacePhotosStep({
  photos,
  onChange,
  maxImages,
}: {
  readonly photos: readonly VenuePlacePhoto[];
  readonly onChange: (value: VenuePlacePhoto[]) => void;
  readonly maxImages: number;
}) {
  const { t } = useVenuesText();
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const full = photos.length >= maxImages;
  const picker = useRef<HTMLInputElement>(null);
  function addLink() {
    const parsed = placeExternalImageInputSchema.safeParse({ url: link.trim() });
    if (!parsed.success) {
      setError(t("photoLinkInvalid"));
      return;
    }
    if (photos.some((photo) => photo.kind === "link" && photo.url === parsed.data.url)) {
      setError(t("photoLinkDuplicate"));
      return;
    }
    if (full) {
      setError(t("placePhotoLimit", { count: maxImages }));
      return;
    }
    onChange([...photos, { id: crypto.randomUUID(), kind: "link", url: parsed.data.url }]);
    setLink("");
    setError("");
  }
  function addFiles(next: File[]) {
    const { selected, errors } = selectVenuePhotoFiles(next, photos.length, maxImages, t);
    if (selected.length)
      onChange([
        ...photos,
        ...selected.map((file) => ({ id: crypto.randomUUID(), kind: "file" as const, file })),
      ]);
    setError(errors.join(" "));
  }
  return (
    <div className="venue-prototype-fields">
      <p className="venue-prototype-note">{t("venuePhotoCount")}</p>
      <label className="venue-prototype-field">
        {t("venueGalleryLink")}
        <input
          type="url"
          inputMode="url"
          maxLength={4000}
          value={link}
          onChange={(e) => setLink(e.currentTarget.value)}
        />
      </label>
      <button
        type="button"
        className="venue-prototype-outline"
        disabled={!link.trim() || full}
        onClick={addLink}
      >
        {t("venueAddPhotoLink")}
      </button>
      <button
        type="button"
        className="venue-prototype-outline"
        disabled={full}
        onClick={() => picker.current?.click()}
      >
        {t("placePhotoUpload")}
      </button>
      <input
        ref={picker}
        hidden
        type="file"
        aria-label={t("placePhotoUpload")}
        accept="image/jpeg,image/png,image/webp"
        multiple
        disabled={full}
        onChange={(e) => {
          addFiles(Array.from(e.currentTarget.files ?? []));
          e.currentTarget.value = "";
        }}
      />
      <input
        className="venues-validity"
        required
        tabIndex={-1}
        aria-label={t("venuePhotoCount")}
        value={photos.length >= 3 ? "valid" : ""}
        onChange={() => undefined}
      />
      {error ? <p role="alert">{error}</p> : null}
      <div className="venue-prototype-assets">
        {photos.map((photo, index) => (
          <figure key={photo.id}>
            <PhotoThumbnail photo={photo} index={index} />
            <button
              type="button"
              className={index === 0 ? "venues-primary" : "venue-prototype-outline"}
              aria-pressed={index === 0}
              onClick={() => onChange([photo, ...photos.filter((item) => item.id !== photo.id)])}
            >
              {t(index === 0 ? "venueCover" : "venueSetCover")}
            </button>
            <button
              type="button"
              className="venue-prototype-outline"
              onClick={() => onChange(photos.filter((item) => item.id !== photo.id))}
            >
              {t("remove")}
            </button>
          </figure>
        ))}
      </div>
    </div>
  );
}
