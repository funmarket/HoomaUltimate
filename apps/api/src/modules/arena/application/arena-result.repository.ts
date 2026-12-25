import type { ArenaChallengeRuleSet, ArenaDisputeResolution } from "@hooma/contracts/arena";
import type { ArenaChallengeRecord } from "./arena-challenge.repository.js";

export type ArenaResultReport = {
  challengeId: string;
  actorUserId: string;
  challengerScore: number;
  challengedScore: number;
  proofObjectKey: string;
  proofContentType: string;
  now: Date;
};

export type ArenaDisputeRecord = {
  challengeId: string;
  ruleSet: ArenaChallengeRuleSet;
  amount: number | null;
  challengerUserId: string;
  challengedUserId: string;
  reports: Array<{
    revision: number;
    submittedByUserId: string;
    challengerScore: number;
    challengedScore: number;
    proofObjectKey: string | null;
  }>;
};

export interface ArenaResultRepository {
  /** Null when this athlete cannot report on this challenge now. */
  report(input: ArenaResultReport): Promise<ArenaChallengeRecord | null>;
  listDisputes(): Promise<ArenaDisputeRecord[]>;
  findProof(challengeId: string, revision: number): Promise<string | null>;
  /** False when the challenge is no longer disputed or has no such report. */
  resolveDispute(input: {
    challengeId: string;
    adminUserId: string;
    resolution: ArenaDisputeResolution;
    now: Date;
  }): Promise<boolean>;
}
