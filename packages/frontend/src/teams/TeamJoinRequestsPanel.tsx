import { useCallback, useEffect, useMemo, useState } from "react";
import { useHoomaFrontend } from "../context";
import { createTeamJoinRequestApi, type TeamJoinRequestForManager } from "./team-join-request-api";

/** Roster managers' pending join requests for one managed Team. */
export function TeamJoinRequestsPanel({
  teamId,
  onAccepted,
}: {
  readonly teamId: string;
  readonly onAccepted?: () => void | Promise<void>;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createTeamJoinRequestApi(transport), [transport]);
  const [items, setItems] = useState<TeamJoinRequestForManager[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setItems(await api.listForTeam(teamId));
    } catch (reason) {
      setError(protectedError(reason, "Unable to load join requests"));
    }
  }, [api, teamId, protectedError]);
  useEffect(() => {
    setItems(null);
    void load();
  }, [load]);

  async function decide(item: TeamJoinRequestForManager, accept: boolean) {
    setBusyId(item.id);
    setError("");
    try {
      await (accept ? api.accept(item.id) : api.decline(item.id));
      if (accept) await onAccepted?.();
      await load();
    } catch (reason) {
      setError(protectedError(reason, "Unable to answer the request"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="panel" aria-label="Join requests">
      <p className="eyebrow">RECRUITING</p>
      <h3>Join requests</h3>
      {error ? <div className="error-box">{error}</div> : null}
      {items && !items.length ? <p className="muted">No pending requests.</p> : null}
      <div className="control-list">
        {(items ?? []).map((item) => (
          <div key={item.id} className="control-list__row--stacked">
            <span className="control-list__identity">
              <span>
                {item.requester.displayName ?? "Player"}
                {item.requester.username ? ` @${item.requester.username}` : ""}
              </span>
              {item.message ? <small className="muted">{item.message}</small> : null}
            </span>
            <span className="control-list__actions">
              <button
                type="button"
                data-light-action="positive"
                disabled={busyId === item.id}
                onClick={() => void decide(item, true)}
              >
                Accept
              </button>
              <button
                type="button"
                data-light-action="danger"
                disabled={busyId === item.id}
                onClick={() => void decide(item, false)}
              >
                Decline
              </button>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
