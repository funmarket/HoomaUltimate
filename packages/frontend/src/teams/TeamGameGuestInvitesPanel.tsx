import { useCallback, useEffect, useMemo, useState } from "react";
import { useHoomaFrontend } from "../context";
import { createTeamGameGuestApi, type TeamGameGuestInvite } from "./team-game-guest-api";

/** The invitee's side of a guest invitation: accept to join the squad as a guest, or decline. */
export function TeamGameGuestInvitesPanel({
  onAccepted,
  onCount,
}: {
  onAccepted?: () => void | Promise<void>;
  onCount?: (count: number) => void;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createTeamGameGuestApi(transport), [transport]);
  const [invites, setInvites] = useState<TeamGameGuestInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => setInvites(await api.incoming()), [api]);

  useEffect(() => {
    let active = true;
    void api
      .incoming()
      .then((incoming) => active && setInvites(incoming))
      .catch(
        (reason) => active && setError(protectedError(reason, "Unable to load match invitations")),
      )
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [api, protectedError]);

  async function respond(invite: TeamGameGuestInvite, accept: boolean) {
    setBusyId(invite.id);
    setError("");
    try {
      if (accept) {
        await api.accept(invite.id);
        await onAccepted?.();
      } else await api.decline(invite.id);
      await load();
    } catch (reason) {
      setError(protectedError(reason, "Unable to answer the match invitation"));
    } finally {
      setBusyId(null);
    }
  }

  useEffect(() => {
    if (!loading && !error) onCount?.(invites.length);
  }, [loading, error, invites.length, onCount]);

  if (loading || (!invites.length && !error)) return null;

  return (
    <section className="panel team-offers-panel">
      <div>
        <p className="eyebrow">MATCH INVITATIONS</p>
        <h3>Teams want you as a guest</h3>
      </div>
      {error ? <p className="error">{error}</p> : null}
      <div className="team-offers-list">
        {invites.map((invite) => (
          <article className="team-offer-request" key={invite.id}>
            <div>
              <strong>{invite.teamName}</strong>
              <span>
                {" "}
                vs {invite.opponentName}
                {invite.scheduledAt ? ` · ${new Date(invite.scheduledAt).toLocaleString()}` : ""}
              </span>
            </div>
            <div className="team-offer-request__actions">
              <button
                type="button"
                className="button"
                disabled={busyId === invite.id}
                onClick={() => void respond(invite, true)}
              >
                {busyId === invite.id ? "Working…" : "Join as guest"}
              </button>
              <button
                type="button"
                className="button secondary"
                data-light-action="danger"
                disabled={busyId === invite.id}
                onClick={() => void respond(invite, false)}
              >
                Decline
              </button>
              <a
                className="button secondary"
                href={`/teams/games/${encodeURIComponent(invite.gameId)}`}
              >
                View match
              </a>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
