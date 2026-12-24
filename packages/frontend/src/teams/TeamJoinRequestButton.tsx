import { useCallback, useEffect, useMemo, useState } from "react";
import { useHoomaFrontend } from "../context";
import { createTeamJoinRequestApi, type OwnTeamJoinRequest } from "./team-join-request-api";

import { useTeamsText } from "./use-teams-text";

/** The viewer's own join-request control on a Team profile; hidden for members and guests. */
export function TeamJoinRequestButton({ teamId }: { readonly teamId: string }) {
  const t = useTeamsText();
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createTeamJoinRequestApi(transport), [transport]);
  const [state, setState] = useState<{ isPlayer: boolean; request: OwnTeamJoinRequest | null }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(
    () =>
      api
        .own(teamId)
        .then(setState)
        .catch(() => setState(undefined)),
    [api, teamId],
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<unknown>, failure: string) {
    setBusy(true);
    setError("");
    try {
      await action();
      await load();
    } catch (reason) {
      setError(protectedError(reason, failure));
    } finally {
      setBusy(false);
    }
  }

  if (!state || state.isPlayer) return null;
  const pending = state.request?.status === "PENDING" ? state.request : null;
  return (
    <>
      {pending ? (
        <button
          className="team-profile-action"
          type="button"
          disabled={busy}
          onClick={() => void run(() => api.cancel(pending.id), t("cancelFailed"))}
        >
          {t("cancelRequest")}
        </button>
      ) : (
        <button
          className="team-profile-action"
          type="button"
          disabled={busy}
          onClick={() => void run(() => api.request(teamId), t("requestFailed"))}
        >
          {t("joinRequest")}
        </button>
      )}
      {error ? (
        <p className="team-profile-action-error" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
