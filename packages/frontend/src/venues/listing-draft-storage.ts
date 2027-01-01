import type { VenueListingInput, VenuePlace } from "@hooma/contracts/venues";
import type { VenuePlaceAnswers } from "../places/use-venue-place-questions";

/** An unpublished Add Venue flow, kept for this tab so a reload does not lose the answers. */
export type SavedListingDraft = {
  readonly draft: VenueListingInput;
  readonly placeMode: "existing" | "independent" | "new" | undefined;
  readonly chosenPlace: VenuePlace | undefined;
  readonly step: string;
  readonly creationKey: string;
  readonly place: VenuePlaceAnswers;
};

const VERSION = 1;
const storageKey = (account: string) => `hooma.venue-draft.${account}`;

export function readListingDraft(account: string): SavedListingDraft | undefined {
  try {
    const stored = window.sessionStorage.getItem(storageKey(account));
    if (!stored) return undefined;
    const { version, ...saved } = JSON.parse(stored) as SavedListingDraft & { version: number };
    return version === VERSION && Array.isArray(saved.draft?.resources) ? saved : undefined;
  } catch {
    return undefined;
  }
}

export function writeListingDraft(account: string, saved: SavedListingDraft) {
  try {
    window.sessionStorage.setItem(
      storageKey(account),
      JSON.stringify({ version: VERSION, ...saved }),
    );
  } catch {
    // Private browsing or a full store: the flow still works, it just is not restored.
  }
}

export function clearListingDraft(account: string) {
  try {
    window.sessionStorage.removeItem(storageKey(account));
  } catch {
    // Nothing was stored.
  }
}
