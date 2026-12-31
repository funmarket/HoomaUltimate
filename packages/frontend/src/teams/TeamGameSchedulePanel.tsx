import { useCallback, useEffect, useMemo, useState } from "react";
import type { TeamGameSide } from "@hooma/contracts/team-games";
import type { TeamGameSummary } from "../api";
import { useHoomaTranslation } from "@hooma/ui/i18n";
import { venueGeographyLabel } from "../maps/venue-geography-label";
import { useHoomaFrontend } from "../context";
import { PlayFlowBoundary } from "../events/PlayFlowOpening";
import { lazyWithReload } from "@hooma/ui/lazy";
import {
  createTeamGameApi,
  type TeamGameScheduleProposal,
  type TeamGameTactics,
} from "./team-game-api";
import { friendlyDateRange } from "./team-format";
import { useTeamsFailure, useTeamsText } from "./use-teams-text";

/** The full-screen kickoff steps load only when someone proposes. */
const TeamGameKickoffComposer = lazyWithReload(() =>
  import("./TeamGameKickoffComposer").then((module) => ({
    default: module.TeamGameKickoffComposer,
  })),
);

/** Mutual kickoff proposals. A manager proposes for their side; the other side accepts or declines. */
export function TeamGameSchedulePanel({
  gameId,
  tactics,
  onConfirmed,
  savedVenue,
}: {
  gameId: string;
  savedVenue?: TeamGameSummary | undefined;
  tactics: TeamGameTactics;
  onConfirmed: () => void;
}) {
  const t = useTeamsText();
  const { language } = useHoomaTranslation("teams");
  const failure = useTeamsFailure();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createTeamGameApi(transport), [transport]);
  const [proposals, setProposals] = useState<TeamGameScheduleProposal[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [proposing, setProposing] = useState(false);

  const mySide: TeamGameSide | null = tactics.editable.HOME
    ? "HOME"
    : tactics.editable.AWAY
      ? "AWAY"
      : null;
  const teamOf = (side: TeamGameSide) =>
    side === "HOME" ? tactics.game.homeTeamId : tactics.game.awayTeamId;
  const closed =
    tactics.game.status === "COMPLETED" ||
    tactics.game.status === "CANCELLED" ||
    tactics.game.status === "ABANDONED";

  const load = useCallback(async () => {
    try {
      setProposals((await api.scheduleProposals(gameId)).proposals);
      setError("");
    } catch (reason) {
      setError(failure(reason, "gameLoadFailed"));
    }
  }, [api, gameId, failure]);
  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<unknown>, confirmed = false) {
    setBusy(true);
    setError("");
    try {
      await action();
      await load();
      if (confirmed) onConfirmed();
    } catch (reason) {
      setError(failure(reason, "gameActionFailed"));
    } finally {
      setBusy(false);
    }
  }

  const pending = proposals?.find((proposal) => proposal.status === "PENDING") ?? null;
  const pendingGeography = venueGeographyLabel(
    pending?.venueCity,
    pending?.venueCountryCode,
    language,
  );
  const pendingIsMine = pending
    ? mySide !== null && pending.proposedByTeamId === teamOf(mySide)
    : false;
  const canAnswer = pending && !pendingIsMine && mySide !== null && !closed;
  const answer = (action: "accept" | "decline" | "withdraw") =>
    pending &&
    void run(() => api.respondToProposal(gameId, pending.id, action), action === "accept");
  return (
    <section className="team-game__panel" aria-label={t("gameSchedule")}>
      <h3>{t("gameSchedule")}</h3>
      {!proposals && !error ? <p>{t("loading")}</p> : null}
      {pending ? (
        <div className="team-game__proposal">
          <strong>{friendlyDateRange(pending.startsAt, pending.endsAt)}</strong>
          {pending.venueName ? <span dir="auto">{pending.venueName}</span> : null}
          {pendingGeography ? <span dir="auto">{pendingGeography}</span> : null}
          <p>{t(pendingIsMine ? "gameYourProposal" : "gameTheirProposal")}</p>
        </div>
      ) : proposals ? (
        <p>{t("gameNoProposal")}</p>
      ) : null}
      {canAnswer ? (
        <div className="team-game__pair">
          <button
            type="button"
            className="hooma-outline-control hooma-outline-control--danger hooma-action"
            disabled={busy}
            onClick={() => answer("decline")}
          >
            {t("challengeDecline")}
          </button>
          <button
            type="button"
            className="hooma-solid-action"
            disabled={busy}
            onClick={() => answer("accept")}
          >
            {t("gameAcceptKickoff")}
          </button>
        </div>
      ) : null}
      {pendingIsMine ? (
        <button
          type="button"
          className="hooma-outline-control hooma-action"
          disabled={busy}
          onClick={() => answer("withdraw")}
        >
          {t("gameWithdraw")}
        </button>
      ) : null}
      {mySide && !closed ? (
        <button
          type="button"
          className={canAnswer ? "hooma-outline-control hooma-action" : "hooma-solid-action"}
          disabled={busy}
          onClick={() => setProposing(true)}
        >
          {t(pending ? "gameReplaceProposal" : "gameProposeKickoff")}
        </button>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {proposing && mySide ? (
        <PlayFlowBoundary onExit={() => setProposing(false)} overlay>
          <TeamGameKickoffComposer
            savedVenue={savedVenue}
            title={t(pending ? "gameReplaceProposal" : "gameProposeKickoff")}
            onClose={() => setProposing(false)}
            onPropose={async (when) => {
              await api.propose(gameId, { side: mySide, ...when });
              setProposing(false);
              await load();
            }}
          />
        </PlayFlowBoundary>
      ) : null}
    </section>
  );
}
