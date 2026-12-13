import type { GamerMatchSide } from "@hooma/contracts/gamers";

export const GAMER_MATCH_PROOF_KEY_PREFIX = "gamer-match-proofs";

/**
 * Each submission attempt writes its proof to a fresh key, so no write can replace evidence that
 * another submission has accepted. The evidence id is generated per attempt by the caller.
 */
export function gamerMatchProofObjectKey(input: {
  readonly matchId: string;
  readonly side: GamerMatchSide;
  readonly evidenceId: string;
}): string {
  return `${GAMER_MATCH_PROOF_KEY_PREFIX}/${input.matchId}/${input.side.toLowerCase()}/${input.evidenceId}`;
}

/** True when the key belongs to this match's proof namespace (current or legacy layout). */
export function isGamerMatchProofObjectKey(matchId: string, objectKey: string): boolean {
  return (
    objectKey.startsWith(`${GAMER_MATCH_PROOF_KEY_PREFIX}/${matchId}/`) && !objectKey.includes("..")
  );
}
