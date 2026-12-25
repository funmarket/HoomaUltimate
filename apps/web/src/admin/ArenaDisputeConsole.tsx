import { useCallback, useEffect, useMemo, useState } from "react";
import type { ArenaDispute, ArenaDisputeResolution } from "@hooma/contracts/arena";
import { createArenaDisputeApi } from "@hooma/frontend/entries/arena";
import { useHoomaFrontend } from "@hooma/frontend/shell";
import "./arena-disputes.css";

type QueueState = "loading" | "ready" | "error";
type DisputeApi = ReturnType<typeof createArenaDisputeApi>;

/** One athlete's report, with the photo they sent. */
function Report({
  api,
  dispute,
  report,
  disabled,
  onAccept,
}: {
  readonly api: DisputeApi;
  readonly dispute: ArenaDispute;
  readonly report: ArenaDispute["reports"][number];
  readonly disabled: boolean;
  readonly onAccept: () => void;
}) {
  const [photo, setPhoto] = useState("");
  const athlete = report.submittedByRole === "CHALLENGER" ? dispute.challenger : dispute.challenged;
  useEffect(() => {
    if (!report.hasPhoto) return;
    let url = "";
    let live = true;
    void api
      .photo(dispute.challengeId, report.revision)
      .then((blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        setPhoto(url);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [api, dispute.challengeId, report.hasPhoto, report.revision]);

  return (
    <section>
      <strong>{athlete.displayName}</strong>
      <span>@{athlete.username}</span>
      <b>
        {dispute.challenger.displayName} {report.challengerScore} – {report.challengedScore}{" "}
        {dispute.challenged.displayName}
      </b>
      {photo ? (
        <a href={photo} target="_blank" rel="noreferrer">
          <img src={photo} alt={`Photo sent by ${athlete.displayName}`} />
        </a>
      ) : (
        <p className="muted">{report.hasPhoto ? "Photo not loaded" : "No photo"}</p>
      )}
      <button
        type="button"
        className="hooma-touch-action hooma-touch-action--primary"
        disabled={disabled}
        onClick={onAccept}
      >
        Accept this result
      </button>
    </section>
  );
}

function DisputeCard({
  api,
  dispute,
  busy,
  onResolve,
}: {
  readonly api: DisputeApi;
  readonly dispute: ArenaDispute;
  readonly busy: boolean;
  readonly onResolve: (input: ArenaDisputeResolution) => void;
}) {
  const [notes, setNotes] = useState("");
  const moderatorNotes = notes.trim();
  return (
    <article className="arena-dispute-card">
      <h3>
        {dispute.challenger.displayName} and {dispute.challenged.displayName}
      </h3>
      <div className="arena-dispute-reports">
        {dispute.reports.map((report) => (
          <Report
            key={report.revision}
            api={api}
            dispute={dispute}
            report={report}
            disabled={busy || !moderatorNotes}
            onAccept={() =>
              onResolve({
                decision: "ACCEPT_REPORT",
                revision: report.revision,
                moderatorNotes,
              })
            }
          />
        ))}
      </div>
      <label>
        <span>Why you decide this</span>
        <textarea
          value={notes}
          maxLength={2000}
          onChange={(event) => setNotes(event.currentTarget.value)}
        />
      </label>
      <button
        type="button"
        className="hooma-touch-action hooma-touch-action--danger"
        disabled={busy || !moderatorNotes}
        onClick={() => onResolve({ decision: "VOID", moderatorNotes })}
      >
        Void the challenge
      </button>
    </article>
  );
}

export function ArenaDisputeConsole({
  onQueue,
  onResolved,
}: {
  readonly onQueue: (state: QueueState, count: number | null) => void;
  readonly onResolved: () => Promise<void> | void;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createArenaDisputeApi(transport), [transport]);
  const [disputes, setDisputes] = useState<readonly ArenaDispute[] | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const { items } = await api.list();
      setDisputes(items);
      onQueue("ready", items.length);
    } catch {
      setError("Unable to load the disputes");
      onQueue("error", null);
    }
  }, [api]);

  useEffect(() => void load(), [load]);

  async function resolve(challengeId: string, input: ArenaDisputeResolution) {
    if (busy) return;
    setBusy(challengeId);
    setError("");
    try {
      await api.resolve(challengeId, input);
      await load();
      await onResolved();
    } catch {
      setError("This dispute could not be settled");
      await load();
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="panel arena-dispute-console">
      {error ? <p className="error">{error}</p> : null}
      {disputes?.length === 0 ? <p className="muted">No disputes waiting.</p> : null}
      {disputes?.map((dispute) => (
        <DisputeCard
          key={dispute.challengeId}
          api={api}
          dispute={dispute}
          busy={busy === dispute.challengeId}
          onResolve={(input) => void resolve(dispute.challengeId, input)}
        />
      ))}
    </section>
  );
}
