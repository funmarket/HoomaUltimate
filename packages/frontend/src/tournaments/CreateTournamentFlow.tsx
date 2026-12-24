import { footballFormatLabel } from "@hooma/contracts";
import {
  TOURNAMENT_LEAGUE_MAX_TEAMS,
  tournamentVenueSelectionSchema,
  type TournamentCreate,
  type TournamentVenueSelection,
} from "@hooma/contracts/tournaments";
import type { PublicPitch } from "@hooma/contracts/pitch";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { PlayChoices } from "../events/PlayChoices";
import { PlayFlowDialog } from "../events/PlayFlowDialog";
import { PlayFormatChoices } from "../events/PlayFormatChoices";
import { PlayStep, PlayStepFlow } from "../events/PlayStepFlow";
import { PlayStepper } from "../events/PlayStepper";
import { PlaySummary } from "../events/PlaySummary";
import { PlayVenuePicker } from "../events/PlayVenuePicker";
import { HoomaApiError } from "../http";
import { createPitchApi } from "../pitch/api";
import { useTeamsText } from "../teams/use-teams-text";
import { detectDeviceTimezone } from "../time/device-timezone";
import { createTournamentsApi } from "./api";
import { TournamentCommunityChoice } from "./TournamentCommunityChoice";

type Competition = NonNullable<TournamentCreate["competition"]>;
type ExtraTimeMode = "OFF" | "STANDARD" | "GOLDEN_GOAL";

/** The venue the form holds, or nothing when it is left for later. */
export function readTournamentVenue(data: FormData): TournamentVenueSelection | null {
  const read = (field: string) => String(data.get(field) ?? "").trim();
  const name = read("venueName");
  // A name alone still says where it is.
  const address = read("address") || name;
  const venue = read("placeId")
    ? { kind: "PITCH", placeId: read("placeId") }
    : read("communityId")
      ? { kind: "COMMUNITY", communityId: read("communityId") }
      : { kind: "ADDRESS", address, ...(name && name !== address && { name }) };
  return tournamentVenueSelectionSchema.safeParse(venue).data ?? null;
}

/** Create tournament: four screens over one form, over the tournaments page. */
export function CreateTournamentFlow({
  open,
  onClose,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
}) {
  const t = useTeamsText();
  const { t: playText } = useHoomaTranslation("play");
  const { transport, protectedError, authenticationHref } = useHoomaFrontend();
  const navigate = useNavigate();
  const tournaments = useMemo(() => createTournamentsApi(transport), [transport]);
  const [pitches, setPitches] = useState<PublicPitch[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [format, setFormat] = useState<TournamentCreate["format"]>("FIVE_V_FIVE");
  const [maxTeams, setMaxTeams] = useState("8");
  const [competition, setCompetition] = useState<Competition>("KNOCKOUT");
  const [extraTimeMode, setExtraTimeMode] = useState<ExtraTimeMode>("OFF");
  const [extraTimeMinutes, setExtraTimeMinutes] = useState("15");
  const [substitutionLimit, setSubstitutionLimit] = useState("");
  // Set synchronously: two taps can land before React commits `saving`.
  const submitting = useRef(false);
  const knockout = competition === "KNOCKOUT";
  const maxTeamsCap = knockout ? 64 : TOURNAMENT_LEAGUE_MAX_TEAMS;
  const teams = Number(maxTeams);
  const matches = knockout ? teams - 1 : (teams * (teams - 1)) / 2;
  const signInHref = authenticationHref("/tournaments");

  useEffect(() => {
    const controller = new AbortController();
    createPitchApi(transport)
      .list(controller.signal)
      .then(
        (rows) => {
          if (!controller.signal.aborted) setPitches(rows);
        },
        () => undefined,
      );
    return () => controller.abort();
  }, [transport]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const venue = readTournamentVenue(new FormData(event.currentTarget));
    setError("");
    setNeedsSignIn(false);
    // The creator's device zone is recorded automatically; no zone is ever asked for.
    const device = detectDeviceTimezone();
    if (device.kind === "unavailable") {
      setError(t("tournamentNoTimezone"));
      return;
    }
    submitting.current = true;
    setSaving(true);
    try {
      const trimmed = description.trim();
      const created = await tournaments.create({
        name: name.trim(),
        ...(venue && { venue }),
        ...(trimmed ? { description: trimmed } : {}),
        format,
        competition,
        ...(knockout &&
          extraTimeMode !== "OFF" && {
            extraTime: {
              mode: extraTimeMode,
              halfDurationMinutes: Number(extraTimeMinutes),
              ...(substitutionLimit !== "" && { substitutionLimit: Number(substitutionLimit) }),
            },
          }),
        maxTeams: teams,
        timezone: device.timezone,
      });
      navigate(`/tournaments/${encodeURIComponent(created.id)}`);
    } catch (reason) {
      setError(protectedError(reason, t("tournamentCreateFailed")));
      setNeedsSignIn(reason instanceof HoomaApiError && reason.code === "AUTH_REQUIRED");
      submitting.current = false;
      setSaving(false);
    }
  }

  const describe = (data: FormData) => {
    const venue = readTournamentVenue(data);
    return [
      name.trim(),
      footballFormatLabel(format),
      `${t("tournamentTeams")}: ${maxTeams}`,
      t(knockout ? "knockout" : "league"),
      venue ? "" : t("placeLater"),
    ];
  };
  const close = () => {
    if (!submitting.current) onClose();
  };

  return (
    <PlayFlowDialog open={open} label={t("tournamentCreate")} onClose={close}>
      <form onSubmit={create}>
        <PlayStepFlow
          overlay={open}
          onExit={close}
          summary={<PlaySummary describe={describe} />}
          alert={
            error ? (
              <>
                {error}{" "}
                {needsSignIn && signInHref ? <a href={signInHref}>{playText("signIn")}</a> : null}
              </>
            ) : null
          }
          publish={{
            label: saving ? t("tournamentCreating") : t("tournamentCreate"),
            pending: saving,
          }}
        >
          <PlayStep id="where" title={t("tournamentWhereTitle")} optional>
            <PlayVenuePicker
              pitches={pitches}
              initialPlaceId=""
              optional
              extra={{
                label: "HOOMA",
                children: <TournamentCommunityChoice />,
              }}
            />
          </PlayStep>
          <PlayStep id="name" title={t("tournamentNameTitle")}>
            <label className="play-field">
              <span>{t("tournamentName")}</span>
              <input
                className="play-input"
                value={name}
                minLength={3}
                maxLength={100}
                required
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="play-field play-field--fill">
              <span>{t("tournamentDescription")}</span>
              <textarea
                className="play-input"
                value={description}
                maxLength={1000}
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
          </PlayStep>
          <PlayStep id="teams" title={t("tournamentTeamsTitle")}>
            <PlayFormatChoices value={format} onChange={setFormat} />
            <PlayStepper
              label={t("tournamentTeams")}
              min={2}
              max={maxTeamsCap}
              required
              value={maxTeams}
              onChange={setMaxTeams}
            >
              {t("tournamentTeamsRange", { count: maxTeamsCap })}
            </PlayStepper>
          </PlayStep>
          <PlayStep id="rules" title={t("tournamentRulesTitle")}>
            <PlayChoices
              legend={t("competition")}
              name="competition"
              layout="fit"
              value={competition}
              onChange={(next) => {
                setCompetition(next as Competition);
                // A league holds at most 16 Teams; keep the entered number inside the cap.
                if (next === "LEAGUE" && teams > TOURNAMENT_LEAGUE_MAX_TEAMS)
                  setMaxTeams(String(TOURNAMENT_LEAGUE_MAX_TEAMS));
              }}
              options={[
                { value: "KNOCKOUT", label: t("knockout") },
                { value: "LEAGUE", label: t("league") },
              ]}
            >
              <p className="play-hint">
                {t(knockout ? "knockoutNote" : "leagueNote")}. {t("matchCount", { count: matches })}
              </p>
            </PlayChoices>
            {knockout ? (
              <PlayChoices
                legend={t("extraTime")}
                name="extraTime"
                layout="fit"
                value={extraTimeMode}
                onChange={(next) => setExtraTimeMode(next as ExtraTimeMode)}
                options={[
                  { value: "OFF", label: t("extraTimeOff") },
                  { value: "STANDARD", label: t("extraTimeHalves") },
                  { value: "GOLDEN_GOAL", label: t("extraTimeGolden") },
                ]}
              >
                {extraTimeMode === "GOLDEN_GOAL" ? (
                  <p className="play-hint">{t("extraTimeGoldenNote")}</p>
                ) : null}
              </PlayChoices>
            ) : null}
            {knockout && extraTimeMode !== "OFF" ? (
              <>
                <PlayStepper
                  label={t("extraTimeMinutes")}
                  min={5}
                  max={15}
                  required
                  value={extraTimeMinutes}
                  onChange={setExtraTimeMinutes}
                />
                <PlayStepper
                  label={t("substitutionLimit")}
                  min={0}
                  blank={5}
                  value={substitutionLimit}
                  onChange={setSubstitutionLimit}
                />
              </>
            ) : null}
          </PlayStep>
        </PlayStepFlow>
      </form>
    </PlayFlowDialog>
  );
}
