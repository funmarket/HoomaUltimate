import type { ArenaChallengeStatus } from "@hooma/contracts/arena";
import { agreedText, resultText } from "./arena-challenge-text";
import { ChallengeActions } from "./ChallengeActions";
import { ChallengeDetail } from "./ChallengeDetail";
import type { OwnChallenge } from "./own-challenge";
import { VersusCard } from "./VersusCard";

const statusLabels: Record<ArenaChallengeStatus, string> = {
  PENDING: "Awaiting acceptance",
  ACCEPTED: "Accepted",
  DECLINED: "Declined",
  CANCELLED: "Cancelled",
  EXPIRED: "Expired",
  RESULT_PENDING: "Waiting for both results",
  COMPLETED: "Confirmed result",
  DISPUTED: "Disputed · waiting for an admin",
};

/** One of the member's own challenges: the two athletes, what can be done now, and the details. */
export function ChallengeCard({
  open,
  onToggle,
  ...own
}: OwnChallenge & { readonly open: boolean; readonly onToggle: () => void }) {
  const { challenge } = own;
  return (
    <div data-challenge={challenge.id}>
      <VersusCard
        agreed={agreedText(challenge)}
        status={statusLabels[challenge.status]}
        challenger={challenge.challenger}
        challenged={challenge.challenged}
        result={resultText(challenge)}
      >
        <ChallengeActions {...own} open={open} onToggle={onToggle} />
        {open ? <ChallengeDetail {...own} /> : null}
      </VersusCard>
    </div>
  );
}
