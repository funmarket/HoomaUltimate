import { PlayCatalogPending } from "./PlayCatalogPending";
import { playFailure, playText } from "./play-copy";
import {
  type PlayShareGroup,
  playPitchSurfaceSchema,
  playDisplayFrequencySchema,
} from "@hooma/contracts/events";
import {
  cashCurrencySchema,
  currencyMinorUnitExponent,
  supportedCashCurrencies,
} from "@hooma/contracts/money";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useIdentityScope } from "../identity-scope";
import type { PublicEvent } from "./api";
import {
  FOOTBALL_FORMATS,
  FOOTBALL_FORMAT_PLAYER_COUNTS,
  footballFormatLabel,
  footballFormatSchema,
  refereeUsernameSchema,
  type MeResponse,
  type PlayEventVisibility,
  type WatchEventKind,
} from "@hooma/contracts";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import type { PublicPitch } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { countryFromVenueAddress } from "./play-venue-country";
import { PlayVenuePicker } from "./PlayVenuePicker";
import { successNavigationState } from "../interaction-feedback";
import { createPlacesApi } from "../places/api";
import { createPitchApi } from "../pitch/api";
import { PlayCapacityStepper } from "./PlayCapacityStepper";
import { BallIcon, surfaceIcon } from "./PlayIcons";
import { PlaySummary } from "./PlaySummary";
import { PlayChoices } from "./PlayChoices";
import { PlayCreateRefereeField } from "./PlayCreateRefereeField";
import { PlayStep, PlayStepFlow } from "./PlayStepFlow";
import { PlayWhenField } from "./PlayWhenField";
import "./play-create.css";
import { PlayReconfirmationField } from "./PlayReconfirmationField";
import { PlayShareWithField } from "./PlayShareWithField";
import { PlayVisibilityField } from "./PlayVisibilityField";
import { detectDeviceTimezone, deviceTimezone } from "../time/device-timezone";
import {
  canReplayPlayMatch,
  playEventPrefillFromMatch,
  playEventPrefillFromSearch,
  resolvePlayScheduleTime,
} from "./play-event-prefill";
import { useEventApi } from "./useEventApi";
import { WatchEventForm, type WatchEventFormValue } from "./WatchEventForm";

// Every surface the contract allows, in the order the design shows them.
const SURFACE_ORDER = [
  "NATURAL_GRASS",
  "SYNTHETIC_TURF",
  "HYBRID",
  "HARD_OR_INFORMAL",
  "OTHER",
] as const satisfies readonly (typeof playPitchSurfaceSchema.options)[number][];

export function CreateEventPage() {
  const [params] = useSearchParams();
  const accountId = useIdentityScope();
  const source =
    params.get("type") !== "WATCH" && !params.get("bookingId") ? params.get("replayFrom") : null;
  return source ? (
    <ReplayCreateMatch key={JSON.stringify([accountId, source])} source={source} />
  ) : (
    <CreateEventForm />
  );
}

function ReplayCreateMatch({ source }: { readonly source: string }) {
  const { t, ready } = useHoomaTranslation("play");
  const api = useEventApi();
  const [match, setMatch] = useState<PublicEvent | null>();
  useEffect(() => {
    const controller = new AbortController();
    void api.manage(source, controller.signal).then(
      (game) => {
        if (!controller.signal.aborted)
          setMatch(game.id === source && canReplayPlayMatch(game) ? game : null);
      },
      () => {
        if (!controller.signal.aborted) setMatch(null);
      },
    );
    return () => controller.abort();
  }, [api, source]);
  if (!ready) return <PlayCatalogPending />;
  if (match) return <CreateEventForm replay={match} />;
  return (
    <div className="hooma-lane--content">
      {match === undefined ? (
        <p role="status">{t("loadingGames")}</p>
      ) : (
        <div className="panel">
          <p role="alert">{t("playAgainUnavailable")}</p>
          <Link to="/events/new">{t("createMatch")}</Link>
        </div>
      )}
    </div>
  );
}

function CreateEventForm({ replay }: { readonly replay?: PublicEvent }) {
  const { t, ready, language } = useHoomaTranslation("play");
  const eventApi = useEventApi();
  const { api, transport, protectedError } = useHoomaFrontend();
  const navigate = useNavigate();
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const pitchApi = useMemo(() => createPitchApi(transport), [transport]);
  const [searchParams] = useSearchParams();
  const watchMode = searchParams.get("type") === "WATCH";
  const initialWatchKind: WatchEventKind =
    searchParams.get("kind") === "CULTURAL" ? "CULTURAL" : "MATCH";
  const initialPlaceId = searchParams.get("placeId") ?? "";
  const replayPrefill = useMemo(
    () => (replay ? playEventPrefillFromMatch(replay) : null),
    [replay],
  );
  const playPrefill = useMemo(
    () => replayPrefill ?? playEventPrefillFromSearch(searchParams, watchMode),
    [replayPrefill, searchParams, watchMode],
  );
  const replayContribution = replayPrefill?.pitchContribution;
  const [selectedCommunity, setSelectedCommunity] = useState<string>();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [places, setPlaces] = useState<PublicPlaceSummary[]>([]);
  const [pitches, setPitches] = useState<PublicPitch[]>([]);
  const [pending, setPending] = useState(false);
  const [requiresContribution, setRequiresContribution] = useState(
    replayContribution?.kind === "PAID",
  );
  const defaultVisibility = playPrefill.visibility === "PRIVATE" ? "PRIVATE" : "OPEN";
  const [visibility, setVisibility] = useState<PlayEventVisibility>(defaultVisibility);
  const [shareGroup, setShareGroup] = useState<PlayShareGroup["kind"] | "EVERYONE">("EVERYONE");
  const [error, setError] = useState("");
  const [refereeError, setRefereeError] = useState("");
  const [step, setStep] = useState("");
  const [pickedFormat, setPickedFormat] = useState("");
  const [createdWatchId, setCreatedWatchId] = useState("");
  const [pendingPoster, setPendingPoster] = useState<File | null>(null);
  const [pendingTeamOneLogo, setPendingTeamOneLogo] = useState<File | null>(null);
  const [pendingTeamTwoLogo, setPendingTeamTwoLogo] = useState<File | null>(null);

  useEffect(() => {
    setError("");
    if (watchMode) {
      void Promise.all([api.identity.me(), placesApi.list()])
        .then(([identity, placeRows]) => {
          setMe(identity);
          setPlaces(placeRows);
        })
        .catch((reason) => setError(protectedError(reason, "Authentication required")));
      return;
    }
    void Promise.all([api.identity.me(), pitchApi.list()])
      .then(([identity, pitchRows]) => {
        setMe(identity);
        setPitches(pitchRows);
      })
      .catch((reason) => setError(playFailure(reason, "authRequired", protectedError)));
  }, [api, pitchApi, placesApi, protectedError, watchMode]);

  const communities =
    me?.communities.filter(
      (membership) => membership.role === "FOUNDER" || membership.role === "COACH",
    ) ?? [];

  const effectiveCommunity =
    selectedCommunity ??
    (communities.some(({ id }) => id === playPrefill.communityId) ? playPrefill.communityId : "");

  async function submitWatch(value: WatchEventFormValue) {
    if (!value.placeId || pending) return;
    setPending(true);
    setError("");
    let createdEventId = "";
    try {
      if (createdWatchId) {
        if (pendingPoster) {
          await eventApi.uploadCulturalPoster(createdWatchId, pendingPoster, pendingPoster.type);
          setPendingPoster(null);
        }
        if (pendingTeamOneLogo) {
          await eventApi.uploadMatchLogo(
            createdWatchId,
            "teamOne",
            pendingTeamOneLogo,
            pendingTeamOneLogo.type,
          );
          setPendingTeamOneLogo(null);
        }
        if (pendingTeamTwoLogo) {
          await eventApi.uploadMatchLogo(
            createdWatchId,
            "teamTwo",
            pendingTeamTwoLogo,
            pendingTeamTwoLogo.type,
          );
          setPendingTeamTwoLogo(null);
        }
        navigate(`/events/${createdWatchId}`, {
          state: successNavigationState("Watch event created."),
        });
        return;
      }
      const created = await eventApi.create({
        communityId: null,
        placeId: value.placeId,
        repeatWeeks: 0,
        type: "WATCH",
        title: value.title,
        description: value.description,
        startsAt: value.startsAt,
        endsAt: value.endsAt,
        timezone: deviceTimezone(),
        venueName: null,
        address: null,
        capacity: value.capacity,
        waitlistEnabled: true,
        entryFeeMinor: 0,
        currency: "TND",
        play: null,
        watch: value.watch,
      });
      createdEventId = created.id;
      setCreatedWatchId(created.id);
      setPendingPoster(value.posterFile);
      setPendingTeamOneLogo(value.teamOneLogoFile);
      setPendingTeamTwoLogo(value.teamTwoLogoFile);
      if (value.posterFile) {
        try {
          await eventApi.uploadCulturalPoster(created.id, value.posterFile, value.posterFile.type);
        } catch {
          setError("The event was created, but its selected media could not be uploaded.");
          return;
        }
        setPendingPoster(null);
      }
      if (value.teamOneLogoFile) {
        await eventApi.uploadMatchLogo(
          created.id,
          "teamOne",
          value.teamOneLogoFile,
          value.teamOneLogoFile.type,
        );
        setPendingTeamOneLogo(null);
      }
      if (value.teamTwoLogoFile) {
        await eventApi.uploadMatchLogo(
          created.id,
          "teamTwo",
          value.teamTwoLogoFile,
          value.teamTwoLogoFile.type,
        );
        setPendingTeamTwoLogo(null);
      }
      navigate(`/events/${created.id}`, {
        state: successNavigationState("Watch event created."),
      });
    } catch (reason) {
      setError(
        createdEventId
          ? "The event was created, but its selected media could not be uploaded."
          : protectedError(reason, "Unable to create Watch event"),
      );
    } finally {
      setPending(false);
    }
  }

  async function retryPoster() {
    if (
      !createdWatchId ||
      (!pendingPoster && !pendingTeamOneLogo && !pendingTeamTwoLogo) ||
      pending
    )
      return;
    setPending(true);
    setError("");
    try {
      if (pendingPoster) {
        await eventApi.uploadCulturalPoster(createdWatchId, pendingPoster, pendingPoster.type);
        setPendingPoster(null);
      }
      if (pendingTeamOneLogo) {
        await eventApi.uploadMatchLogo(
          createdWatchId,
          "teamOne",
          pendingTeamOneLogo,
          pendingTeamOneLogo.type,
        );
        setPendingTeamOneLogo(null);
      }
      if (pendingTeamTwoLogo) {
        await eventApi.uploadMatchLogo(
          createdWatchId,
          "teamTwo",
          pendingTeamTwoLogo,
          pendingTeamTwoLogo.type,
        );
        setPendingTeamTwoLogo(null);
      }
      navigate(`/events/${createdWatchId}`, {
        state: successNavigationState("Watch event created."),
      });
    } catch {
      setError("The event was created, but its selected media could not be uploaded.");
    } finally {
      setPending(false);
    }
  }

  async function submitPlay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const device = detectDeviceTimezone();
    if (device.kind === "unavailable") {
      setError(playText("deviceTimeUnavailable"));
      return;
    }
    const startsValue = String(data.get("startsAt") ?? "");
    const startsAt = resolvePlayScheduleTime(
      startsValue,
      device.timezone,
      playPrefill.startsAt,
      searchParams.get("startsAt"),
    );
    const endsValue = String(data.get("endsAt") ?? "");
    const endsAt = endsValue
      ? resolvePlayScheduleTime(
          endsValue,
          device.timezone,
          playPrefill.endsAt,
          searchParams.get("endsAt"),
        )
      : null;
    if (startsAt.kind !== "OK" || (endsAt && endsAt.kind !== "OK")) {
      setError(playText("invalidLocalTime"));
      return;
    }
    if (Date.parse(startsAt.iso) <= Date.now()) {
      setError(playText("startInPast"));
      return;
    }
    const refereeUsername = String(data.get("refereeUsername") ?? "").trim();
    const refereeHandle = refereeUsername.replace(/^@/, "").toLowerCase();
    if (refereeUsername && !refereeUsernameSchema.safeParse(refereeUsername).success) {
      setError("");
      setRefereeError(playText("refereeHandleInvalid"));
      return;
    }
    const refereeSelf = data.get("refereeSelf") === "on";
    const frequency = playDisplayFrequencySchema.safeParse(data.get("displayFrequency"));
    const timezone = playPrefill.pitchBookingId ? playPrefill.timeZone : device.timezone;
    const placeId = String(data.get("placeId") || "").trim() || null;
    const venueName = placeId ? null : String(data.get("venueName") || "").trim() || null;
    const address = placeId ? null : String(data.get("address") || "").trim() || null;
    if (!placeId && !address) {
      setError(playText("playVenueRequired"));
      return;
    }
    const pinLatitude = data.get("venueLatitude");
    const pinLongitude = data.get("venueLongitude");
    const venuePin =
      !placeId && pinLatitude && pinLongitude
        ? { latitude: Number(pinLatitude), longitude: Number(pinLongitude) }
        : null;
    const submittedVisibility = data.get("visibility") === "PRIVATE" ? "PRIVATE" : "OPEN";
    const shareTargetId = String(data.get("shareTargetId") ?? "");
    if (submittedVisibility === "OPEN" && shareGroup !== "EVERYONE" && !shareTargetId) {
      setError(playText("playShareChooseTarget"));
      return;
    }
    const venueCountryCode = placeId
      ? pitches.find((pitch) => pitch.place.id === placeId)?.place.countryCode
      : address
        ? countryFromVenueAddress(address, language)
        : null;
    const pitchSurface = playPitchSurfaceSchema.safeParse(data.get("pitchSurface"));
    if (!pitchSurface.success) return;
    const currency = cashCurrencySchema.parse(data.get("pitchCurrency") ?? "TND");
    const amount = String(data.get("pitchAmount") ?? "")
      .trim()
      .replace(",", ".");
    const exponent = currencyMinorUnitExponent[currency];
    const amountMinor = amount ? Math.round(Number(amount) * 10 ** exponent) : undefined;
    if (
      requiresContribution &&
      amount &&
      (!/^\d+(?:\.\d+)?$/.test(amount) ||
        (amount.split(".")[1]?.length ?? 0) > exponent ||
        !amountMinor ||
        amountMinor > 100_000_000)
    ) {
      setError(playText("pitchContributionInvalid"));
      return;
    }
    setPending(true);
    setError("");
    setRefereeError("");

    try {
      const created = await eventApi.create({
        title: String(data.get("title")),
        description: String(data.get("description")) || null,
        startsAt: startsAt.iso,
        endsAt: endsAt?.iso ?? null,
        timezone,
        capacity: data.get("capacity") ? Number(data.get("capacity")) : null,
        waitlistEnabled: true,
        entryFeeMinor: 0,
        currency: "TND",
        communityId: String(data.get("communityId") || "") || null,
        placeId,
        pitchBookingId: playPrefill.pitchBookingId || null,
        repeatWeeks: 0,
        type: "PLAY",
        venueName,
        address,
        play: {
          pitchSurface: pitchSurface.data,
          ...(frequency.success && { displayFrequency: frequency.data }),
          ...(submittedVisibility === "OPEN" && {
            audience:
              shareGroup === "EVERYONE"
                ? { kind: "EVERYONE" }
                : { kind: shareGroup, targetId: shareTargetId },
            ...(data.get("shareToHomeNow") === "on" && { shareToHomeNow: true }),
          }),
          ...(venueCountryCode && { venueCountryCode }),
          ...(venuePin && { venuePin }),
          pitchContribution: requiresContribution
            ? { kind: "PAID", ...(amountMinor ? { amountMinor, currency } : {}) }
            : { kind: "FREE" },
          skillLevel: String(data.get("skillLevel")) as "MIXED",
          format: footballFormatSchema.parse(data.get("format")),
          visibility: submittedVisibility,
          reconfirmationEnabled: data.get("reconfirmation") === "on",
          // The picker sends Yourself or a username, never both.
          ...(refereeSelf
            ? { refereeSelf: true }
            : refereeUsername
              ? { refereeUsername: refereeHandle }
              : {}),
        },
        watch: null,
      });
      navigate(`/events/${created.id}`, {
        state: successNavigationState(playText("gameCreated")),
      });
    } catch (reason) {
      // A refused handle is corrected beside the referee input; anything else is a general publish failure.
      const code = reason instanceof HoomaApiError ? reason.code : undefined;
      if (refereeUsername && code === "OFFICIATING_OFFICIAL_NOT_ELIGIBLE")
        setRefereeError(playText("refereeHandleIneligible", { username: refereeHandle }));
      else setError(playFailure(reason, "createGameError", protectedError));
    } finally {
      setPending(false);
    }
  }

  if (!me && error)
    return (
      <div className="hooma-lane--content">
        <section className="panel">
          <p className="error">{error}</p>
        </section>
      </div>
    );

  if (watchMode) {
    return (
      <div className="hooma-lane--content">
        <section className="watch-event-form-page">
          <header className="watch-event-form-page__header">
            <p className="eyebrow">WATCH</p>
            <h1>Create Event</h1>
            <p>Create a Match watch night or a Cultural event at one approved Place.</p>
          </header>
          {!places.length ? (
            <div className="panel">
              <p className="status">
                An approved Place is required before a Watch event can be created.
              </p>
              <a href="/places/new">Add a Place</a>
            </div>
          ) : (
            <WatchEventForm
              places={places}
              initialKind={initialWatchKind}
              initialPlaceId={initialPlaceId}
              submitLabel="Publish Watch Event"
              pending={pending}
              onSubmit={submitWatch}
            />
          )}
          {error ? <p className="error">{error}</p> : null}
          {createdWatchId &&
          (pendingPoster || pendingTeamOneLogo || pendingTeamTwoLogo) &&
          error ? (
            <button type="button" disabled={pending} onClick={() => void retryPoster()}>
              {pending ? "Retrying…" : "Retry media"}
            </button>
          ) : null}
        </section>
      </div>
    );
  }

  if (!ready) return <PlayCatalogPending />;

  const format = footballFormatSchema.parse(pickedFormat || playPrefill.format || "FIVE_V_FIVE");

  const errorStep =
    refereeError || error === playText("pitchContributionInvalid")
      ? "extras"
      : error === playText("playShareChooseTarget")
        ? "who"
        : error === playText("playVenueRequired")
          ? "where"
          : error === playText("startInPast") || error === playText("invalidLocalTime")
            ? "when"
            : undefined;

  const scheduleFields = (
    <PlayWhenField
      defaultStart={playPrefill.startsAt}
      defaultEnd={playPrefill.endsAt}
      active={step === "when"}
    />
  );

  return (
    <div className="hooma-lane--content">
      <section className="play-create-game">
        <h2>{t("createGame")}</h2>
        <form className="event-form play-create" onSubmit={submitPlay}>
          <PlayStepFlow
            errorStep={errorStep}
            onStepChange={setStep}
            onExit={() => (window.history.length > 1 ? navigate(-1) : navigate("/play"))}
            summary={<PlaySummary />}
            alert={
              error && error !== playText("playVenueRequired") ? (
                <p role="alert" className="error">
                  {error}
                </p>
              ) : null
            }
            publish={
              <button
                className="event-form__primary-action"
                type="submit"
                disabled={pending}
                aria-busy={pending}
              >
                {pending ? t("publishing") : t("publishGame")}
              </button>
            }
          >
            {playPrefill.isPlayAgain ? (
              <PlayStep id="when" title={t("stepWhenTitle")}>
                <p className="muted">{t("playAgainChooseTime")}</p>
                {scheduleFields}
              </PlayStep>
            ) : null}
            <PlayStep id="where" title={t("wherePlaying")}>
              <PlayVenuePicker
                pitches={pitches}
                initialPlaceId={playPrefill.placeId}
                initialManualVenue={replayPrefill?.manualVenue}
              />
              {error === playText("playVenueRequired") ? (
                <p role="alert" className="error">
                  {error}
                </p>
              ) : null}
            </PlayStep>
            {!playPrefill.isPlayAgain ? (
              <PlayStep id="when" title={t("stepWhenTitle")}>
                {scheduleFields}
                {playPrefill.pitchBookingId && playPrefill.startsAt ? (
                  <p className="muted">{t("bookedTimePrefilled")}</p>
                ) : null}
              </PlayStep>
            ) : null}
            <PlayStep id="match" title={t("stepMatchTitle")}>
              <fieldset className="play-create__group">
                <legend>{t("format")}</legend>
                <div className="play-create__tiles play-create__tiles--formats">
                  {FOOTBALL_FORMATS.map((option) => (
                    <label key={option} className="play-create__choice">
                      <input
                        type="radio"
                        name="format"
                        value={option}
                        defaultChecked={option === (playPrefill.format || "FIVE_V_FIVE")}
                        onChange={() => setPickedFormat(option)}
                      />
                      <BallIcon />
                      <strong dir="ltr">{footballFormatLabel(option)}</strong>
                      <small>
                        {t("formatPlayerTotal", {
                          count: FOOTBALL_FORMAT_PLAYER_COUNTS[option] * 2,
                        })}
                      </small>
                    </label>
                  ))}
                </div>
              </fieldset>
              <PlayChoices
                legend={t("pitchSurface")}
                name="pitchSurface"
                layout="rail surfaces"
                required
                defaultValue={playPrefill.pitchSurface}
                options={SURFACE_ORDER.map((surface) => ({
                  value: surface,
                  label: t(`pitchSurface_${surface}`),
                  icon: surfaceIcon(surface),
                }))}
              />
              <PlayChoices
                legend={t("skill")}
                name="skillLevel"
                layout="four"
                defaultValue={playPrefill.skillLevel || "MIXED"}
                options={(
                  [
                    ["MIXED", "mixed", 3],
                    ["BEGINNER", "beginner", 1],
                    ["INTERMEDIATE", "intermediate", 2],
                    ["ADVANCED", "advanced", 3],
                  ] as const
                ).map(([value, key, level]) => ({
                  value,
                  label: t(key),
                  icon: (
                    <span className="play-create__signal" aria-hidden="true">
                      {[1, 2, 3].map((bar) => (
                        <i key={bar} data-on={bar <= level} />
                      ))}
                    </span>
                  ),
                }))}
              />
              <PlayCapacityStepper
                defaultValue={playPrefill.capacity}
                format={{
                  label: footballFormatLabel(format),
                  players: FOOTBALL_FORMAT_PLAYER_COUNTS[format] * 2,
                  picked: Boolean(pickedFormat),
                }}
              />
            </PlayStep>
            <PlayStep id="who" title={t("stepWhoTitle")}>
              <PlayVisibilityField
                defaultValue={defaultVisibility}
                onVisibilityChange={(next) => {
                  setVisibility(next);
                  if (next === "PRIVATE") setShareGroup("EVERYONE");
                }}
              />
              {visibility === "OPEN" ? (
                <>
                  <PlayShareWithField
                    kind={shareGroup}
                    onKindChange={setShareGroup}
                    enabled={Boolean(me)}
                  />
                  <label className="play-reconfirmation-field">
                    <input type="checkbox" name="shareToHomeNow" />
                    <span>
                      <strong>{t("homeNowShare")}</strong>
                    </span>
                  </label>
                </>
              ) : null}
              <PlayReconfirmationField
                compact
                defaultChecked={replayPrefill?.reconfirmationEnabled ?? false}
              />
              {communities.length ? (
                <PlayChoices
                  legend={t("hoomaCommunity")}
                  name="communityId"
                  layout="rail"
                  value={effectiveCommunity ?? ""}
                  onChange={setSelectedCommunity}
                  options={[
                    { value: "", label: t("noCommunity") },
                    ...communities.map(({ id, name }) => ({ value: id, label: name })),
                  ]}
                />
              ) : null}
              <label>
                <span>
                  {t("gameTitle")} <small>({t("optional")})</small>
                </span>
                <input name="title" maxLength={220} defaultValue={playPrefill.title} />
              </label>
              <label>
                <span>
                  {t("description")} <small>({t("optional")})</small>
                </span>
                <textarea
                  name="description"
                  rows={2}
                  placeholder={t("descriptionHint")}
                  defaultValue={playPrefill.description}
                />
              </label>
            </PlayStep>
            <PlayStep id="extras" title={t("stepExtraTitle")}>
              <PlayChoices
                legend={t("playMatchFrequency")}
                layout="four"
                name="displayFrequency"
                defaultValue={replayPrefill?.displayFrequency ?? "CURRENT"}
                options={playDisplayFrequencySchema.options.map((option) => ({
                  value: option,
                  label: t(`playFrequency_${option}`),
                }))}
              >
                <small className="muted">{t("playFrequencyHint")}</small>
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
              <PlayChoices
                legend={t("pitchContribution")}
                layout="segments-two"
                name="pitchCost"
                value={requiresContribution ? "paid" : "free"}
                onChange={(next) => setRequiresContribution(next === "paid")}
                options={[
                  { value: "free", label: t("pitchContributionFree") },
                  { value: "paid", label: t("pitchContributionPaid") },
                ]}
              />
              {requiresContribution ? (
                <div className="play-cost">
                  <label>
                    <span className="play-hidden">{t("pitchContributionAmount")}</span>
                    <input
                      className="play-create__amount"
                      name="pitchAmount"
                      inputMode="decimal"
                      maxLength={14}
                      defaultValue={
                        replayContribution?.kind === "PAID" &&
                        replayContribution.amountMinor != null
                          ? String(
                              replayContribution.amountMinor /
                                10 **
                                  currencyMinorUnitExponent[replayContribution.currency ?? "TND"],
                            )
                          : undefined
                      }
                    />
                  </label>
                  <PlayChoices
                    legend={t("pitchContributionCurrency")}
                    layout="segments-three"
                    name="pitchCurrency"
                    defaultValue={
                      replayContribution?.kind === "PAID"
                        ? (replayContribution.currency ?? "TND")
                        : "TND"
                    }
                    options={supportedCashCurrencies.map((currency) => ({
                      value: currency,
                      label: currency,
                    }))}
                  />
                </div>
              ) : null}
            </PlayStep>
          </PlayStepFlow>
        </form>
      </section>
    </div>
  );
}
