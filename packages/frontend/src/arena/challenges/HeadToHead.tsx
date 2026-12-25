import { useEffect, useState } from "react";
import { Swords } from "lucide-react";
import { arenaRules, type ArenaRivalrySummary } from "@hooma/contracts/arena";
import { useHoomaFrontend } from "../../context";
import { agreedText, scoreText } from "./arena-challenge-text";
import { bothTakePart, type OwnChallenge } from "./own-challenge";

/** What the two athletes did against each other in this same challenge, and a rematch. */
export function HeadToHead({
  api,
  challenge,
  busy,
  begin,
  opponent,
}: OwnChallenge & { readonly opponent: string }) {
  const { protectedError } = useHoomaFrontend();
  const [record, setRecord] = useState<ArenaRivalrySummary | null>(null);
  const [error, setError] = useState("");
  const { id, ruleSet, amount } = challenge;

  useEffect(() => {
    const abort = new AbortController();
    setRecord(null);
    setError("");
    void api.rivalry(id, abort.signal).then(
      (summary) => {
        if (!abort.signal.aborted) setRecord(summary);
      },
      (reason) => {
        if (!abort.signal.aborted)
          setError(protectedError(reason, "Unable to load private rivalry records"));
      },
    );
    return () => abort.abort();
  }, [api, id, protectedError]);

  const facts: [string, string | number][] = [];
  if (record) {
    facts.push(
      ["Meetings", record.meetings],
      ["Record", `${record.wins}W · ${record.draws}D · ${record.losses}L`],
    );
    const { viewerBestScore: mine, opponentBestScore: theirs } = record;
    if (arenaRules(ruleSet).measure !== "WINNER" && mine !== null && theirs !== null)
      facts.push(
        ["Your best", scoreText(ruleSet, mine, theirs)],
        ["Opponent best", scoreText(ruleSet, theirs, mine)],
      );
    facts.push([
      "Your last result",
      `${scoreText(ruleSet, record.latestViewerScore, record.latestOpponentScore)} · ${new Date(record.latestConfirmedAt).toLocaleDateString()}`,
    ]);
  }
  const canAct = bothTakePart(challenge);
  return (
    <section className="arena-rivalry" aria-label="Private rivalry record">
      <h3>Head-to-head</h3>
      {error ? (
        <p role="alert">{error}</p>
      ) : record ? (
        <>
          <dl className="arena-rivalry-record">
            {facts.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p className="muted">
            Only you two see this. It counts confirmed {agreedText(challenge)} results.
          </p>
        </>
      ) : (
        <p role="status">Loading confirmed record…</p>
      )}
      <button
        type="button"
        className="hooma-touch-action hooma-touch-action--primary"
        disabled={busy || !canAct}
        onClick={() => begin({ kind: "CHALLENGE", ruleSet, amount, username: opponent })}
      >
        <Swords aria-hidden="true" size={16} /> Rematch
      </button>
      {canAct ? null : (
        <p className="muted">You both need this sport in your Arena sports for a rematch.</p>
      )}
    </section>
  );
}
