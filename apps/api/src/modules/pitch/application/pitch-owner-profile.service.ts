import type { PitchOwnerProfile } from "@hooma/contracts/pitch";

interface OwnedPitchesReader {
  listApprovedPitches(userId: string, after?: string): Promise<PitchOwnerProfile>;
}
interface PitchProfileVisibility {
  forUsername(
    username: string,
  ): Promise<{ readonly userId: string; readonly showOwnership: boolean } | null>;
}

/** Presentation only: Places retains venue data, ownership, and capability authorization. */
export class PitchOwnerProfileService {
  constructor(
    private readonly places: OwnedPitchesReader,
    private readonly visibility: PitchProfileVisibility,
  ) {}

  mine(userId: string, after?: string) {
    return this.places.listApprovedPitches(userId, after);
  }

  async publicProfile(username: string, after?: string): Promise<PitchOwnerProfile> {
    const visibility = await this.visibility.forUsername(username.trim().toLowerCase());
    if (!visibility?.showOwnership) return { places: [], nextCursor: null };
    return this.places.listApprovedPitches(visibility.userId, after);
  }
}
