import { useMemo, useState, type FormEvent } from "react";
import { ChevronDown, ChevronUp, ImagePlus, Link2, RefreshCw, Trash2, X } from "lucide-react";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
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
      setError(protectedError(reason, `Unable to update ${subject} photos`));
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

  async function upload(file: File | null) {
    if (!file || atLimit) return;
    await run(() => api.uploadImage(place.id, file));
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
    <section className="pitch-photo-manager" aria-label={`${subject} photos`}>
      <p className="muted">Up to {maxImages} photos. The first photo is the cover.</p>
      <div className="pitch-photo-manager__list">
        {place.images.map((image, index) => (
          <article key={image.id}>
            <img src={image.imageUrl} alt={`${place.name} photo ${index + 1}`} />
            <div className="pitch-photo-manager__tools">
              <button
                type="button"
                aria-label="Move up"
                disabled={busy || index === 0}
                onClick={() => void move(index, -1)}
              >
                <ChevronUp size={22} />
              </button>
              <button
                type="button"
                aria-label="Move down"
                disabled={busy || index === place.images.length - 1}
                onClick={() => void move(index, 1)}
              >
                <ChevronDown size={22} />
              </button>
              <button
                type="button"
                aria-label={replacingId === image.id ? "Cancel replacement" : "Replace"}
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
                aria-label="Remove"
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
                    aria-label="Replacement image URL"
                    value={replacementUrl}
                    disabled={busy}
                    placeholder="https://…"
                    onChange={(event) => setReplacementUrl(event.target.value)}
                  />
                  <button
                    type="submit"
                    aria-label="Replace from URL"
                    disabled={busy || !replacementUrl.trim()}
                  >
                    <Link2 size={20} />
                  </button>
                </form>
                <label className="pitch-photo-manager__upload">
                  <ImagePlus size={20} aria-hidden="true" />
                  Choose a replacement photo
                  <input
                    type="file"
                    aria-label="Replacement upload"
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
        <p className="muted">Photo limit reached.</p>
      ) : (
        <>
          <form className="pitch-photo-manager__link" onSubmit={(event) => void addExternal(event)}>
            <input
              type="url"
              aria-label="Image URL"
              value={externalUrl}
              disabled={busy}
              placeholder="Paste an image link"
              onChange={(event) => setExternalUrl(event.target.value)}
            />
            <button type="submit" aria-label="Add image URL" disabled={busy || !externalUrl.trim()}>
              <Link2 size={20} />
            </button>
          </form>
          <label className="pitch-photo-manager__upload pitch-photo-manager__upload--primary">
            <ImagePlus size={20} aria-hidden="true" />
            Add photo
            <input
              type="file"
              aria-label="Upload photo"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={(event) => void upload(event.currentTarget.files?.[0] ?? null)}
            />
          </label>
        </>
      )}
      {error ? <p className="error">{error}</p> : null}
    </section>
  );
}
