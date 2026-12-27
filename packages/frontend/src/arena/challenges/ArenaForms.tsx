import { GoLiveForm } from "../live/GoLiveForm";
import type { ArenaFormProps, ArenaFormStart } from "./ArenaForm";
import { ChallengeForm } from "./ChallengeForm";
import { MeetingForm } from "./MeetingForm";
import { ScoreForm } from "./ScoreForm";

/** The form a challenge asks for now. */
export function ArenaForms({
  start,
  ...props
}: ArenaFormProps & { readonly start: ArenaFormStart }) {
  switch (start.kind) {
    case "CHALLENGE":
      return <ChallengeForm start={start} {...props} />;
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
