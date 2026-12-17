import { useLayoutEffect, useRef, useState } from "react";
import { TeamMatchCard } from "@hooma/ui/team";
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
  const gamesById = new Map(games.map((game) => [game.id, game]));
  const ordered = pins.flatMap((id) => {
    const game = gamesById.get(id);
    if (!game) return [];
    gamesById.delete(id);
    return [game];
  });
  const pinnedCount = ordered.length;
  ordered.push(...gamesById.values());

  return (
    <>
      {saveFailed ? <p role="status">{t("gamePinSaveFailed")}</p> : null}
      <div className="game-list">
        {ordered.map((game, index) => {
          const pinned = index < pinnedCount;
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
              venue={game.place?.name || game.venueName || game.address}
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
    </>
  );
}
