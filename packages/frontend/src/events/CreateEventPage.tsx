import { PlayCatalogPending } from "./PlayCatalogPending";
import { playFailure, playText } from "./play-copy";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  FOOTBALL_FORMATS,
  footballFormatLabel,
  footballFormatSchema,
  type MeResponse,
  type PlayEventVisibility,
  type WatchEventKind,
} from "@hooma/contracts";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import type { PublicPitch } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { GameLocationPicker } from "../game-location/GameLocationPicker";
import { successNavigationState } from "../interaction-feedback";
import { createPlacesApi } from "../places/api";
import { createPitchApi } from "../pitch/api";
import { PlayCreateRefereeField } from "./PlayCreateRefereeField";
import { PlayReconfirmationField } from "./PlayReconfirmationField";
import { PlayVisibilityField } from "./PlayVisibilityField";
import { detectDeviceTimezone, deviceTimezone } from "../time/device-timezone";
import { playEventPrefillFromSearch, resolvePlayScheduleTime } from "./play-event-prefill";
import { useEventApi } from "./useEventApi";
import { WatchEventForm, type WatchEventFormValue } from "./WatchEventForm";

export function CreateEventPage() {
  const { t, ready } = useHoomaTranslation("play");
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
  const playPrefill = useMemo(
    () => playEventPrefillFromSearch(searchParams, watchMode),
    [searchParams, watchMode],
  );
  const [selectedCommunity, setSelectedCommunity] = useState<string>();
  const [repeating, setRepeating] = useState(false);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [places, setPlaces] = useState<PublicPlaceSummary[]>([]);
  const [pitches, setPitches] = useState<PublicPitch[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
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
    (playPrefill.communityId || (playPrefill.pitchBookingId ? "" : (communities[0]?.id ?? "")));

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
    const refereeUsername = String(data.get("refereeUsername") ?? "").trim();
    const repeatWeeks = playPrefill.pitchBookingId ? 0 : Number(data.get("repeatWeeks") || 0);
    const timezone = playPrefill.pitchBookingId ? playPrefill.timeZone : device.timezone;
    const placeId = String(data.get("placeId") || "").trim() || null;
    const venueName = placeId ? null : String(data.get("venueName") || "").trim() || null;
    const address = placeId ? null : String(data.get("address") || "").trim() || null;
    setPending(true);
    setError("");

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
        repeatWeeks,
        type: "PLAY",
        venueName,
        address,
        play: {
          pitchType: String(data.get("pitchType")) as "FIVE_A_SIDE",
          skillLevel: String(data.get("skillLevel")) as "MIXED",
          format: footballFormatSchema.parse(data.get("format")),
          visibility: String(data.get("visibility")) as PlayEventVisibility,
          reconfirmationEnabled: data.get("reconfirmation") === "on",
          ...(refereeUsername && { refereeUsername }),
        },
        watch: null,
      });
      navigate(`/events/${created.id}`, { state: successNavigationState(playText("gameCreated")) });
    } catch (reason) {
      setError(playFailure(reason, "createGameError", protectedError));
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

  const scheduleFields = (
    <div className="form-grid">
      <label>
        {t("starts")}
        <input name="startsAt" type="datetime-local" required defaultValue={playPrefill.startsAt} />
      </label>
      <label>
        {t("ends")}
        <input name="endsAt" type="datetime-local" defaultValue={playPrefill.endsAt} />
      </label>
    </div>
  );

  return (
    <div className="hooma-lane--content">
      <section className="play-create-game">
        <p className="eyebrow">PLAY</p>
        <h2>{t("createGame")}</h2>
        {!communities.length && !playPrefill.pitchBookingId ? (
          <p className="status">{t("communityRole")}</p>
        ) : (
          <form className="event-form panel" onSubmit={submitPlay}>
            {playPrefill.isPlayAgain ? (
              <>
                <p className="muted">{t("playAgainChooseTime")}</p>
                {scheduleFields}
              </>
            ) : null}
            <label>
              {t("hoomaCommunity")}
              <select
                name="communityId"
                required={!playPrefill.pitchBookingId}
                value={effectiveCommunity}
                onChange={(event) => setSelectedCommunity(event.target.value)}
              >
                {playPrefill.pitchBookingId ? <option value="">{t("bookingOnly")}</option> : null}
                {communities.map((community) => (
                  <option value={community.id} key={community.id}>
                    {community.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("gameTitle")}
              <input name="title" required defaultValue={playPrefill.title} />
            </label>
            <label>
              {t("description")}
              <textarea name="description" rows={4} defaultValue={playPrefill.description} />
            </label>
            {!playPrefill.isPlayAgain ? scheduleFields : null}
            {playPrefill.pitchBookingId && playPrefill.startsAt ? (
              <p className="muted">{t("bookedTimePrefilled")}</p>
            ) : null}
            <div className="form-grid">
              <label>
                {t("capacity")}
                <input
                  name="capacity"
                  type="number"
                  min="1"
                  max="1000"
                  defaultValue={playPrefill.capacity}
                />
              </label>
              <label>
                {t("format")}
                <select name="format" defaultValue={playPrefill.format || "FIVE_V_FIVE"}>
                  {FOOTBALL_FORMATS.map((option) => (
                    <option key={option} value={option}>
                      {footballFormatLabel(option)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="form-grid">
              <label>
                {t("pitchType")}
                <select name="pitchType" defaultValue={playPrefill.pitchType || "FIVE_A_SIDE"}>
                  <option value="FIVE_A_SIDE">{t("fiveAside")}</option>
                  <option value="SEVEN_A_SIDE">{t("sevenAside")}</option>
                  <option value="ELEVEN_A_SIDE">{t("elevenAside")}</option>
                  <option value="FUTSAL">Futsal</option>
                  <option value="STREET">{t("street")}</option>
                  <option value="OTHER">{t("other")}</option>
                </select>
              </label>
              <label>
                {t("skill")}
                <select name="skillLevel" defaultValue={playPrefill.skillLevel || "MIXED"}>
                  <option value="MIXED">{t("mixed")}</option>
                  <option value="BEGINNER">{t("beginner")}</option>
                  <option value="INTERMEDIATE">{t("intermediate")}</option>
                  <option value="ADVANCED">{t("advanced")}</option>
                </select>
              </label>
            </div>
            <PlayVisibilityField
              defaultValue={playPrefill.visibility === "PRIVATE" ? "PRIVATE" : "OPEN"}
            />
            <PlayReconfirmationField />
            {playPrefill.pitchBookingId ? null : (
              <label>
                {t("repeat")}
                <select
                  name="repeatWeeks"
                  defaultValue="0"
                  onChange={(event) => setRepeating(event.target.value !== "0")}
                >
                  <option value="0">{t("once")}</option>
                  <option value="3">{t("repeatGames", { count: 4 })}</option>
                  <option value="7">{t("repeatGames", { count: 8 })}</option>
                  <option value="11">{t("repeatGames", { count: 12 })}</option>
                </select>
                <small className="muted">{t("repeatHelp")}</small>
              </label>
            )}
            <PlayCreateRefereeField
              key={me?.id}
              communityId={effectiveCommunity}
              pitchBookingId={playPrefill.pitchBookingId}
              busy={pending}
              repeating={repeating}
            />
            <GameLocationPicker play pitches={pitches} initialPlaceId={playPrefill.placeId} />
            <p className="muted">{t("freeEntry")}</p>
            <button
              className="event-form__primary-action"
              type="submit"
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? t("publishing") : t("publishGame")}
            </button>
            {error ? <p className="error">{error}</p> : null}
          </form>
        )}
      </section>
    </div>
  );
}
