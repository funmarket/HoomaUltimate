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
      fail(reason instanceof Error ? reason.message : t("drawFailed"));
    } finally {
      setPreviewing(false);
    }
  }

  const openLabel = (round: number, position: number, which: "home" | "away") => {
    const feeder = knockoutFeeder(round, position, which);
    return feeder
      ? t("winnerOf", { match: `${roundLabel(t, feeder.round, rounds)} ${feeder.position}` })
      : t("matchBye");
  };

  async function start() {
    if (!preview) return;
    const started = await run(
      () =>
        tournaments.start(detail.id, {
          seedOrder: preview.seeds.map((seed) => seed.entryId),
          fieldFingerprint: preview.fieldFingerprint,
        }),
      t("drawStarted"),
    );
    // A refused start means the field changed: the old preview must not stay on screen.
    if (!started) setPreview(null);
    dialog.current?.close();
  }

  return (
    <div className="tournament-draw">
      <p className="muted">{t(league ? "drawLeagueNote" : "drawKnockoutNote")}</p>
      {detail.acceptedTeams < 2 ? <p>{t("drawNeedsTeams")}</p> : null}
      <button
        type="button"
        className="hooma-solid-action"
        disabled={busy || previewing || detail.acceptedTeams < 2}
        onClick={() => void showPreview()}
      >
        {t(previewing ? "drawPreviewing" : "drawPreview")}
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
          <h2 id="tournament-draw-title">{t("drawTitle")}</h2>
          <button
            type="button"
            className="hooma-outline-control hooma-action"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            {t("close")}
          </button>
        </div>
        {preview ? (
          <>
            <p className="tournament-draw__estimate">
              {[
                t("drawAcceptedCount", { count: preview.seeds.length }),
                t("drawMatchCount", { count: preview.playedMatches }),
                league
                  ? t("drawMatchdayCount", { count: preview.rounds })
                  : t("drawByeCount", { count: preview.byes }),
              ].join(" · ")}
            </p>
            <p className="muted">{t("drawUnchanged")}</p>
            <section
              aria-label={t(league ? "tournamentTeams" : "drawSeeding")}
              className="tournament-draw__seeds"
            >
              <h3>{t(league ? "tournamentTeams" : "drawSeeding")}</h3>
              <ol>
                {preview.seeds.map((seed) => (
                  <li key={seed.entryId}>{seed.team?.name ?? t("unavailableTeam")}</li>
                ))}
              </ol>
            </section>
            <section aria-label={t("draw")} className="tournament-draw__rounds">
              {Array.from({ length: rounds }, (_, index) => index + 1).map((round) => (
                <div key={round} className="tournament-draw__round">
                  <h3>{fixtureRoundLabel(t, round, rounds, detail.competition)}</h3>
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
                              name: seed.team?.name ?? t("unavailableTeam"),
                              badgeUrl: seed.team?.badgeUrl ?? null,
                            }
                          : null;
                      };
                      const isBye = match.winnerEntryId !== null;
                      return (
                        <TeamMatchCard
                          key={`${match.round}-${match.position}`}
                          eyebrow={`${fixtureRoundLabel(t, match.round, rounds, detail.competition)} · ${match.position}`}
                          statusLabel={t(isBye ? "matchBye" : "matchUnscheduled")}
                          statusTone="neutral"
                          home={sideOf(match.homeEntryId)}
                          away={sideOf(match.awayEntryId)}
                          homeOpenLabel={openLabel(match.round, match.position, "home")}
                          awayOpenLabel={openLabel(match.round, match.position, "away")}
                          dateLabel={t(isBye ? "matchNotPlayed" : "matchUnscheduled")}
                        />
                      );
                    })}
                </div>
              ))}
              <p className="muted">{t("drawNoDuration")}</p>
            </section>
            <div className="tournament-draw__actions">
              <button
                type="button"
                className="hooma-outline-control hooma-action"
                disabled={busy || previewing}
                onClick={() => void showPreview()}
              >
                {t("drawPreviewAgain")}
              </button>
              <button
                type="button"
                className="hooma-solid-action"
                disabled={busy || !preview.canStart}
                onClick={() => void start()}
              >
                {t("drawStart")}
              </button>
            </div>
          </>
        ) : null}
      </dialog>
    </div>
  );
}
