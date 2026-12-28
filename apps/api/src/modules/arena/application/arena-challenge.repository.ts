import type { AthletesSport } from "@hooma/contracts/athletes";
import type {
  ArenaChallengeRuleSet,
  ArenaChallengeStatus,
  ArenaChallengeVisibility,
  ArenaDecider,
  ArenaResultProposalStatus,
  ArenaResultResolution,
  ArenaRivalrySummary,
} from "@hooma/contracts/arena";
import type { ArenaTally } from "@hooma/contracts/arena-vote";

export type ArenaChallengeProposalRecord = {
  id: string;
  revision: number;
  submittedByUserId: string;
  challengerScore: number;
  challengedScore: number;
  status: ArenaResultProposalStatus;
  createdAt: Date;
};

export type ArenaChallengeRecord = {
  id: string;
  sport: AthletesSport;
  ruleSet: ArenaChallengeRuleSet;
  amount: number | null;
  title: string | null;
  winRule: string | null;
  rules: string[];
  startsAt: Date | null;
  place: string | null;
  challengerUserId: string;
  challengedUserId: string;
  status: ArenaChallengeStatus;
  visibility: ArenaChallengeVisibility;
  decidedBy: ArenaDecider;
  challengerNickname: string | null;
  challengedNickname: string | null;
  challengerEnrolled: boolean;
  challengedEnrolled: boolean;
  challengerCardOpen: boolean;
  challengedCardOpen: boolean;
  expiresAt: Date;
  respondedAt: Date | null;
  cancelledAt: Date | null;
  resultDueAt: Date | null;
  settle: { startsAt: Date; proposedByUserId: string } | null;
  streams: { userId: string; liveAt: Date | null; finishedAt: Date | null }[];
  winnerUserId: string | null;
  tally: ArenaTally | null;
  resolution: ArenaResultResolution | null;
  createdAt: Date;
  resultProposals: ArenaChallengeProposalRecord[];
};

export type ArenaChallengePageRecord = {
  items: ArenaChallengeRecord[];
  nextCursor: string | null;
};

export interface ArenaChallengeRepository {
  /** "SPORT_MISSING": the challenger has not joined Arena. Null covers every other reason. */
  createPending(input: {
    challengerUserId: string;
    challengedUserId: string;
    sport: AthletesSport;
    ruleSet: ArenaChallengeRuleSet;
    amount: number | null;
    title: string | null;
    winRule: string | null;
    rules: string[];
    visibility: ArenaChallengeVisibility;
    decidedBy: ArenaDecider;
    startsAt: Date | null;
    place: string | null;
    now: Date;
    expiresAt: Date;
  }): Promise<ArenaChallengeRecord | "SPORT_MISSING" | null>;
  /** The invited athlete closes the invitation and sends it back with another time or place. */
  counterPending(input: {
    challengeId: string;
    actorUserId: string;
    startsAt: Date | null;
    place: string | null;
    now: Date;
    expiresAt: Date;
  }): Promise<ArenaChallengeRecord | null>;
  listForUser(
    userId: string,
    cursor: string | undefined,
    now: Date,
  ): Promise<ArenaChallengePageRecord>;
  listHomeChallenges(userId: string, now: Date): Promise<ArenaChallengeRecord[]>;
  getForUser(challengeId: string, userId: string, now: Date): Promise<ArenaChallengeRecord | null>;
  /** Every decided meeting of the pair, and the best scores in this same challenge. */
  getRivalrySummary(
    challengeId: string,
    userId: string,
    lowerWins: boolean,
  ): Promise<ArenaRivalrySummary>;
  transitionPending(input: {
    challengeId: string;
    actorUserId: string;
    action: "ACCEPT" | "DECLINE" | "CANCEL";
    /** Read when accepting: the challenge stays public only when this is PUBLIC too. */
    visibility: ArenaChallengeVisibility;
    now: Date;
  }): Promise<ArenaChallengeRecord | null>;
  /**
   * One report per member of a public challenge its athletes named; enough of them take it off
   * the public pages. False when it is not one, or the member plays in it.
   */
  report(challengeId: string, reporterUserId: string, now: Date): Promise<boolean>;
  /** One way, by either athlete, but not while the crowd is still to decide it. */
  makePrivate(challengeId: string, actorUserId: string): Promise<ArenaChallengeRecord | null>;
}
