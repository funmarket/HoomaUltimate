import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useState, type FormEvent } from "react";
import type { PublicPitch } from "@hooma/contracts/pitch";
import type { TeamGameSummary } from "../api";
import { useHoomaFrontend } from "../context";
import { PlayVenuePicker } from "../events/PlayVenuePicker";
import { readVenueGeography } from "../maps/venue-geography";
import { createPitchApi } from "../pitch/api";
import { PlayFlowDialog } from "../events/PlayFlowDialog";
import { PlayStep, PlayStepFlow } from "../events/PlayStepFlow";
import { PlaySummary, summaryStart } from "../events/PlaySummary";
import { PlayWhenField } from "../events/PlayWhenField";
import type { TeamGameScheduleInput } from "./team-game-api";
import { useTeamsFailure, useTeamsText } from "./use-teams-text";

/** Propose a kickoff: the same day, time and length controls as Create challenge, then the venue. */
export function TeamGameKickoffComposer({
  title,
  onClose,
  onPropose,
  savedVenue,
}: {
  readonly title: string;
  readonly savedVenue?: TeamGameSummary | undefined;
  readonly onClose: () => void;
  readonly onPropose: (when: Omit<TeamGameScheduleInput, "side">) => Promise<void>;
}) {
  const t = useTeamsText();
  const { t: playText, language } = useHoomaTranslation("play");
  const failure = useTeamsFailure();
  const { transport } = useHoomaFrontend();
  const [pitches, setPitches] = useState<PublicPitch[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void createPitchApi(transport)
      .list(controller.signal)
      .then(
        (rows) => {
          if (!controller.signal.aborted) setPitches(rows);
        },
        () => undefined,
      );
    return () => controller.abort();
  }, [transport]);
  const [step, setStep] = useState("when");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const startsAt = String(data.get("startsAt") ?? "");
    const endsAt = String(data.get("endsAt") ?? "");
    // Both Teams plan around the finish, so a proposal always carries one.
    if (!startsAt || !endsAt) return setError(t("gameFinishMissing"));
    const placeId = String(data.get("placeId") ?? "").trim() || null;
    const address = String(data.get("address") ?? "").trim() || null;
    setPending(true);
    setError("");
    try {
      await onPropose({
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        placeId,
        address: placeId ? null : address,
        venueName: placeId ? null : String(data.get("venueName") ?? "").trim() || null,
        ...(!placeId && address ? readVenueGeography(data) : {}),
      });
    } catch (reason) {
      setError(failure(reason, "gameActionFailed"));
      setPending(false);
    }
  }

  return (
    <PlayFlowDialog open label={title} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)}>
        <PlayStepFlow
          overlay
          onExit={onClose}
          onStepChange={setStep}
          summary={
            <PlaySummary
              describe={(data) => [
                summaryStart(data, language),
                String(data.get("venueName") ?? "").trim(),
              ]}
            />
          }
          alert={error}
          publish={{ label: pending ? t("challengeSending") : title, pending }}
        >
          <PlayStep id="when" title={playText("stepWhenTitle")}>
            <PlayWhenField defaultStart="" defaultEnd="" active={step === "when"} />
          </PlayStep>
          <PlayStep id="venue" title={playText("wherePlaying")}>
            <PlayVenuePicker
              pitches={pitches}
              optional
              initialPlaceId={savedVenue?.placeId ?? ""}
              initialPlaceName={savedVenue?.place?.name}
              initialManualVenue={
                savedVenue && !savedVenue.placeId
                  ? {
                      name: savedVenue.venueName ?? "",
                      address: savedVenue.address ?? "",
                      city: savedVenue.venueCity ?? null,
                      countryCode: savedVenue.venueCountryCode ?? null,
                    }
                  : undefined
              }
            />
          </PlayStep>
        </PlayStepFlow>
      </form>
    </PlayFlowDialog>
  );
}
