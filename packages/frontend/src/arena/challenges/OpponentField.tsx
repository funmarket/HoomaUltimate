import { useEffect, useState } from "react";
import type { ArenaChallengeParticipant } from "@hooma/contracts/arena";
import { athleteName } from "../athlete-name";
import type { ArenaChallengeApi } from "./arena-challenge-api";

/** A username to type, with the people you already met in Arena one tap away. */
export function OpponentField({
  api,
  value,
  onChange,
}: {
  readonly api: ArenaChallengeApi;
  readonly value: string;
  readonly onChange: (username: string) => void;
}) {
  const [met, setMet] = useState<readonly ArenaChallengeParticipant[]>([]);
  // Typing a username works without them.
  useEffect(() => {
    const abort = new AbortController();
    void api.list(abort.signal).then(
      ({ items }) => {
        // A reply cut off by closing the form has no items.
        if (abort.signal.aborted) return;
        const people = items.map((item) =>
          item.viewerRole === "CHALLENGER" ? item.challenged : item.challenger,
        );
        setMet([...new Map(people.map((one) => [one.username, one])).values()].slice(0, 6));
      },
      () => undefined,
    );
    return () => abort.abort();
  }, [api]);
  const chosen = value.trim().replace(/^@/, "");
  return (
    <>
      <label className="play-field">
        <span>Their HOOMA username</span>
        <input
          className="play-input"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={33}
          required
          placeholder="@username"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      {met.length ? (
        <fieldset className="play-group">
          <legend>You met before</legend>
          <div className="play-options play-options--pills">
            {met.map((one) => (
              <button
                key={one.username}
                type="button"
                className="play-option"
                aria-pressed={chosen === one.username}
                onClick={() => onChange(one.username)}
              >
                {athleteName(one)}
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}
    </>
  );
}
