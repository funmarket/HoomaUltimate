import { useEffect, useState } from "react";
import {
  knockoutFeeder,
  type TournamentDetail,
  type TournamentDrawPreview,
} from "@hooma/contracts/tournaments";
import type { createTournamentsApi } from "./api";
import { roundLabel } from "./tournament-format";

type Api = ReturnType<typeof createTournamentsApi>;
type Run = (action: () => Promise<unknown>, done: string) => Promise<boolean>;

const UNAVAILABLE = "Unavailable team";

/**
 * The organizer's draw step: preview the bracket start would create, then start with exactly that preview.
 * The preview is read-only. Any change to the accepted field clears it, and start refuses a stale draw on the server.
 */
export function TournamentDrawPreview({
  detail,
  tournaments,
  busy,
  run,
  fail,
}: {
  detail: TournamentDetail;
  tournaments: Api;
  busy: boolean;
  run: Run;
  fail: (message: string) => void;
}) {
  const [preview, setPreview] = useState<TournamentDrawPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  // The field a preview describes: accepted entries in order, and the status. A change to either invalidates it.
  const fieldKey = `${detail.status}:${detail.entries
    .filter((entry) => entry.status === "ACCEPTED")
    .map((entry) => entry.id)
    .join(",")}`;
  useEffect(() => setPreview(null), [fieldKey]);

  const names = new Map(
    (preview?.seeds ?? []).map((seed) => [seed.entryId, seed.team?.name ?? UNAVAILABLE]),
  );
  const rounds = preview?.rounds ?? 0;

  async function showPreview() {
    setPreviewing(true);
    try {
      setPreview(await tournaments.drawPreview(detail.id));
    } catch (reason) {
      fail(reason instanceof Error ? reason.message : "The draw could not be previewed");
    } finally {
      setPreviewing(false);
    }
  }

  async function start() {
    if (!preview) return;
    const started = await run(
      () =>
        tournaments.start(detail.id, {
          seedOrder: preview.seeds.map((seed) => seed.entryId),
          fieldFingerprint: preview.fieldFingerprint,
        }),
      "The tournament has started.",
    );
    // A refused start means the field changed: the old preview must not stay on screen.
    if (!started) setPreview(null);
  }

  const side = (
    round: number,
    position: number,
    which: "home" | "away",
    entryId: string | null,
  ) => {
    if (entryId) return names.get(entryId) ?? UNAVAILABLE;
    const feeder = knockoutFeeder(round, position, which);
    return feeder ? `Winner of ${roundLabel(feeder.round, rounds)} ${feeder.position}` : "Bye";
  };

  return (
    <div className="tournament-draw">
      <p className="muted">
        {preview
          ? `${preview.playedMatches} ${preview.playedMatches === 1 ? "match" : "matches"} to play${preview.byes > 0 ? ` · ${preview.byes} ${preview.byes === 1 ? "bye" : "byes"}` : ""}. Nothing changes until you start.`
          : "Preview the bracket start would create. Nothing changes until you start."}
      </p>
      {!preview ? (
        <button
          type="button"
          className="hooma-outline-control hooma-action"
          disabled={busy || previewing || detail.acceptedTeams < 2}
          onClick={() => void showPreview()}
        >
          {previewing ? "Previewing..." : "Preview draw"}
        </button>
      ) : (
        <>
          <section aria-label="Seeding" className="tournament-draw__seeds">
            <h3>Seeding</h3>
            <ol>
              {preview.seeds.map((seed) => (
                <li key={seed.entryId}>{seed.team?.name ?? UNAVAILABLE}</li>
              ))}
            </ol>
          </section>
          <section aria-label="Draw">
            {Array.from({ length: rounds }, (_, index) => index + 1).map((round) => (
              <div key={round} className="tournament-draw__round">
                <h3>{roundLabel(round, rounds)}</h3>
                <ul>
                  {preview.matches
                    .filter((match) => match.round === round)
                    .map((match) => (
                      <li
                        key={`${match.round}-${match.position}`}
                        className="tournament-draw__match"
                      >
                        <span>{side(match.round, match.position, "home", match.homeEntryId)}</span>
                        <span className="muted">vs</span>
                        <span>{side(match.round, match.position, "away", match.awayEntryId)}</span>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </section>
          <div className="tournament-draw__actions">
            <button
              type="button"
              className="hooma-outline-control hooma-action"
              disabled={busy || previewing}
              onClick={() => void showPreview()}
            >
              Preview again
            </button>
            <button
              type="button"
              className="hooma-outline-control hooma-action hooma-outline-control--primary"
              disabled={busy || !preview.canStart}
              onClick={() => void start()}
            >
              Start tournament
            </button>
          </div>
        </>
      )}
    </div>
  );
}
