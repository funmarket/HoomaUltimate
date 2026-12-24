import type {
  TournamentMatch,
  TournamentVenue,
  TournamentVenueSelection,
} from "@hooma/contracts/tournaments";
import { useHoomaTranslation } from "@hooma/ui";
import { useState, type FormEvent } from "react";
import { PlayFlowDialog } from "../events/PlayFlowDialog";
import { PlayStep, PlayStepFlow } from "../events/PlayStepFlow";
import { PlaySummary, summaryStart } from "../events/PlaySummary";
import { PlayWhenField } from "../events/PlayWhenField";
import { useTeamsText } from "../teams/use-teams-text";
import { instantToZonedInput } from "../time/zoned-wall-time";
import { viewerTimeZone } from "./tournament-format";
import { readTournamentVenue, venueSelection } from "./tournament-venue";
import { TournamentVenuePicker } from "./TournamentVenuePicker";

/**
 * Where and when one fixture is played, on the same screens as Create tournament. Opened fresh from the
 * saved fixture each time, so it never carries answers from an earlier edit.
 */
export function TournamentFixtureComposer({
  match,
  busy,
  error,
  onClose,
  onSave,
}: {
  readonly match: TournamentMatch;
  readonly busy: boolean;
  readonly error: string;
  readonly onClose: () => void;
  /** Receives only what changed; a null venue takes the saved one off the fixture. */
  readonly onSave: (
    localTime: string | undefined,
    venue: TournamentVenueSelection | null | undefined,
  ) => Promise<boolean>;
}) {
  const t = useTeamsText();
  const { t: playText, language } = useHoomaTranslation("play");
  const [step, setStep] = useState("where");
  const viewer = viewerTimeZone();
  const savedTime = match.scheduledAt ? instantToZonedInput(match.scheduledAt, viewer.zone) : "";
  const savedVenue = venueSelection(match.venue, match.venueLabel);
  const [venue, setVenue] = useState<TournamentVenue | null>(
    match.venue ?? (savedVenue?.kind === "ADDRESS" ? savedVenue : null),
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const when = String(data.get("startsAt") ?? "");
    const where = readTournamentVenue(data);
    const timeChanged = when !== "" && when !== savedTime;
    const venueChanged = JSON.stringify(where) !== JSON.stringify(savedVenue);
    if (!timeChanged && !venueChanged) return onClose();
    void onSave(timeChanged ? when : undefined, venueChanged ? where : undefined);
  }

  return (
    <PlayFlowDialog open label={t("fixtureSave")} onClose={onClose}>
      <form onSubmit={submit}>
        <PlayStepFlow
          overlay
          onExit={onClose}
          onStepChange={setStep}
          summary={
            <PlaySummary
              describe={(data) => [
                summaryStart(data, language) || t("timeLater"),
                readTournamentVenue(data) ? "" : t("placeLater"),
              ]}
            />
          }
          alert={error}
          publish={{ label: t("fixtureSave"), pending: busy }}
        >
          <PlayStep
            id="where"
            title={t("tournamentWhereTitle")}
            optional
            onSkip={() => setVenue(null)}
          >
            <TournamentVenuePicker saved={venue} />
          </PlayStep>
          <PlayStep id="when" title={playText("stepWhenTitle")}>
            {viewer.known ? (
              <PlayWhenField
                defaultStart={savedTime}
                defaultEnd=""
                active={step === "when"}
                optional
                kickoffOnly
              />
            ) : (
              <p className="play-hint">{t("fixtureNoTimezone")}</p>
            )}
          </PlayStep>
        </PlayStepFlow>
      </form>
    </PlayFlowDialog>
  );
}
