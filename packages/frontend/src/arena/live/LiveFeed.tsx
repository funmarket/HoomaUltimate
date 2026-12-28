import { useState } from "react";
import type { ArenaStreamLink } from "@hooma/contracts/arena-live";
import type { ArenaSide } from "@hooma/contracts/arena-vote";
import { useHoomaFrontend } from "../../context";
import { ArenaSheet } from "../ArenaSheet";
import { StreamPlayer } from "./StreamPlayer";

/** One stream under the name of who is in it, and the way to say it does not belong here. */
export function LiveFeed({
  stream,
  side,
  name,
  report,
  reason = "Say so when it isn't this challenge, or doesn't belong on HOOMA. Three reports hide it.",
}: {
  readonly stream: ArenaStreamLink;
  readonly side: ArenaSide | "BOTH";
  readonly name: string;
  /** What a report is for. */
  readonly reason?: string;
  /** Null for a guest and for the two athletes. */
  readonly report: (() => Promise<unknown>) | null;
}) {
  const { protectedError } = useHoomaFrontend();
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<"IDLE" | "SENDING" | "SENT">("IDLE");
  const [error, setError] = useState("");
  async function send() {
    if (!report || state !== "IDLE") return;
    setState("SENDING");
    setError("");
    try {
      await report();
      setState("SENT");
      setAsking(false);
    } catch (reason) {
      setError(protectedError(reason, "Your report was not sent."));
      setState("IDLE");
    }
  }
  return (
    <section className="live-feed" data-side={side} aria-label={name}>
      <h3>
        <span className="live-badge">LIVE</span>
        <span dir="auto">{name}</span>
        {report ? (
          <button type="button" disabled={state === "SENT"} onClick={() => setAsking(true)}>
            {state === "SENT" ? "Reported" : "Report"}
          </button>
        ) : null}
      </h3>
      <StreamPlayer link={stream} who={name} />
      {asking ? (
        <ArenaSheet title="Report this video" onClose={() => setAsking(false)}>
          <p className="arena-note">{reason}</p>
          {error ? (
            <p className="arena-note" role="alert">
              {error}
            </p>
          ) : null}
          <div className="arena-actions">
            <button
              type="button"
              className="arena-cta"
              disabled={state === "SENDING"}
              onClick={() => void send()}
            >
              REPORT
            </button>
            <button type="button" className="arena-quiet" onClick={() => setAsking(false)}>
              Not now
            </button>
          </div>
        </ArenaSheet>
      ) : null}
    </section>
  );
}
