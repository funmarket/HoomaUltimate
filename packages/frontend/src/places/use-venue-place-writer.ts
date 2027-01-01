import { useMemo, useRef, useState } from "react";
import type { PlaceSuggestionResult } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { useVenuesText } from "../venues/use-venues-text";
import { createPlacesApi } from "./api";
import { detectedVenueLocation } from "./venue-timezone";
import type { VenuePlaceSubmission } from "./use-venue-place-questions";

/** One canonical Place submission, with the same resumable gallery for standalone and listing flows. */
export function useVenuePlaceWriter() {
  const { transport } = useHoomaFrontend();
  const { t } = useVenuesText();
  const api = useMemo(() => createPlacesApi(transport), [transport]);
  const saved = useRef<PlaceSuggestionResult | undefined>(undefined);
  const [result, setResult] = useState<PlaceSuggestionResult>();
  const [mediaPending, setMediaPending] = useState(false);
  const mediaComplete = useRef(false);
  const imageIds = useRef(new Map<number, string>());
  const queue = useRef<{ index: number; file: File }[]>([]);

  async function completeGallery(): Promise<PlaceSuggestionResult> {
    const place = saved.current;
    if (!place) throw new Error(t("saveError"));
    if (place.outcome === "EXISTING" || mediaComplete.current) return place;
    const failed: typeof queue.current = [];
    for (const entry of queue.current) {
      try {
        const image = await api.uploadImage(place.place.id, entry.file);
        imageIds.current.set(entry.index, image.id);
      } catch {
        failed.push(entry);
      }
    }
    queue.current = failed;
    if (failed.length) throw new Error(t("photoError"));
    await api.reorderImages(place.place.id, {
      imageIds: [...imageIds.current].sort(([a], [b]) => a - b).map(([, id]) => id),
    });
    mediaComplete.current = true;
    setMediaPending(false);
    return place;
  }

  async function submit(input: VenuePlaceSubmission): Promise<PlaceSuggestionResult> {
    if (saved.current) return completeGallery();
    const { gallery, imageFiles: _imageFiles, ...metadata } = input;
    void _imageFiles;
    const venueLocation = detectedVenueLocation(metadata.countryCode);
    const created = await api.suggest({
      ...metadata,
      submissionOrigin: "OWNER",
      intent: "VENUES",
      ...(venueLocation ? { venueLocation } : {}),
    });
    saved.current = created;
    setResult(created);
    if (created.outcome === "EXISTING") return created;
    setMediaPending(true);
    let linkIndex = 0;
    for (const [index, photo] of gallery.entries()) {
      if (photo.kind === "file") queue.current.push({ index, file: photo.file });
      else {
        const image = created.place.images[linkIndex++];
        if (!image) throw new Error(t("photoError"));
        imageIds.current.set(index, image.id);
      }
    }
    return completeGallery();
  }

  return { result, mediaPending, submit, retry: completeGallery };
}
