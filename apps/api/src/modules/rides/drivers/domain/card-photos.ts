import { RIDE_DRIVER_DISPLAY_SLOTS, type RideDriverDisplaySlot } from "@hooma/contracts/rides";

/** The selfie and front photo taken at registration are on the card as they are. */
const SHOWN_AS_TAKEN: ReadonlySet<string> = new Set(["FACE", "FRONT"]);

type RegisteredPhoto = {
  readonly slot: string;
  readonly mediaId: string;
  readonly display: { readonly mediaId: string } | null;
};

export function driverCardPhotos(photos: readonly RegisteredPhoto[]) {
  return photos.flatMap((photo) => {
    if (!RIDE_DRIVER_DISPLAY_SLOTS.includes(photo.slot as RideDriverDisplaySlot)) return [];
    const mediaId =
      photo.display?.mediaId ?? (SHOWN_AS_TAKEN.has(photo.slot) ? photo.mediaId : null);
    if (!mediaId) return [];
    return [
      { slot: photo.slot as RideDriverDisplaySlot, mediaId, approved: photo.display !== null },
    ];
  });
}
