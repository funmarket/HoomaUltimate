import type { AthletesSport } from "@hooma/contracts/athletes";
import type { Prisma } from "@hooma/database";
import type { ArenaChallengeRecord } from "../application/arena-challenge.repository.js";

const enrollment = {
  select: {
    arenaEnrollment: { select: { nickname: true, withdrawnAt: true, shownAt: true } },
  },
} as const;

/** What every reader of a challenge needs, and how a row becomes a record. */
export const challengeInclude = {
  challenger: enrollment,
  challenged: enrollment,
  resultProposals: { orderBy: { revision: "asc" as const } },
  streams: { select: { userId: true, liveAt: true, finishedAt: true } },
} as const;

type ChallengeRow = Prisma.ArenaChallengeGetPayload<{ include: typeof challengeInclude }>;

function currentNickname(enrollment: { nickname: string | null; withdrawnAt: Date | null } | null) {
  return enrollment && !enrollment.withdrawnAt ? enrollment.nickname : null;
}

function isEnrolled(enrollment: { withdrawnAt: Date | null } | null) {
  return Boolean(enrollment && !enrollment.withdrawnAt);
}

export function mapChallenge(row: ChallengeRow): ArenaChallengeRecord {
  return {
    id: row.id,
    sport: row.sport as AthletesSport,
    ruleSet: row.ruleSet,
    amount: row.amount,
    title: row.title,
    winRule: row.winRule,
    rules: row.rules,
    startsAt: row.startsAt,
    place: row.place,
    challengerUserId: row.challengerUserId,
    challengedUserId: row.challengedUserId,
    status: row.status,
    visibility: row.visibility,
    decidedBy: row.decidedBy,
    challengerNickname: currentNickname(row.challenger.arenaEnrollment),
    challengedNickname: currentNickname(row.challenged.arenaEnrollment),
    challengerEnrolled: isEnrolled(row.challenger.arenaEnrollment),
    challengedEnrolled: isEnrolled(row.challenged.arenaEnrollment),
    // Leaving Arena clears it.
    challengerCardOpen: Boolean(row.challenger.arenaEnrollment?.shownAt),
    challengedCardOpen: Boolean(row.challenged.arenaEnrollment?.shownAt),
    expiresAt: row.expiresAt,
    respondedAt: row.respondedAt,
    cancelledAt: row.cancelledAt,
    resultDueAt: row.resultDueAt,
    settle:
      row.settleAt && row.settleByUserId
        ? { startsAt: row.settleAt, proposedByUserId: row.settleByUserId }
        : null,
    streams: row.streams,
    winnerUserId: row.winnerUserId,
    tally:
      row.challengerVotes !== null && row.challengedVotes !== null
        ? { challenger: row.challengerVotes, challenged: row.challengedVotes }
        : null,
    resolution: row.resolution,
    createdAt: row.createdAt,
    resultProposals: row.resultProposals.map((proposal) => ({
      id: proposal.id,
      revision: proposal.revision,
      submittedByUserId: proposal.submittedByUserId,
      challengerScore: proposal.challengerScore,
      challengedScore: proposal.challengedScore,
      status: proposal.status,
      createdAt: proposal.createdAt,
    })),
  };
}
