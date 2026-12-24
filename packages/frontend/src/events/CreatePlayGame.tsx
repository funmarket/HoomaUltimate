import { footballFormatLabel, footballFormatSchema, type MeResponse } from "@hooma/contracts";
import { playDisplayFrequencySchema } from "@hooma/contracts/events";
import type { PublicPitch } from "@hooma/contracts/pitch";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { canPopAppHistory } from "../navigation/back-history";
import { HoomaApiError } from "../http";
import { successNavigationState } from "../interaction-feedback";
import { createPitchApi } from "../pitch/api";
import type { PublicEvent } from "./api";
import { PlayAudienceFields } from "./PlayAudienceFields";
import { PlayChoices } from "./PlayChoices";
import { PlayCostField } from "./PlayCostField";
import { PlayCreateRefereeField } from "./PlayCreateRefereeField";
import { PlayFlowOpening } from "./PlayFlowOpening";
import { PlayMatchFields } from "./PlayMatchFields";
import { PlayStep, PlayStepFlow } from "./PlayStepFlow";
import { PlaySummary, summaryStart } from "./PlaySummary";
import { PlayVenuePicker } from "./PlayVenuePicker";
import { PlayWhenField } from "./PlayWhenField";
import { playFailure, playText } from "./play-copy";
import { readPlayRequest } from "./play-create-request";
import { playEventPrefillFromMatch, playEventPrefillFromSearch } from "./play-event-prefill";
import { useEventApi } from "./useEventApi";

/** Create Match: five screens over one form. Each field owns its state; the form is what is sent. */
export function CreatePlayGame({ replay }: { readonly replay?: PublicEvent }) {
  const { t, ready, unavailable, language } = useHoomaTranslation("play");
  const eventApi = useEventApi();
  const { api, transport, protectedError } = useHoomaFrontend();
  const navigate = useNavigate();
  const pitchApi = useMemo(() => createPitchApi(transport), [transport]);
  const [searchParams] = useSearchParams();
  const replayPrefill = useMemo(
    () => (replay ? playEventPrefillFromMatch(replay) : null),
    [replay],
  );
  const playPrefill = useMemo(
    () => replayPrefill ?? playEventPrefillFromSearch(searchParams, false),
    [replayPrefill, searchParams],
  );
  const [me, setMe] = useState<MeResponse | null>(null);
  const [pitches, setPitches] = useState<PublicPitch[]>([]);
  const [pending, setPending] = useState(false);
  const [step, setStep] = useState("");
  const [error, setError] = useState("");
  const [errorStep, setErrorStep] = useState<string>();
  const [refereeError, setRefereeError] = useState("");

  useEffect(() => {
    setError("");
    void Promise.all([api.identity.me(), pitchApi.list()])
      .then(([identity, pitchRows]) => {
        setMe(identity);
        setPitches(pitchRows);
      })
      .catch((reason) => setError(playFailure(reason, "authRequired", protectedError)));
  }, [api, pitchApi, protectedError]);

  async function submitPlay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const read = readPlayRequest(new FormData(event.currentTarget), {
      prefill: playPrefill,
      searchParams,
      pitches,
      language,
    });
    const problem = "problem" in read ? read.problem : undefined;
    setError(problem?.key ? playText(problem.key) : "");
    setRefereeError(problem?.refereeKey ? playText(problem.refereeKey) : "");
    setErrorStep(problem?.step);
    if ("problem" in read) return;
    setPending(true);
    try {
      const created = await eventApi.create(read.request);
      navigate(`/events/${created.id}`, {
        state: successNavigationState(playText("gameCreated")),
      });
    } catch (reason) {
      // A refused handle is corrected beside the referee input; anything else is a general publish failure.
      const code = reason instanceof HoomaApiError ? reason.code : undefined;
      const username = read.request.play?.refereeUsername;
      if (username && code === "OFFICIATING_OFFICIAL_NOT_ELIGIBLE") {
        setRefereeError(playText("refereeHandleIneligible", { username }));
        setErrorStep("extras");
      } else setError(playFailure(reason, "createGameError", protectedError));
    } finally {
      setPending(false);
    }
  }

  const exit = () =>
    canPopAppHistory(window.history.state?.idx)
      ? navigate(-1)
      : navigate("/play", { replace: true });

  if (!me && error)
    return (
      <div className="hooma-lane--content">
        <section className="panel">
          <p className="error">{error}</p>
        </section>
      </div>
    );
  if (!ready)
    return (
      <div className="hooma-lane--content">
        <PlayFlowOpening onExit={exit} failed={unavailable} />
      </div>
    );

  // Format, kickoff and cost.
  const describe = (data: FormData) => {
    const amount = String(data.get("pitchAmount") ?? "").trim();
    const format = footballFormatSchema.safeParse(data.get("format"));
    return [
      format.success ? footballFormatLabel(format.data) : "",
      summaryStart(data, language),
      data.get("pitchCost") === "paid"
        ? amount
          ? t("playPerPlayer", { cost: `${amount} ${String(data.get("pitchCurrency"))}` })
          : t("pitchContributionPaid")
        : t("pitchContributionFree"),
    ];
  };
  const scheduleFields = (
    <PlayWhenField
      defaultStart={playPrefill.startsAt}
      defaultEnd={playPrefill.endsAt}
      active={step === "when"}
    />
  );

  return (
    <div className="hooma-lane--content">
      <form className="play-form" aria-label={t("createGame")} onSubmit={submitPlay}>
        <PlayStepFlow
          errorStep={errorStep}
          onStepChange={(next) => {
            setStep(next);
            setErrorStep(undefined);
          }}
          onExit={exit}
          summary={<PlaySummary describe={describe} />}
          alert={error}
          publish={{ label: pending ? t("publishing") : t("publishGame"), pending }}
        >
          {playPrefill.isPlayAgain ? (
            <PlayStep id="when" title={t("stepWhenTitle")}>
              <p className="play-hint">{t("playAgainChooseTime")}</p>
              {scheduleFields}
            </PlayStep>
          ) : null}
          <PlayStep id="where" title={t("wherePlaying")}>
            <PlayVenuePicker
              pitches={pitches}
              initialPlaceId={playPrefill.placeId}
              initialManualVenue={replayPrefill?.manualVenue}
            />
          </PlayStep>
          {!playPrefill.isPlayAgain ? (
            <PlayStep id="when" title={t("stepWhenTitle")}>
              {scheduleFields}
              {playPrefill.pitchBookingId && playPrefill.startsAt ? (
                <p className="play-hint">{t("bookedTimePrefilled")}</p>
              ) : null}
            </PlayStep>
          ) : null}
          <PlayStep id="match" title={t("stepMatchTitle")}>
            <PlayMatchFields prefill={playPrefill} />
          </PlayStep>
          <PlayStep id="who" title={t("stepWhoTitle")}>
            <PlayAudienceFields
              me={me}
              prefill={playPrefill}
              reconfirm={replayPrefill?.reconfirmationEnabled ?? false}
            />
          </PlayStep>
          <PlayStep id="extras" title={t("stepExtraTitle")}>
            <PlayChoices
              legend={t("playMatchFrequency")}
              layout="pills"
              name="displayFrequency"
              defaultValue={replayPrefill?.displayFrequency ?? "CURRENT"}
              options={playDisplayFrequencySchema.options.map((option) => ({
                value: option,
                label: t(`playFrequency_${option}`),
              }))}
            >
              <p className="play-hint">{t("playFrequencyHint")}</p>
            </PlayChoices>
            {/* Held until the account loads: the key remounts the picker then, which would erase a choice. */}
            <PlayCreateRefereeField
              key={me?.id}
              busy={pending || !me}
              active={step === "extras"}
              repeating={false}
              error={refereeError}
              onChoiceChange={() => setRefereeError("")}
            />
            <PlayCostField replay={replayPrefill?.pitchContribution} />
          </PlayStep>
        </PlayStepFlow>
      </form>
    </div>
  );
}
