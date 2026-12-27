import type { ArenaChallenge } from "@hooma/contracts/arena";
import { PlayStep } from "../../events/PlayStepFlow";
import { localDateTime } from "../../events/PlayWhenField";
import { shortName } from "../athlete-name";
import { ArenaForm, type ArenaFormProps } from "./ArenaForm";
import { agreedText } from "./arena-challenge-text";
import { sidesOf } from "./challenge-stage";
import { PlaceField, readMeeting, StartTimeField, TIME_PASSED } from "./meeting";
import { useSendChallenge } from "./use-send-challenge";

/** Another time for a challenge you received, or the live time that settles one. */
export function MeetingForm({
  challenge,
  settle,
  onClose,
  onDone,
}: ArenaFormProps & { readonly challenge: ArenaChallenge; readonly settle: boolean }) {
  const { api, pending, error, setError, send } = useSendChallenge(
    onDone,
    settle ? "Unable to send this time" : "Unable to send this suggestion",
  );
  const name = shortName(sidesOf(challenge).opponent);
  const live = settle || challenge.decidedBy === "CROWD";
  const before = settle ? null : challenge.startsAt;

  function submit(data: FormData) {
    const meeting = readMeeting(data);
    if (!meeting) return setError(TIME_PASSED);
    const { startsAt } = meeting;
    void send(() =>
      settle && startsAt ? api.settle(challenge.id, startsAt) : api.counter(challenge.id, meeting),
    );
  }

  const title = settle ? "When do you go live?" : "When suits you?";
  return (
    <ArenaForm
      label={title}
      publish={settle ? `Send to ${name}` : "Send suggestion"}
      pending={pending}
      alert={error}
      describe={() => [agreedText(challenge)]}
      onClose={onClose}
      onSubmit={submit}
    >
      <PlayStep id="when" title={title}>
        <StartTimeField optional={!live} start={before ? localDateTime(new Date(before)) : ""} />
        {live ? null : <PlaceField place={challenge.place ?? ""} />}
        <p className="play-hint">
          {settle
            ? `${name} has to agree to the time. If one of you doesn't go live, the other wins.`
            : `${name} then accepts or declines it.`}
        </p>
      </PlayStep>
    </ArenaForm>
  );
}
