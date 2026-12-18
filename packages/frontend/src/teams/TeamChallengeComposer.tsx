import { useEffect, useMemo, useState } from "react";
import { FOOTBALL_FORMATS, footballFormatLabel, type FootballFormatInput } from "@hooma/contracts";
import type { PublicPitch } from "@hooma/contracts/pitch";
import type { ManagedTeam, TeamControlDetail, createHoomaApi } from "../api";
import { useHoomaFrontend } from "../context";
import { GameLocationPicker } from "../game-location/GameLocationPicker";
import {
  createTeamChallengeApi,
  type TeamChallengeReadiness,
  type TeamReadinessReason,
} from "./team-challenge-api";

type TeamApi = ReturnType<typeof createHoomaApi>["teams"];

const REASON_COPY: Record<TeamReadinessReason, string> = {
  ROSTER_BELOW_MINIMUM: "Your Team needs at least five active players.",
  NO_PUBLISHED_LINEUP: "Publish a lineup for this format first.",
  LINEUP_INCOMPLETE: "Your published lineup for this format is not fully assigned.",
  LINEUP_PLAYER_INACTIVE: "A player in your published lineup is no longer active.",
};

function localDateTimeToIso(value: FormDataEntryValue | null): string | null {
  const text = String(value ?? "").trim();
  return text ? new Date(text).toISOString() : null;
}

export function TeamChallengeComposer({
  api,
  team,
  managedTeams,
  opponents,
  initialOpponentTeamId,
  pitches,
  onRun,
}: {
  api: TeamApi;
  team: TeamControlDetail;
  managedTeams: ManagedTeam[];
  opponents: Array<{ id: string; name: string }>;
  initialOpponentTeamId: string;
  pitches: PublicPitch[];
  onRun: (action: () => Promise<unknown>, success: string, refreshTeam?: boolean) => Promise<void>;
}) {
  const { transport } = useHoomaFrontend();
  const challengeApi = useMemo(() => createTeamChallengeApi(transport), [transport]);
  const eligibleOpponents = useMemo(
    () => opponents.filter((candidate) => candidate.id !== team.id),
    [opponents, team.id],
  );
  const [opponentTeamId, setOpponentTeamId] = useState(() =>
    eligibleOpponents.some((candidate) => candidate.id === initialOpponentTeamId)
      ? initialOpponentTeamId
      : "",
  );
  const [format, setFormat] = useState<FootballFormatInput>("FIVE_V_FIVE");
  const [readiness, setReadiness] = useState<TeamChallengeReadiness | null>(null);

  useEffect(() => {
    setOpponentTeamId((current) => {
      if (
        initialOpponentTeamId &&
        eligibleOpponents.some((candidate) => candidate.id === initialOpponentTeamId)
      ) {
        return initialOpponentTeamId;
      }
      if (current && eligibleOpponents.some((candidate) => candidate.id === current))
        return current;
      return "";
    });
  }, [eligibleOpponents, initialOpponentTeamId]);

  // Advisory preflight; the server re-checks both Teams on create and again on acceptance.
  useEffect(() => {
    setReadiness(null);
    if (!opponentTeamId) return;
    let cancelled = false;
    challengeApi
      .readiness(team.id, opponentTeamId, format)
      .then((result) => {
        if (!cancelled) setReadiness(result);
      })
      .catch(() => {
        if (!cancelled) setReadiness(null);
      });
    return () => {
      cancelled = true;
    };
  }, [challengeApi, team.id, opponentTeamId, format]);

  const blocked = readiness ? !readiness.own.ready || !readiness.opponent.ready : false;

  return (
    <section className="panel">
      <p className="eyebrow">MATCHDAY</p>
      <h3>Create Challenge</h3>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          const proposedAt = localDateTimeToIso(data.get("proposedAt"));
          const proposedEndsAt = localDateTimeToIso(data.get("proposedEndsAt"));
          const placeId = String(data.get("placeId") || "").trim() || null;
          const venueName = placeId ? null : String(data.get("venueName") || "").trim() || null;
          const address = placeId ? null : String(data.get("address") || "").trim() || null;
          void onRun(
            async () => {
              await api.createChallenge({
                challengerTeamId: team.id,
                challengedTeamId: String(data.get("challengedTeamId")),
                format,
                message: String(data.get("message")) || null,
                proposedAt,
                proposedEndsAt,
                placeId,
                venueName,
                address,
              });
              form.reset();
            },
            "Challenge sent.",
            false,
          );
        }}
      >
        <label>
          Opponent Team
          <select
            name="challengedTeamId"
            required
            value={opponentTeamId}
            onChange={(event) => setOpponentTeamId(event.target.value)}
          >
            <option value="">Choose a Team</option>
            {eligibleOpponents.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Format
          <select
            name="format"
            value={format}
            onChange={(event) => setFormat(event.target.value as FootballFormatInput)}
          >
            {FOOTBALL_FORMATS.map((option) => (
              <option key={option} value={option}>
                {footballFormatLabel(option)}
              </option>
            ))}
          </select>
        </label>
        {readiness && !readiness.own.ready ? (
          <ul role="alert" className="status status--error">
            {readiness.own.reasons.map((reason) => (
              <li key={reason}>{REASON_COPY[reason]}</li>
            ))}
          </ul>
        ) : null}
        {readiness && !readiness.opponent.ready ? (
          <p role="alert" className="status status--error">
            The opponent Team is not match-ready for this format yet.
          </p>
        ) : null}
        <label>
          Kickoff (optional)
          <input name="proposedAt" type="datetime-local" />
        </label>
        <label>
          End time (optional, needs a kickoff)
          <input name="proposedEndsAt" type="datetime-local" />
        </label>
        <small>
          Leave both empty to send an unscheduled challenge. A kickoff alone is fine; an end time
          needs a kickoff.
        </small>
        <GameLocationPicker pitches={pitches} />
        <label>
          Message
          <textarea name="message" rows={3} />
        </label>
        <button type="submit" data-light-action="challenge" disabled={blocked}>
          Send challenge
        </button>
      </form>
      {managedTeams.length > 1 ? (
        <small>Managed Teams cannot challenge themselves; the server enforces that rule.</small>
      ) : null}
    </section>
  );
}
