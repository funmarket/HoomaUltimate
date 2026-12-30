import type {
  TeamGameUnofficialCommand,
  TeamGameUnofficialState,
} from "@hooma/contracts/team-games";
import { useState, type FormEvent } from "react";
import { PlayStepper } from "../events/PlayStepper";
import { useTeamsFailure, useTeamsText } from "./use-teams-text";

export function TeamGameUnofficialControl({
  result,
  home,
  away,
  save,
}: {
  readonly result: TeamGameUnofficialState;
  readonly home: string;
  readonly away: string;
  readonly save: (input: TeamGameUnofficialCommand) => Promise<void>;
}) {
  const t = useTeamsText();
  const failure = useTeamsFailure();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(input: TeamGameUnofficialCommand) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await save(input);
      setEditing(false);
    } catch (reason) {
      setError(failure(reason, "gameUnofficialFailed"));
    } finally {
      setBusy(false);
    }
  }

  function propose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void submit({
      command: "PROPOSE",
      revision: result.revision,
      home: Number(form.get("home")),
      away: Number(form.get("away")),
    });
  }

  return (
    <section className="panel" aria-label={t("gameUnofficialRecord")}>
      {result.score ? (
        <p role="status">
          <strong>
            {result.score.home} : {result.score.away}
          </strong>
        </p>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      {editing ? (
        <form onSubmit={propose} key={result.revision}>
          <fieldset className="play-group" disabled={busy}>
            <ScoreInput name="home" team={home} initial={result.score?.home} />
            <ScoreInput name="away" team={away} initial={result.score?.away} />
            <div className="team-game__unofficial-actions">
              <button className="hooma-outline-control hooma-action primary">
                {t("gameUnofficialPropose")}
              </button>
              <button
                type="button"
                className="hooma-outline-control hooma-action"
                onClick={() => setEditing(false)}
              >
                {t("challengeCancel")}
              </button>
            </div>
          </fieldset>
        </form>
      ) : (
        <div className="team-game__unofficial-actions">
          {result.canConfirm ? (
            <button
              type="button"
              className="hooma-outline-control hooma-action primary"
              disabled={busy}
              onClick={() => void submit({ command: "CONFIRM", revision: result.revision })}
            >
              {t("gameUnofficialConfirm")}
            </button>
          ) : null}
          <button
            type="button"
            className="hooma-outline-control hooma-action"
            disabled={busy}
            onClick={() => setEditing(true)}
          >
            {t(result.score ? "gameUnofficialCorrect" : "gameUnofficialRecord")}
          </button>
        </div>
      )}
    </section>
  );
}

function ScoreInput({
  name,
  team,
  initial,
}: {
  readonly name: string;
  readonly team: string;
  readonly initial: number | undefined;
}) {
  const [value, setValue] = useState(initial === undefined ? "" : String(initial));
  return (
    <PlayStepper
      name={name}
      label={team}
      min={0}
      max={99}
      required
      value={value}
      onChange={setValue}
    />
  );
}
