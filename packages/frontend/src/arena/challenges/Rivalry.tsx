import { useEffect, useState } from "react";
import type { ArenaChallengeParticipant, ArenaRivalrySummary } from "@hooma/contracts/arena";
import { GladiatorFace } from "../gladiators/GladiatorFace";
import type { ArenaChallengeApi } from "./arena-challenge-api";

/** How the two stand over everything they decided between them. */
export function Rivalry({
  api,
  id,
  viewer,
  opponent,
}: {
  readonly api: ArenaChallengeApi;
  readonly id: string;
  readonly viewer: ArenaChallengeParticipant;
  readonly opponent: ArenaChallengeParticipant;
}) {
  const [record, setRecord] = useState<ArenaRivalrySummary | null>(null);
  // The result stands without it.
  useEffect(() => {
    const abort = new AbortController();
    void api.rivalry(id, abort.signal).then(
      (found) => {
        if (!abort.signal.aborted) setRecord(found);
      },
      () => undefined,
    );
    return () => abort.abort();
  }, [api, id]);
  if (!record?.meetings) return null;
  const { wins, losses, draws } = record;
  return (
    <section className="challenge-rivals" aria-label="Between you two">
      <GladiatorFace athlete={viewer} />
      <strong>
        {wins}–{losses}
      </strong>
      <GladiatorFace athlete={opponent} />
      <p className="arena-note">
        Between you two
        {draws ? `, and ${draws} ${draws === 1 ? "tie" : "ties"}` : ""}
      </p>
    </section>
  );
}
