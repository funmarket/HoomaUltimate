import { playFailure } from "./play-copy";
import { useHoomaTranslation } from "@hooma/ui";
import { useCallback, useEffect, useState } from "react";
import { useHoomaFrontend } from "../context";
import type { EventPlayerInvite } from "./api";
import { useEventApi } from "./useEventApi";

export function EventInvitesPanel({ onCount }: { onCount?: (count: number) => void } = {}) {
  const { t } = useHoomaTranslation("play");
  const eventApi = useEventApi();
  const { protectedError } = useHoomaFrontend();
  const [invites, setInvites] = useState<EventPlayerInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    setInvites(await eventApi.incomingInvites());
  }, [eventApi]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void eventApi
      .incomingInvites()
      .then((incoming) => {
        if (active) setInvites(incoming);
      })
      .catch((reason) => {
        if (active) setError(playFailure(reason, "loadInvitesError", protectedError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [eventApi, protectedError]);

  async function accept(invite: EventPlayerInvite) {
    setBusyInviteId(invite.id);
    setError("");
    try {
      await eventApi.acceptInvite(invite.id);
      await load();
    } catch (reason) {
      setError(playFailure(reason, "acceptInviteError", protectedError));
    } finally {
      setBusyInviteId(null);
    }
  }

  async function decline(invite: EventPlayerInvite) {
    setBusyInviteId(invite.id);
    setError("");
    try {
      await eventApi.declineInvite(invite.id);
      await load();
    } catch (reason) {
      setError(playFailure(reason, "declineInviteError", protectedError));
    } finally {
      setBusyInviteId(null);
    }
  }

  useEffect(() => {
    if (!loading && !error) onCount?.(invites.length);
  }, [loading, error, invites.length, onCount]);

  if (loading) return null;
  if (!invites.length && !error) return null;

  return (
    <section className="panel team-offers-panel">
      <div>
        <p className="eyebrow">{t("invitations")}</p>
        <h3>{t("invitedByOrganizer")}</h3>
      </div>
      {error ? <p className="error">{error}</p> : null}
      <div className="team-offers-list">
        {invites.map((invite) => (
          <article className="team-offer-request" key={invite.id}>
            <div className="team-offer-request__team">
              <div>
                <strong>{invite.event.title}</strong>
                <span>{formatInviteDate(invite.event.startsAt)}</span>
              </div>
            </div>
            <div className="team-offer-request__actions">
              <button
                type="button"
                className="button"
                disabled={busyInviteId === invite.id}
                onClick={() => void accept(invite)}
              >
                {busyInviteId === invite.id ? t("working") : t("acceptInvite")}
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={busyInviteId === invite.id}
                data-light-action="danger"
                onClick={() => void decline(invite)}
              >
                {t("decline")}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function formatInviteDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
