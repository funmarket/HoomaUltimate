import { useMemo, useState, type FormEvent } from "react";
import type { ArenaEnrollment } from "@hooma/contracts/arena";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { sports as choices } from "../athletes/sports";
import { useHoomaFrontend } from "../context";
import { PlayFlowDialog } from "../events/PlayFlowDialog";
import { PlayStep, PlayStepFlow } from "../events/PlayStepFlow";
import { createArenaEnrollmentApi } from "./arena-enrollment-api";
import { Over16Check } from "./Over16Check";
import "./arena-form.css";

/** Which sports an athlete does: tap them, then save. */
export function ArenaSportsForm({
  enrollment,
  onClose,
  onSaved,
}: {
  readonly enrollment: ArenaEnrollment;
  readonly onClose: () => void;
  readonly onSaved: (enrollment: ArenaEnrollment) => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createArenaEnrollmentApi(transport), [transport]);
  const [sports, setSports] = useState<readonly AthletesSport[]>(enrollment.sports);
  const [nickname, setNickname] = useState(enrollment.nickname ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      onSaved(
        await api.save({
          privateConsent: true,
          over16: true,
          nickname: nickname.trim() || null,
          sports: [...sports],
        }),
      );
    } catch (reason) {
      setError(protectedError(reason, "Unable to save your sports"));
      setPending(false);
    }
  }

  return (
    <PlayFlowDialog open label="My sports" onClose={onClose}>
      <form className="arena-form" onSubmit={(event) => void save(event)}>
        <PlayStepFlow
          overlay
          onExit={onClose}
          alert={error || null}
          publish={{ label: pending ? "Saving…" : "Agree and save", pending }}
        >
          <PlayStep id="sports" title="What do you do?">
            <div className="arena-form__sports">
              {choices.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  className="play-option"
                  aria-pressed={sports.includes(value)}
                  onClick={() =>
                    setSports((current) =>
                      current.includes(value)
                        ? current.filter((sport) => sport !== value)
                        : [...current, value],
                    )
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              className="play-hidden"
              tabIndex={-1}
              aria-hidden="true"
              required
              value={sports.length || ""}
              onChange={() => undefined}
            />
            <label className="play-field">
              <span>
                Arena nickname <small>(optional)</small>
              </span>
              <input
                className="play-input"
                autoComplete="nickname"
                maxLength={100}
                value={nickname}
                onChange={(event) => setNickname(event.target.value)}
              />
            </label>
            <p className="play-hint">
              By saving you agree that HOOMA keeps this privately. Someone you challenge, or who
              challenges you, sees your nickname and that you both do the sport. Others see it only
              if you switch on “Show me in Arena”.
            </p>
            <Over16Check />
          </PlayStep>
        </PlayStepFlow>
      </form>
    </PlayFlowDialog>
  );
}
