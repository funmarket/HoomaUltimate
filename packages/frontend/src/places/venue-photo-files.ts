import { PLACE_IMAGE_MAX_BYTES, PLACE_IMAGE_CONTENT_TYPES } from "@hooma/contracts/places";
import type { VenuesText } from "../venues/use-venues-text";
const imageTypes = new Set<string>(PLACE_IMAGE_CONTENT_TYPES);

/** A single picker can select multiple photos. Keep valid files and explain each rejection. */
export function selectVenuePhotoFiles(
  files: readonly File[],
  existing: number,
  maximum: number,
  t: VenuesText,
) {
  const selected: File[] = [];
  const errors: string[] = [];
  for (const file of files) {
    const issue = !imageTypes.has(file.type)
      ? t("photoFormatError")
      : file.size === 0
        ? t("photoEmptyError")
        : file.size > PLACE_IMAGE_MAX_BYTES
          ? t("photoSizeError")
          : existing + selected.length >= maximum
            ? t("placePhotoLimit", { count: maximum })
            : "";
    if (issue) errors.push(`${file.name}: ${issue}`);
    else selected.push(file);
  }
  return { selected, errors };
}
