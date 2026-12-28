import type { ArenaChallenge } from "@hooma/contracts/arena";
import { ArenaSheet } from "../ArenaSheet";
import { shortName } from "../athlete-name";
import type { ArenaChallengeApi } from "./arena-challenge-api";
import { AgreedStage } from "./AgreedStage";
import { challengeStage, sidesOf } from "./challenge-stage";
import { InvitationStage } from "./InvitationStage";
import { OverStage } from "./OverStage";
import { ScoreStage } from "./ScoreStage";
import type { StageProps } from "./stage-parts";
import { useArenaForm } from "./use-arena-form";
import { useSendChallenge } from "./use-send-challenge";

/** One of the member's challenges: how it stands and the next step, nothing else. */
export function ChallengeSheet({
  api,
  challenge,
  onChanged,
  onClose,
}: {
  readonly api: ArenaChallengeApi;
  readonly challenge: ArenaChallenge;
  readonly onChanged: (challenge: ArenaChallenge) => void;
  readonly onClose: () => void;
}) {
  const { begin, form } = useArenaForm({ onDone: onChanged });
  const { pending, error, send } = useSendChallenge(onChanged, "Unable to update this challenge");
  const stage = challengeStage(challenge);
  const name = shortName(sidesOf(challenge).opponent);
  const stageProps: StageProps = {
    api,
    challenge,
    name,
    begin,
    busy: pending,
    act: (operation) =>
      // Refused because it moved on meanwhile: show where it is now.
      void send(operation, () => void api.get(challenge.id).then(onChanged, () => undefined)),
  };
  const titles: Partial<Record<typeof stage, string>> = {
    incoming: `${name} called you out`,
    onair: "You are live",
    over: "Result",
  };
  // The sheet is drawn above everything, so it steps aside while its form is open.
  return (
    form ?? (
      <ArenaSheet title={titles[stage] ?? `You vs ${name}`} onClose={onClose}>
        <Stage stage={stage} {...stageProps} />
        {error ? (
          <p className="arena-note" role="alert">
            {error}
          </p>
        ) : null}
      </ArenaSheet>
    )
  );
}

function Stage({
  stage,
  ...props
}: StageProps & { readonly stage: ReturnType<typeof challengeStage> }) {
  switch (stage) {
    case "incoming":
    case "sent":
      return <InvitationStage {...props} />;
    case "report":
    case "waiting":
    case "confirm":
    case "dispute":
    case "settle":
    case "settling":
      return <ScoreStage stage={stage} {...props} />;
    case "over":
    case "closed":
      return <OverStage {...props} />;
    default:
      return <AgreedStage stage={stage} {...props} />;
  }
}
