import { useMemo, useRef, useState } from "react";
import type { PlaceSuggestionResult, PlaceUpdateInput } from "@hooma/contracts/places";
import { useHoomaFrontend } from "../context";
import { venueError, VenueFeedbackError } from "../venues/venue-presentation";
import { useVenuesText } from "../venues/use-venues-text";
import { createPlacesApi } from "./api";
import { detectedVenueLocation } from "./venue-timezone";
import type { VenuePlaceSubmission } from "./use-venue-place-questions";
import type { VenuePlacePhoto } from "./VenuePlacePhotosStep";

function placeDetails(input: VenuePlaceSubmission): PlaceUpdateInput {
  const { name, address, city, countryCode, houma, latitude, longitude, phone, email } = input;
  const { websiteUrl } = input;
  return {
    name,
    address,
    city,
    countryCode,
    houma,
    latitude,
    longitude,
    phone,
    email,
    websiteUrl,
  };
}

/** One canonical Place submission, with the same resumable gallery for standalone and listing flows. */
export function useVenuePlaceWriter() {
  const { transport } = useHoomaFrontend();
  const { t } = useVenuesText();
  const api = useMemo(() => createPlacesApi(transport), [transport]);
  const saved = useRef<PlaceSuggestionResult | undefined>(undefined);
  const savedDetails = useRef("");
  const [result, setResult] = useState<PlaceSuggestionResult>();
  const [mediaPending, setMediaPending] = useState(false);
  // The answers as they stand now, and the stored image behind each photo already sent.
  const gallery = useRef<readonly VenuePlacePhoto[]>([]);
  const imageIds = useRef(new Map<string, string>());

  async function completeGallery(): Promise<PlaceSuggestionResult> {
    const place = saved.current;
    if (!place) throw new Error(t("saveError"));
    if (place.outcome === "EXISTING") return place;
    const wanted = new Set(gallery.current.map((photo) => photo.id));
    for (const [photoId, imageId] of imageIds.current) {
      if (wanted.has(photoId)) continue;
      await api.deleteImage(place.place.id, imageId);
      imageIds.current.delete(photoId);
    }
    const failures: string[] = [];
    for (const [index, photo] of gallery.current.entries()) {
      if (imageIds.current.has(photo.id)) continue;
      try {
        const image =
          photo.kind === "file"
            ? await api.uploadImage(place.place.id, photo.file)
            : await api.addExternalImage(place.place.id, { url: photo.url });
        imageIds.current.set(photo.id, image.id);
      } catch (reason) {
        const label =
          photo.kind === "file" ? photo.file.name : t("placePhotoLink", { number: index + 1 });
        failures.push(`${label}: ${venueError(reason, t, "saveError")}`);
      }
    }
    if (failures.length) throw new VenueFeedbackError(`${t("photoError")} ${failures.join(" ")}`);
    await api.reorderImages(place.place.id, {
      imageIds: gallery.current.map((photo) => imageIds.current.get(photo.id)!),
    });
    setMediaPending(false);
    return place;
  }

  async function submit(input: VenuePlaceSubmission): Promise<PlaceSuggestionResult> {
    gallery.current = input.gallery;
    const details = JSON.stringify(placeDetails(input));
    if (saved.current) {
      // Answers corrected after a failed photo upload reach the Place already saved.
      if (saved.current.outcome === "CREATED" && details !== savedDetails.current) {
        await api.update(saved.current.place.id, placeDetails(input));
        savedDetails.current = details;
      }
      return completeGallery();
    }
    const {
      gallery: photos,
      imageFiles: _imageFiles,
      venueLocation: confirmedLocation,
      ...metadata
    } = input;
    void _imageFiles;
    const venueLocation = confirmedLocation ?? detectedVenueLocation(metadata.countryCode);
    const created = await api.suggest({
      ...metadata,
      submissionOrigin: "OWNER",
      intent: "VENUES",
      ...(venueLocation ? { venueLocation } : {}),
    });
    saved.current = created;
    savedDetails.current = details;
    setResult(created);
    if (created.outcome === "EXISTING") return created;
    setMediaPending(true);
    // The links were stored with the Place, in the order they were sent.
    photos
      .filter((photo) => photo.kind === "link")
      .forEach((photo, index) => {
        const image = created.place.images[index];
        if (image) imageIds.current.set(photo.id, image.id);
      });
    return completeGallery();
  }

  return { result, mediaPending, submit, retry: completeGallery };
}
