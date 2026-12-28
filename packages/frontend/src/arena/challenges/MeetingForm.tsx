import type { ArenaChallenge } from "@hooma/contracts/arena";
import { PlayStep } from "../../events/PlayStepFlow";
import { localDateTime } from "../../events/PlayWhenField";
import { shortName } from "../athlete-name";
import { ArenaForm, type ArenaFormProps } from "./ArenaForm";
import { agreedText } from "./arena-challenge-text";
import { sidesOf } from "./challenge-stage";
import { PlaceField, readMeeting, StartTimeField, TIME_PASSED } from "./meeting";
import { useSendChallenge } from "./use-send-challenge";

/** Another time: for an invitation, for an agreed challenge, or to settle a score live. */
export function MeetingForm({
  challenge,
  purpose,
  onClose,
  onDone,
}: ArenaFormProps & {
  readonly challenge: ArenaChallenge;
  readonly purpose: "COUNTER" | "MOVE" | "SETTLE";
}) {
  const settle = purpose === "SETTLE";
  const counter = purpose === "COUNTER";
  const { api, pending, error, setError, send } = useSendChallenge(
    onDone,
    counter ? "Unable to send this suggestion" : "Unable to send this time",
  );
  const name = shortName(sidesOf(challenge).opponent);
  const live = settle || challenge.decidedBy === "CROWD";

  function submit(data: FormData) {
    const meeting = readMeeting(data);
    if (!meeting) return setError(TIME_PASSED);
    const { startsAt } = meeting;
    void send(() => {
      if (counter) return api.counter(challenge.id, meeting);
      return settle ? api.settle(challenge.id, startsAt) : api.move(challenge.id, startsAt);
    });
  }

  const title = settle ? "When do you go live?" : counter ? "When suits you?" : "New time";
  return (
    <ArenaForm
      label={title}
      publish={counter ? "Send suggestion" : `Send to ${name}`}
      pending={pending}
      alert={error}
      describe={() => [agreedText(challenge)]}
      onClose={onClose}
      onSubmit={submit}
    >
      <PlayStep id="when" title={title}>
        <StartTimeField start={settle ? "" : localDateTime(new Date(challenge.startsAt))} />
        {counter && !live ? <PlaceField place={challenge.place ?? ""} /> : null}
        <p className="play-hint">
          {settle
            ? `${name} has to agree to the time. If one of you doesn't go live, the other wins.`
            : counter
              ? `${name} then accepts or declines it.`
              : `The time changes only if ${name} agrees.`}
        </p>
      </PlayStep>
    </ArenaForm>
  );
}
