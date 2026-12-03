import type { PlaceSubmissionOrigin } from "@hooma/contracts/places";

/** Current discovery classification is derived without mutating historical provenance. */
export function pitchDirectorySource(
  submissionOrigin: PlaceSubmissionOrigin | null,
  hasActiveVerifiedOwnership: boolean,
): PlaceSubmissionOrigin | null {
  return hasActiveVerifiedOwnership ? "OWNER" : submissionOrigin;
}
