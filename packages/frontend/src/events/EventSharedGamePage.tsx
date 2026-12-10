import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { EventSharedGame } from "@hooma/contracts/events";
import { useEventApi } from "./useEventApi";

function when(game: EventSharedGame): string {
  const options = { timeZone: game.timeZone } as const;
  const start = new Date(game.startsAt);
  const day = start.toLocaleDateString(undefined, { ...options, dateStyle: "full" });
  const from = start.toLocaleTimeString(undefined, { ...options, timeStyle: "short" });
  if (!game.endsAt) return `${day}, ${from}`;
  const to = new Date(game.endsAt).toLocaleTimeString(undefined, {
    ...options,
    timeStyle: "short",
  });
  return `${day}, ${from}–${to}`;
}

/** Public, read-only card for a Play game someone chose to share. */
export function EventSharedGamePage({ token }: { readonly token: string }) {
  const eventApi = useEventApi();
  const [game, setGame] = useState<EventSharedGame | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    setGame(null);
    setMissing(false);
    setFailed(false);
    void eventApi
      .sharedGame(token)
      .then((result) => current && setGame(result))
      .catch((reason: unknown) => {
        if (!current) return;
        if (reason instanceof Error && "status" in reason && reason.status === 404)
          setMissing(true);
        else setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [eventApi, token]);

  return (
    <div className="hooma-lane--content">
      <section className="play-shared-game">
        {missing ? (
          <section className="panel" role="status">
            <h1>This game link is no longer available</h1>
            <p>The person who shared it may have stopped sharing.</p>
            <Link to="/play">Find a game</Link>
          </section>
        ) : failed ? (
          <section className="panel" role="alert">
            <h1>Unable to load this game</h1>
            <p>Check your connection and open the link again.</p>
          </section>
        ) : !game ? (
          <p role="status">Loading game…</p>
        ) : (
          <article className="panel play-shared-game__card">
            <h1>{game.title}</h1>
            <p>{when(game)}</p>
            <p className="muted">
              {game.format.replaceAll("_", " ").toLowerCase()} · {game.skillLevel.toLowerCase()}
              {game.placeName ? ` · ${game.placeName}` : ""}
              {game.city ? `, ${game.city}` : ""}
            </p>
            <p className="play-shared-game__state">
              {game.status === "CANCELLED"
                ? "This game was cancelled."
                : game.status === "COMPLETED"
                  ? "This game has been played."
                  : game.inviteOnly
                    ? "Invite only. Ask the organiser to invite you."
                    : game.spotsLeft === null
                      ? "Open to join."
                      : game.spotsLeft > 0
                        ? `${game.spotsLeft} spot${game.spotsLeft === 1 ? "" : "s"} left.`
                        : "Full. You can still join the waitlist."}
            </p>
            {game.canJoin && game.eventId ? (
              <Link className="play-event-primary-action" to={`/events/${game.eventId}`}>
                Join the game
              </Link>
            ) : null}
          </article>
        )}
      </section>
    </div>
  );
}
