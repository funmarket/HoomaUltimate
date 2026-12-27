import { useState } from "react";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { useHoomaFrontend } from "../../context";
import { createArenaEnrollmentApi } from "../arena-enrollment-api";
import "../arena-form.css";

/** What a member can do about "join Arena first", without leaving what they typed. */
export function useJoinArena(setError: (message: string) => void) {
  const { transport, protectedError } = useHoomaFrontend();
  const [fix, setFix] = useState<"JOIN" | "JOINING" | "JOINED" | null>(null);
  async function join(sport: AthletesSport) {
    if (fix !== "JOIN") return;
    setFix("JOINING");
    try {
      const enrollment = createArenaEnrollmentApi(transport);
      const { nickname, sports } = await enrollment.mine(new AbortController().signal);
      if (!sports.includes(sport))
        await enrollment.save({ privateConsent: true, nickname, sports: [...sports, sport] });
      setError("");
      setFix("JOINED");
    } catch (reason) {
      setError(protectedError(reason, "Unable to join Arena"));
      setFix("JOIN");
    }
  }
  return { fix, setFix, join };
}

export function JoinArenaFix({
  busy,
  onJoin,
}: {
  readonly busy: boolean;
  readonly onJoin: () => void;
}) {
  return (
    <>
      <button type="button" className="arena-form__fix" disabled={busy} onClick={onJoin}>
        {busy ? "Joining…" : "Join Arena"}
      </button>
      <small>
        HOOMA keeps what you do privately. Athletes in a challenge with you see that you are in
        Arena.
      </small>
    </>
  );
}
