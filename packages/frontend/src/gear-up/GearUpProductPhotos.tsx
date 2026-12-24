import { useCallback, useEffect, useRef, useState } from "react";
import {
  GEAR_UP_PRODUCT_IMAGE_CONTENT_TYPES,
  GEAR_UP_PRODUCT_IMAGE_MAX_BYTES,
  type GearUpProductImage,
} from "@hooma/contracts/gear-up";
import type { createGearUpApi } from "./api";

type GearUpApi = ReturnType<typeof createGearUpApi>;

/** Owner photo management for one product; bytes and lifecycle stay in Global Media via the API. */
export function GearUpProductPhotos(props: {
  readonly api: GearUpApi;
  readonly placeId: string;
  readonly productId: string;
  readonly imageLimit: number;
  readonly onChanged: () => void;
}) {
  const { api, placeId, productId, imageLimit, onChanged } = props;
  const [images, setImages] = useState<GearUpProductImage[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [externalUrl, setExternalUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const list = await api.listManagedImages(placeId, productId);
    setImages(list);
    const delivered = await Promise.all(
      list.map(async (image) => {
        try {
          return [
            image.id,
            (await api.managedImageDelivery(placeId, productId, image.id)).contentUrl,
          ] as const;
        } catch {
          return [image.id, ""] as const;
        }
      }),
    );
    setUrls(Object.fromEntries(delivered.filter((entry) => entry[1])));
  }, [api, placeId, productId]);

  useEffect(() => {
    let active = true;
    setError("");
    void load().catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : "Unable to load photos");
    });
    return () => {
      active = false;
    };
  }, [load]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
      await load();
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Photo update failed");
    } finally {
      setBusy(false);
    }
  }

  function move(index: number, offset: -1 | 1) {
    const ids = images.map((image) => image.id);
    const target = index + offset;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    void run(() => api.reorderImages(placeId, productId, ids));
  }

  function upload(file: File | undefined) {
    if (!file) return;
    if (!(GEAR_UP_PRODUCT_IMAGE_CONTENT_TYPES as readonly string[]).includes(file.type)) {
      setError("Use a JPEG, PNG or WebP image.");
      return;
    }
    if (file.size > GEAR_UP_PRODUCT_IMAGE_MAX_BYTES) {
      setError("Image is larger than 5 MB.");
      return;
    }
    void run(() => api.uploadImage(placeId, productId, file));
  }

  const full = images.length >= imageLimit;

  return (
    <section className="gear-up-manage-photos" aria-label="Product photos">
      <div className="gear-up-manage-photos__heading">
        <strong>Photos</strong>
        <small>
          {images.length} of {imageLimit}. The first photo is the cover.
        </small>
      </div>

      {images.length ? (
        <ul className="gear-up-manage-photos__list">
          {images.map((image, index) => (
            <li key={image.id}>
              {urls[image.id] ? (
                <img src={urls[image.id]} alt={`Product photo ${index + 1}`} loading="lazy" />
              ) : (
                <span className="gear-up-manage-photos__missing" aria-hidden="true" />
              )}
              <div className="gear-up-manage-photos__actions">
                <button
                  type="button"
                  className="gear-up-text-action"
                  disabled={busy || index === 0}
                  aria-label={`Move photo ${index + 1} earlier`}
                  onClick={() => move(index, -1)}
                >
                  ←
                </button>
                <button
                  type="button"
                  className="gear-up-text-action"
                  disabled={busy || index === images.length - 1}
                  aria-label={`Move photo ${index + 1} later`}
                  onClick={() => move(index, 1)}
                >
                  →
                </button>
                <button
                  type="button"
                  className="gear-up-text-action"
                  disabled={busy}
                  aria-label={`Remove photo ${index + 1}`}
                  onClick={() => void run(() => api.deleteImage(placeId, productId, image.id))}
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No photos yet.</p>
      )}

      {full ? (
        <p className="muted">Photo limit reached. Remove a photo to add another.</p>
      ) : (
        <div className="gear-up-manage-photos__add">
          <input
            ref={fileInput}
            type="file"
            accept={GEAR_UP_PRODUCT_IMAGE_CONTENT_TYPES.join(",")}
            className="gear-up-visually-hidden"
            tabIndex={-1}
            onChange={(event) => {
              upload(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <button
            type="button"
            className="gear-up-chip"
            disabled={busy}
            onClick={() => fileInput.current?.click()}
          >
            Upload photo
          </button>
          <label className="hooma-field">
            <span>Or add an image link</span>
            <input
              type="url"
              inputMode="url"
              maxLength={4000}
              placeholder="https://…"
              value={externalUrl}
              onChange={(event) => setExternalUrl(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="gear-up-chip"
            disabled={busy || !externalUrl.trim()}
            onClick={() =>
              void run(async () => {
                await api.addExternalImage(placeId, productId, externalUrl.trim());
                setExternalUrl("");
              })
            }
          >
            Add link
          </button>
        </div>
      )}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
