/**
 * The card says "Verified Driver" only when all three are true: the finished card may be shown,
 * HOOMA approved the driver's face and a picture of the car, and the driver confirmed the number.
 */
export function isVerifiedDriver(card: {
  readonly displayPolicyAccepted: boolean;
  readonly displayPhotos: readonly { readonly slot: string }[];
  readonly phoneConfirmed: boolean;
}): boolean {
  const slots = card.displayPhotos.map(({ slot }) => slot);
  return (
    card.displayPolicyAccepted &&
    card.phoneConfirmed &&
    slots.includes("FACE") &&
    slots.some((slot) => slot !== "FACE")
  );
}
