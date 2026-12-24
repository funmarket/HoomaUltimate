import { useEffect, useRef, useState } from "react";
import {
  knockoutFeeder,
  type TournamentDetail,
  type TournamentDrawPreview,
} from "@hooma/contracts/tournaments";
import { useTeamsText } from "../teams/use-teams-text";
import type { createTournamentsApi } from "./api";
import { TeamMatchCard } from "@hooma/ui/team";
import { fixtureRoundLabel, roundLabel } from "./tournament-format";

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
  const t = useTeamsText();
  const [preview, setPreview] = useState<TournamentDrawPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  // The field a preview describes: accepted entries in order, and the status. A change to either invalidates it.
  const fieldKey = `${detail.status}:${detail.entries
    .filter((entry) => entry.status === "ACCEPTED")
    .map((entry) => entry.id)
    .join(",")}`;
  const currentField = useRef(fieldKey);
  currentField.current = fieldKey;
  useEffect(() => {
    setPreview(null);
    dialog.current?.close();
  }, [fieldKey]);

  const rounds = preview?.rounds ?? 0;
  const league = detail.competition === "LEAGUE";

  async function showPreview() {
    setPreviewing(true);
    try {
      const draw = await tournaments.drawPreview(detail.id);
      if (currentField.current !== fieldKey) return;
      setPreview(draw);
      if (dialog.current && !dialog.current.open) dialog.current.showModal();
    } catch (reason) {
      if (currentField.current !== fieldKey) return;
      setPreview(null);
      dialog.current?.close();
      fail(reason instanceof Error ? reason.message : "The draw could not be previewed");
    } finally {
      setPreviewing(false);
    }
  }

  const openLabel = (round: number, position: number, which: "home" | "away") => {
    const feeder = knockoutFeeder(round, position, which);
    return feeder ? `Winner of ${roundLabel(feeder.round, rounds)} ${feeder.position}` : "Bye";
  };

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
    dialog.current?.close();
  }

  return (
    <div className="tournament-draw">
      <p className="muted">
        {league
          ? "Preview the round-robin fixtures. Nothing changes until you start."
          : "Preview the bracket start would create. Nothing changes until you start."}
      </p>
      {detail.acceptedTeams < 2 ? <p>{t("drawNeedsTeams")}</p> : null}
      <button
        type="button"
        className="hooma-solid-action"
        disabled={busy || previewing || detail.acceptedTeams < 2}
        onClick={() => void showPreview()}
      >
        {previewing ? "Previewing..." : "Preview draw"}
      </button>
      <dialog
        ref={dialog}
        className="tournament-flow-dialog"
        aria-labelledby="tournament-draw-title"
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <div className="tournament-flow-dialog__header">
          <h2 id="tournament-draw-title">Draw preview</h2>
          <button
            type="button"
            className="hooma-outline-control hooma-action"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            Close
          </button>
        </div>
        {preview ? (
          <>
            <p className="tournament-draw__estimate">
              {preview.seeds.length} accepted teams · {preview.playedMatches}{" "}
              {preview.playedMatches === 1 ? "match" : "matches"} to play
              {league
                ? ` · ${preview.rounds} ${preview.rounds === 1 ? "matchday" : "matchdays"}`
                : ` · ${preview.byes} ${preview.byes === 1 ? "bye" : "byes"}`}
            </p>
            <p className="muted">Nothing changes until you start.</p>
            <section aria-label={league ? "Teams" : "Seeding"} className="tournament-draw__seeds">
              <h3>{league ? "Teams" : "Seeding"}</h3>
              <ol>
                {preview.seeds.map((seed) => (
                  <li key={seed.entryId}>{seed.team?.name ?? UNAVAILABLE}</li>
                ))}
              </ol>
            </section>
            <section aria-label="Draw" className="tournament-draw__rounds">
              {Array.from({ length: rounds }, (_, index) => index + 1).map((round) => (
                <div key={round} className="tournament-draw__round">
                  <h3>{fixtureRoundLabel(round, rounds, detail.competition)}</h3>
                  {preview.matches
                    .filter((match) => match.round === round)
                    .map((match) => {
                      const sideOf = (entryId: string | null) => {
                        const seed = entryId
                          ? preview.seeds.find((s) => s.entryId === entryId)
                          : undefined;
                        return seed
                          ? {
                              id: seed.entryId,
                              name: seed.team?.name ?? UNAVAILABLE,
                              badgeUrl: seed.team?.badgeUrl ?? null,
                            }
                          : null;
                      };
                      const isBye = match.winnerEntryId !== null;
                      return (
                        <TeamMatchCard
                          key={`${match.round}-${match.position}`}
                          eyebrow={`${fixtureRoundLabel(match.round, rounds, detail.competition)} · ${match.position}`}
                          statusLabel={isBye ? "Bye" : "Not scheduled"}
                          statusTone="neutral"
                          home={sideOf(match.homeEntryId)}
                          away={sideOf(match.awayEntryId)}
                          homeOpenLabel={openLabel(match.round, match.position, "home")}
                          awayOpenLabel={openLabel(match.round, match.position, "away")}
                          dateLabel={isBye ? "No match is played" : "Not scheduled"}
                        />
                      );
                    })}
                </div>
              ))}
              <p className="muted">
                Duration is not estimated: the period and interval rules for tournament fixtures
                await the owner's approval.
              </p>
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
                className="hooma-solid-action"
                disabled={busy || !preview.canStart}
                onClick={() => void start()}
              >
                Start competition
              </button>
            </div>
          </>
        ) : null}
      </dialog>
    </div>
  );
}
