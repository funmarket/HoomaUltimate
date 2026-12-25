import type { ArenaChallenge } from "@hooma/contracts/arena";
import type { ArenaChallengeApi } from "./arena-challenge-api";
import type { ArenaFormStart } from "./ArenaForm";

export type OwnChallenge = {
  readonly api: ArenaChallengeApi;
  readonly challenge: ArenaChallenge;
  readonly busy: boolean;
  /** Changes the challenge at HOOMA, then shows it with what happened. */
  readonly perform: (operation: () => Promise<ArenaChallenge>, success: string) => void;
  readonly begin: (start: ArenaFormStart) => void;
};

/** Both still do the sport; without that nothing more can happen to a challenge. */
export const bothTakePart = ({ challenger, challenged }: ArenaChallenge) =>
  challenger.enrolled && challenged.enrolled;
