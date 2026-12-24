import { playText } from "./play-copy";
import { useHoomaTranslation } from "@hooma/ui";
import { useCallback, useEffect, useState } from "react";
import { HoomaApiError } from "../http";
import { ShirtIcon } from "./PlayIcons";
import { useEventApi } from "./useEventApi";
import type { PreviousPlayerForInvite } from "./api";

function playerName(player: PreviousPlayerForInvite) {
  return (
    player.presentation?.displayName || player.presentation?.username || playText("hoomaPlayer")
  );
}

/** Organiser: invite players from your earlier games. An invitation never enrolls anyone; they accept or decline. */
export function EventPreviousPlayersPanel({ eventId }: { readonly eventId: string }) {
  const { t } = useHoomaTranslation("play");
  const eventApi = useEventApi();
  const [players, setPlayers] = useState<PreviousPlayerForInvite[] | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await eventApi.previousPlayers(eventId);
      setError("");
      setPlayers(Array.isArray(response?.players) ? response.players : []);
    } catch (reason) {
      if (reason instanceof HoomaApiError && [401, 403, 404, 409].includes(reason.status)) return;
      setError(reason instanceof Error ? reason.message : playText("earlierPlayersError"));
    }
  }, [eventApi, eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function invite(player: PreviousPlayerForInvite) {
    setPending(player.userId);
    setError("");
    try {
      await eventApi.invitePreviousPlayer(eventId, player.userId);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : playText("previousInviteError"));
    } finally {
      setPending(null);
    }
  }

  if (!players) return error ? <p className="error">{error}</p> : null;
  if (players.length === 0) return null;
  return (
    <details className="play-attendance">
      <summary className="play-match-action">
        <ShirtIcon />
        {t("inviteEarlierPlayers")}
      </summary>
      <p>{t("consentInvite")}</p>
      <ul>
        {players.map((player) => (
          <li key={player.userId}>
            <span>{playerName(player)}</span>
            <span>{t("gamesTogether", { count: player.gamesTogether })}</span>
            <button type="button" disabled={pending !== null} onClick={() => void invite(player)}>
              {pending === player.userId ? t("inviting") : t("invite")}
            </button>
          </li>
        ))}
      </ul>
      {error ? <p className="error">{error}</p> : null}
    </details>
  );
}
