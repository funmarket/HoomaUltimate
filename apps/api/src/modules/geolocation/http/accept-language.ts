import { locationLanguageTagSchema } from "@hooma/contracts/geolocation";

/**
 * Display languages from the standard Accept-Language header, best quality first. It selects result
 * wording only: nothing is stored, and nothing about the user is sent beyond what the browser already sends
 * HOOMA. Invalid tags are ignored; the provider bounds the list.
 */
const maxHeaderLength = 256;
const maxHeaderEntries = 12;

export function acceptedLanguages(header: string | undefined): readonly string[] {
  if (!header) return [];
  // Bound the work a hostile header can cause before any parsing.
  return header
    .slice(0, maxHeaderLength)
    .split(",")
    .slice(0, maxHeaderEntries)
    .map((part, index) => {
      const [tag = "", ...parameters] = part.trim().split(";");
      const quality = parameters
        .map((value) => /^\s*q=([0-9.]+)\s*$/.exec(value)?.[1])
        .find(Boolean);
      const [primary = "", ...rest] = tag.trim().split("-");
      return {
        tag: [primary.toLowerCase(), ...rest].join("-"),
        quality: quality === undefined ? 1 : Number(quality),
        index,
      };
    })
    .filter(
      (entry) =>
        entry.quality > 0 &&
        entry.tag !== "*" &&
        locationLanguageTagSchema.safeParse(entry.tag).success,
    )
    .sort((a, b) => b.quality - a.quality || a.index - b.index)
    .map((entry) => entry.tag);
}
