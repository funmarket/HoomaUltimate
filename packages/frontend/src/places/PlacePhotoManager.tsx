import { useMemo, useState, type FormEvent } from "react";
import { ChevronDown, ChevronUp, ImagePlus, Link2, RefreshCw, Trash2, X } from "lucide-react";
import {
  PLACE_IMAGE_CONTENT_TYPES,
  PLACE_IMAGE_MAX_BYTES,
  type PublicPlaceSummary,
} from "@hooma/contracts/places";
import { usePlacesText } from "./use-places-text";
import { useHoomaFrontend } from "../context";
import { createPlacesApi } from "./api";

export function PlacePhotoManager({
  place,
  maxImages,
  onChanged,
  subject = "Place",
}: {
  readonly place: PublicPlaceSummary;
  readonly maxImages: number;
  readonly subject?: "Place" | "Pitch";
  readonly onChanged: () => Promise<void>;
}) {
  const { t } = usePlacesText();
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPlacesApi(transport), [transport]);
  const [externalUrl, setExternalUrl] = useState("");
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [replacementUrl, setReplacementUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const atLimit = place.images.length >= maxImages;

  async function run(action: () => Promise<unknown>, replacement = false) {
    setBusy(true);
    setError("");
    try {
      await action();
      await onChanged();
      if (replacement) {
        setReplacingId(null);
        setReplacementUrl("");
      }
    } catch (reason) {
      if (replacement) {
        try {
          await onChanged();
        } catch {
          // Preserve the original replacement error.
        }
        setReplacingId(null);
      }
      setError(protectedError(reason, t("galleryUploadFailed")));
    } finally {
      setBusy(false);
    }
  }

  async function addExternal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!externalUrl.trim() || atLimit) return;
    await run(async () => {
      await api.addExternalImage(place.id, { url: externalUrl.trim() });
      setExternalUrl("");
    });
  }

  async function upload(files: readonly File[]) {
    if (busy || !files.length) return;
    setBusy(true);
    setError("");
    const failures: string[] = [];
    let remaining = Math.max(0, maxImages - place.images.length);
    try {
      for (const file of files) {
        const reason = !PLACE_IMAGE_CONTENT_TYPES.some((type) => type === file.type)
          ? t("galleryInvalidType")
          : file.size === 0
            ? t("galleryEmptyFile")
            : file.size > PLACE_IMAGE_MAX_BYTES
              ? t("galleryOversize")
              : remaining === 0
                ? t("galleryLimit")
                : "";
        if (reason) {
          failures.push(`${file.name}: ${reason}`);
          continue;
        }
        try {
          await api.uploadImage(place.id, file);
          remaining -= 1;
        } catch (error) {
          failures.push(`${file.name}: ${protectedError(error, t("galleryUploadFailed"))}`);
        }
      }
      try {
        await onChanged();
      } catch (error) {
        failures.push(protectedError(error, t("galleryRefreshFailed")));
      }
    } finally {
      setError(failures.join(" · "));
      setBusy(false);
    }
  }

  async function replaceExternal(event: FormEvent<HTMLFormElement>, imageId: string) {
    event.preventDefault();
    if (!replacementUrl.trim()) return;
    await run(
      () => api.replaceExternalImage(place.id, imageId, { url: replacementUrl.trim() }),
      true,
    );
  }

  async function replaceUpload(imageId: string, file: File | null) {
    if (!file) return;
    await run(() => api.replaceUploadedImage(place.id, imageId, file), true);
  }

  async function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= place.images.length) return;
    const ids = place.images.map((image) => image.id);
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    await run(() => api.reorderImages(place.id, { imageIds: ids }));
  }

  return (
    <section className="pitch-photo-manager" aria-label={t("photos", { name: subject })}>
      <p className="muted">{t("galleryLimitHint", { count: maxImages })}</p>
      <div className="pitch-photo-manager__list">
        {place.images.map((image, index) => (
          <article key={image.id}>
            <img src={image.imageUrl} alt={t("photo", { name: place.name, number: index + 1 })} />
            <div className="pitch-photo-manager__tools">
              <button
                type="button"
                aria-label={t("galleryMoveUp")}
                disabled={busy || index === 0}
                onClick={() => void move(index, -1)}
              >
                <ChevronUp size={22} />
              </button>
              <button
                type="button"
                aria-label={t("galleryMoveDown")}
                disabled={busy || index === place.images.length - 1}
                onClick={() => void move(index, 1)}
              >
                <ChevronDown size={22} />
              </button>
              <button
                type="button"
                aria-label={
                  replacingId === image.id ? t("galleryCancelReplace") : t("galleryReplace")
                }
                disabled={busy}
                onClick={() => {
                  setReplacingId(replacingId === image.id ? null : image.id);
                  setReplacementUrl("");
                  setError("");
                }}
              >
                {replacingId === image.id ? <X size={22} /> : <RefreshCw size={20} />}
              </button>
              <button
                type="button"
                aria-label={t("galleryRemove")}
                disabled={busy}
                onClick={() => void run(() => api.deleteImage(place.id, image.id))}
              >
                <Trash2 size={20} />
              </button>
            </div>
            {replacingId === image.id ? (
              <div className="pitch-photo-manager__replacement">
                <form
                  className="pitch-photo-manager__link"
                  onSubmit={(event) => void replaceExternal(event, image.id)}
                >
                  <input
                    type="url"
                    aria-label={t("galleryReplacementURL")}
                    value={replacementUrl}
                    disabled={busy}
                    placeholder="https://…"
                    onChange={(event) => setReplacementUrl(event.target.value)}
                  />
                  <button
                    type="submit"
                    aria-label={t("galleryReplaceURL")}
                    disabled={busy || !replacementUrl.trim()}
                  >
                    <Link2 size={20} />
                  </button>
                </form>
                <label className="pitch-photo-manager__upload">
                  <ImagePlus size={20} aria-hidden="true" />
                  {t("galleryChooseReplacement")}
                  <input
                    type="file"
                    aria-label={t("galleryReplacementUpload")}
                    accept="image/jpeg,image/png,image/webp"
                    disabled={busy}
                    onChange={(event) =>
                      void replaceUpload(image.id, event.currentTarget.files?.[0] ?? null)
                    }
                  />
                </label>
              </div>
            ) : null}
          </article>
        ))}
      </div>
      {atLimit ? (
        <p className="muted">{t("galleryLimit")}</p>
      ) : (
        <>
          <form className="pitch-photo-manager__link" onSubmit={(event) => void addExternal(event)}>
            <input
              type="url"
              aria-label={t("galleryImageURL")}
              value={externalUrl}
              disabled={busy}
              placeholder={t("galleryPasteLink")}
              onChange={(event) => setExternalUrl(event.target.value)}
            />
            <button
              type="submit"
              aria-label={t("galleryAddURL")}
              disabled={busy || !externalUrl.trim()}
            >
              <Link2 size={20} />
            </button>
          </form>
          <label className="pitch-photo-manager__upload pitch-photo-manager__upload--primary">
            <ImagePlus size={20} aria-hidden="true" />
            {t("galleryAddPhotos")}
            <input
              type="file"
              aria-label={t("galleryUpload")}
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              multiple
              onChange={(event) => {
                const files = Array.from(event.currentTarget.files ?? []);
                event.currentTarget.value = "";
                void upload(files);
              }}
            />
          </label>
        </>
      )}
      {error ? <p className="error">{error}</p> : null}
    </section>
  );
}
