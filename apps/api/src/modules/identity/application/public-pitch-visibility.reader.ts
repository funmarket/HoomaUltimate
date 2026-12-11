export interface PublicPitchVisibilityReader {
  forUsername(
    username: string,
  ): Promise<{ readonly userId: string; readonly showOwnership: boolean } | null>;
}
