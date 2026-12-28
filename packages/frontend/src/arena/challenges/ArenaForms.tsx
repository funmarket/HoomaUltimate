import type { ArenaOpenChallenge } from "@hooma/contracts/arena-open";
import { GoLiveForm } from "../live/GoLiveForm";
import type { ArenaFormProps, ArenaFormStart } from "./ArenaForm";
import { ChallengeForm } from "./ChallengeForm";
import { MeetingForm } from "./MeetingForm";
import { ScoreForm } from "./ScoreForm";

/** The form a challenge asks for now. */
export function ArenaForms({
  start,
  onPosted,
  ...props
}: ArenaFormProps & {
  readonly start: ArenaFormStart;
  readonly onPosted: (post: ArenaOpenChallenge) => void;
}) {
  switch (start.kind) {
    case "CHALLENGE":
      return <ChallengeForm start={start} onPosted={onPosted} {...props} />;
    case "SCORE":
      return <ScoreForm challenge={start.challenge} {...props} />;
    case "LIVE":
      return <GoLiveForm challenge={start.challenge} {...props} />;
    default:
      return (
        <MeetingForm challenge={start.challenge} settle={start.kind === "SETTLE"} {...props} />
      );
  }
}
