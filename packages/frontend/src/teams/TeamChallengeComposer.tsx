import type { FootballFormatInput } from "@hooma/contracts";
import { footballFormatLabel } from "@hooma/contracts";
import type { PublicPitch } from "@hooma/contracts/pitch";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { ManagedTeam, createHoomaApi } from "../api";
import { useHoomaFrontend } from "../context";
import { PlayFlowDialog } from "../events/PlayFlowDialog";
import { PlayFormatChoices } from "../events/PlayFormatChoices";
import { PlayStep, PlayStepFlow } from "../events/PlayStepFlow";
import { PlaySummary, summaryStart } from "../events/PlaySummary";
import { readVenueGeography } from "../maps/venue-geography";
import { PlayVenuePicker } from "../events/PlayVenuePicker";
import { PlayWhenField } from "../events/PlayWhenField";
import {
  createTeamChallengeApi,
  type TeamChallengeReadiness,
  type TeamReadinessReason,
} from "./team-challenge-api";
import { useTeamsText } from "./use-teams-text";

type TeamApi = ReturnType<typeof createHoomaApi>["teams"];

const REASON_TEXT = {
  ROSTER_BELOW_MINIMUM: "rosterBelowMinimum",
  NO_PUBLISHED_LINEUP: "noPublishedLineup",
  LINEUP_INCOMPLETE: "lineupIncomplete",
  LINEUP_PLAYER_INACTIVE: "lineupPlayerInactive",
} as const satisfies Record<TeamReadinessReason, string>;

/** Create challenge: four screens over one form, over the Coach Control Room. */
export function TeamChallengeComposer({
  api,
  open,
  onClose,
  onExit = onClose,
  onSent,
  initialTeamId,
  managedTeams,
  opponents,
  initialOpponentTeamId,
  pitches,
}: {
  readonly api: Pick<TeamApi, "createChallenge">;
  readonly open: boolean;
  readonly onClose: () => void;
  /** Back from the first screen, when it should not simply close. */
  readonly onExit?: () => void;
  readonly onSent: () => void;
  /** The challenging Team offered first. */
  readonly initialTeamId: string;
  readonly managedTeams: readonly ManagedTeam[];
  readonly opponents: readonly { readonly id: string; readonly name: string }[];
  readonly initialOpponentTeamId: string;
  readonly pitches: readonly PublicPitch[];
}) {
  const t = useTeamsText();
  const { t: playText, language } = useHoomaTranslation("play");
  const { transport, protectedError } = useHoomaFrontend();
  const challengeApi = useMemo(() => createTeamChallengeApi(transport), [transport]);
  const [teamId, setTeamId] = useState(initialTeamId);
  const eligibleOpponents = opponents.filter((candidate) => candidate.id !== teamId);
  const [chosenOpponentId, setChosenOpponentId] = useState(initialOpponentTeamId);
  // A Team that is not on offer, such as the challenger itself, is no choice.
  const opponent = eligibleOpponents.find((candidate) => candidate.id === chosenOpponentId);
  const opponentTeamId = opponent?.id ?? "";
  const [format, setFormat] = useState<FootballFormatInput>("FIVE_V_FIVE");
  const [readiness, setReadiness] = useState<TeamChallengeReadiness | null>(null);
  const [step, setStep] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  // Advisory preflight; the server re-checks both Teams on create and again on acceptance.
  useEffect(() => {
    setReadiness(null);
    if (!opponentTeamId) return;
    let cancelled = false;
    challengeApi
      .readiness(teamId, opponentTeamId, format)
      .then((result) => {
        if (!cancelled) setReadiness(result);
      })
      .catch(() => {
        if (!cancelled) setReadiness(null);
      });
    return () => {
      cancelled = true;
    };
  }, [challengeApi, teamId, opponentTeamId, format]);

  const problems = readiness
    ? [
        ...readiness.own.reasons.map((reason) => t(REASON_TEXT[reason])),
        ...(readiness.opponent.ready ? [] : [t("opponentNotReady")]),
      ]
    : [];
  const blocked = problems.length > 0;

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || blocked) return;
    const data = new FormData(event.currentTarget);
    const text = (field: string) => String(data.get(field) ?? "").trim() || null;
    const instant = (field: string) => {
      const value = text(field);
      return value && new Date(value).toISOString();
    };
    const placeId = text("placeId");
    setPending(true);
    setError("");
    try {
      await api.createChallenge({
        challengerTeamId: teamId,
        challengedTeamId: opponentTeamId,
        format,
        message: text("message"),
        proposedAt: instant("startsAt"),
        proposedEndsAt: instant("endsAt"),
        placeId,
        venueName: placeId ? null : text("venueName"),
        address: placeId ? null : text("address"),
        ...(!placeId && text("address") ? readVenueGeography(data) : {}),
      });
      onSent();
    } catch (reason) {
      setError(protectedError(reason, t("challengeFailed")));
    } finally {
      setPending(false);
    }
  }

  const describe = (data: FormData) => {
    const placeId = String(data.get("placeId") ?? "");
    const pitch = pitches.find(({ place }) => place.id === placeId)?.place.name;
    return [
      opponent?.name ?? "",
      footballFormatLabel(format),
      summaryStart(data, language) || t("timeLater"),
      pitch || String(data.get("venueName") || data.get("address") || "") || t("placeLater"),
    ];
  };

  return (
    <PlayFlowDialog open={open} label={t("challengeCreate")} onClose={onClose}>
      <form onSubmit={send}>
        <PlayStepFlow
          overlay={open}
          onExit={onExit}
          onStepChange={setStep}
          summary={<PlaySummary describe={describe} />}
          alert={
            error ||
            (problems.length ? (
              <>
                <bdi>{footballFormatLabel(format)}</bdi>: {problems.join(" ")}
              </>
            ) : null)
          }
          publish={{
            label: pending ? t("challengeSending") : t("challengeSend"),
            pending,
            disabled: blocked,
          }}
        >
          <PlayStep id="where" title={playText("wherePlaying")} optional>
            <PlayVenuePicker pitches={pitches} initialPlaceId="" optional />
          </PlayStep>
          <PlayStep id="when" title={playText("stepWhenTitle")} optional>
            <p className="play-hint">{t("challengeOptional")}</p>
            <PlayWhenField
              defaultStart=""
              defaultEnd=""
              active={open && step === "when"}
              optional
            />
          </PlayStep>
          <PlayStep id="teams" title={t("challengeTeamsTitle")}>
            <label className="play-field">
              <span>{t("yourTeam")}</span>
              <select
                className="play-input"
                value={teamId}
                onChange={(event) => setTeamId(event.target.value)}
              >
                {managedTeams.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="play-field">
              <span>{t("opponentTeam")}</span>
              <select
                className="play-input"
                name="challengedTeamId"
                required
                value={opponentTeamId}
                onChange={(event) => setChosenOpponentId(event.target.value)}
              >
                <option value="">{t("chooseTeam")}</option>
                {eligibleOpponents.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name}
                  </option>
                ))}
              </select>
            </label>
            <PlayFormatChoices value={format} onChange={setFormat} />
          </PlayStep>
          <PlayStep id="send" title={t("challengeSendTitle")}>
            <label className="play-field play-field--fill">
              <span>{playText("messageOptional")}</span>
              <textarea className="play-input" name="message" maxLength={300} />
            </label>
          </PlayStep>
        </PlayStepFlow>
      </form>
    </PlayFlowDialog>
  );
}
