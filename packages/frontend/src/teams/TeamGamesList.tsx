import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { TeamMatchCard } from "@hooma/ui/team";
import type { TeamGameSpectatorPage } from "@hooma/contracts";
import { useHoomaFrontend } from "../context";
import type { TeamGameSummary } from "../api";
import { friendlyDate } from "./team-format";
import { useTeamsText } from "./use-teams-text";

function fixtureStatusLabel(status: string): string {
  if (status === "SCHEDULING") return "Time to agree";
  return status.charAt(0) + status.slice(1).toLowerCase().replaceAll("_", " ");
}

function fixtureStatusTone(status: string): "accent" | "gold" | "neutral" {
  if (status === "CONFIRMED") return "accent";
  return status === "SCHEDULING" ? "gold" : "neutral";
}

function readPins(key: string): string[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
    if (Array.isArray(raw)) {
      return [...new Set(raw.filter((id): id is string => typeof id === "string"))];
    }
  } catch {
    // Storage can be unavailable in a browser or embedded webview.
  }
  return [];
}

/** This view must be keyed by the resolved account so pins never survive an account switch in state. */
export function TeamGamesList({
  accountId,
  games,
}: {
  accountId: string;
  games: TeamGameSummary[];
}) {
  const t = useTeamsText();
  const storageKey = `hooma:teams:game-pins:v1:${accountId}`;
  const [pins, setPins] = useState(() => readPins(storageKey));
  const [saveFailed, setSaveFailed] = useState(false);
  const focusAfterMove = useRef<HTMLButtonElement | null>(null);

  const { api } = useHoomaFrontend();
  const [discovery, setDiscovery] = useState<{
    api: typeof api;
    data: TeamGameSpectatorPage;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);
  const page = discovery?.api === api ? discovery.data : null;

  async function loadGames(cursor: string | null) {
    if (activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setLoading(true);
    setLoadFailed(false);
    try {
      const data = await api.teams.discoverGames(cursor, controller.signal);
      if (controller.signal.aborted) return;
      setDiscovery((current) => ({
        api,
        data: {
          games:
            cursor && current?.api === api ? [...current.data.games, ...data.games] : data.games,
          nextCursor: data.nextCursor,
        },
      }));
    } catch {
      if (!controller.signal.aborted) setLoadFailed(true);
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    void loadGames(null);
    return () => {
      activeRequest.current?.abort();
      activeRequest.current = null;
    };
  }, [api]);

  useLayoutEffect(() => {
    // The browser can drop keyboard focus when React moves a card in the list.
    focusAfterMove.current?.focus();
    focusAfterMove.current = null;
  }, [pins]);

  function togglePin(id: string, button: HTMLButtonElement) {
    const latest = readPins(storageKey);
    const next = pins.includes(id)
      ? latest.filter((pin) => pin !== id)
      : [id, ...latest.filter((pin) => pin !== id)];
    try {
      if (next.length) window.localStorage.setItem(storageKey, JSON.stringify(next));
      else window.localStorage.removeItem(storageKey);
    } catch {
      setSaveFailed(true);
      return;
    }
    if (document.activeElement === button) focusAfterMove.current = button;
    setSaveFailed(false);
    setPins(next);
  }

  // Local preferences may reorder authorized rows, never fetch or reconstruct other games.
  const gamesById = new Map(
    [...games, ...(page?.games ?? [])].reverse().map((game) => [game.id, game]),
  );
  // Keep manager games first without replacing their authorized presentation with the spectator DTO.
  const orderedIds = new Set([
    ...pins,
    ...games.map((game) => game.id),
    ...(page?.games ?? []).map((game) => game.id),
  ]);
  const pinnedIds = new Set(pins);

  return (
    <>
      {saveFailed ? <p role="status">{t("gamePinSaveFailed")}</p> : null}
      {!loading && !loadFailed && !gamesById.size ? <p className="muted">{t("noGames")}</p> : null}
      <div className="game-list">
        {[...orderedIds].map((id) => {
          const game = gamesById.get(id);
          if (!game) return null;
          const pinned = pinnedIds.has(game.id);
          const spectatorScore = "officialScore" in game ? game.officialScore : null;
          const href = `/teams/games/${encodeURIComponent(game.id)}`;
          return (
            <TeamMatchCard
              key={game.id}
              eyebrow={pinned ? t("pinnedGame") : ""}
              statusLabel={fixtureStatusLabel(game.status)}
              statusTone={fixtureStatusTone(game.status)}
              home={game.homeTeam}
              away={game.awayTeam}
              dateLabel={friendlyDate(game.scheduledAt)}
              formatLabel={game.format ? game.format.replaceAll("_", " ") : null}
              venue={
                game.place?.name || ("venueName" in game ? game.venueName || game.address : null)
              }
              {...(spectatorScore
                ? {
                    centerLabel: `${spectatorScore.homeScore} : ${spectatorScore.awayScore}`,
                  }
                : {})}
              href={href}
            >
              {game.place ? <a href={`/pitch/${game.place.id}`}>View Pitch</a> : null}
              <a className="primary" href={href}>
                View game
              </a>
              <button
                type="button"
                aria-label={t("pinGameFor", { home: game.homeTeam.name, away: game.awayTeam.name })}
                aria-pressed={pinned}
                onClick={(event) => togglePin(game.id, event.currentTarget)}
              >
                {t("pinGame")}
              </button>
            </TeamMatchCard>
          );
        })}
      </div>
      {loading ? (
        <p className="muted" role="status">
          {t("loading")}
        </p>
      ) : null}
      {loadFailed ? <p role="status">{t("loadGamesFailed")}</p> : null}
      {!loading && (loadFailed || page?.nextCursor) ? (
        <button
          className="hooma-outline-control hooma-action"
          type="button"
          onClick={() => void loadGames(page?.nextCursor ?? null)}
        >
          {loadFailed ? t("retryGames") : t("moreGames")}
        </button>
      ) : null}
    </>
  );
}
