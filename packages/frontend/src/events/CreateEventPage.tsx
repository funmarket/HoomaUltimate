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
import { PlayReconfirmationField } from "./PlayReconfirmationField";
import { PlayVisibilityField } from "./PlayVisibilityField";
import { detectDeviceTimezone, deviceTimezone } from "../time/device-timezone";
import {
  playEventPrefillFromSearch,
  resolvePlayRecurrenceZone,
  resolvePlayScheduleTime,
} from "./play-event-prefill";
import { useEventApi } from "./useEventApi";
import { WatchEventForm, type WatchEventFormValue } from "./WatchEventForm";

export function CreateEventPage() {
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
      .catch((reason) => setError(protectedError(reason, "Authentication required")));
  }, [api, pitchApi, placesApi, protectedError, watchMode]);

  const communities =
    me?.communities.filter(
      (membership) => membership.role === "FOUNDER" || membership.role === "COACH",
    ) ?? [];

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
      setError("Could not read your device’s local time. Try reopening HOOMA.");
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
      setError("Choose a different start or end time. That local time is invalid or occurs twice.");
      return;
    }
    const repeatWeeks = playPrefill.pitchBookingId ? 0 : Number(data.get("repeatWeeks") || 0);
    const timezone = playPrefill.pitchBookingId
      ? playPrefill.timeZone
      : resolvePlayRecurrenceZone(
          device.timezone,
          searchParams.get("timezone"),
          repeatWeeks,
          startsValue === playPrefill.startsAt,
        );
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
        },
        watch: null,
      });
      navigate(`/events/${created.id}`, { state: successNavigationState("Game created.") });
    } catch (reason) {
      setError(protectedError(reason, "Unable to create game"));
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

  return (
    <div className="hooma-lane--content">
      <section>
        <p className="eyebrow">PLAY</p>
        <h2>Create a game</h2>
        {!communities.length && !playPrefill.pitchBookingId ? (
          <p className="status">
            You need Founder or Coach authority in a HOOMA community to create a community game.
          </p>
        ) : (
          <form className="event-form panel" onSubmit={submitPlay}>
            <label>
              HOOMA community
              <select
                name="communityId"
                required={!playPrefill.pitchBookingId}
                defaultValue={playPrefill.communityId || undefined}
              >
                {playPrefill.pitchBookingId ? (
                  <option value="">No community — just my reservation</option>
                ) : null}
                {communities.map((community) => (
                  <option value={community.id} key={community.id}>
                    {community.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Game title
              <input name="title" required defaultValue={playPrefill.title} />
            </label>
            <label>
              Description
              <textarea name="description" rows={4} defaultValue={playPrefill.description} />
            </label>
            <div className="form-grid">
              <label>
                Starts
                <input
                  name="startsAt"
                  type="datetime-local"
                  required
                  defaultValue={playPrefill.startsAt}
                />
              </label>
              <label>
                Ends
                <input name="endsAt" type="datetime-local" defaultValue={playPrefill.endsAt} />
              </label>
            </div>
            {playPrefill.pitchBookingId && playPrefill.startsAt ? (
              <p className="muted">Your booked field time is already filled in.</p>
            ) : null}
            <div className="form-grid">
              <label>
                Capacity
                <input
                  name="capacity"
                  type="number"
                  min="1"
                  max="1000"
                  defaultValue={playPrefill.capacity}
                />
              </label>
              <label>
                Format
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
                Pitch type
                <select name="pitchType" defaultValue={playPrefill.pitchType || "FIVE_A_SIDE"}>
                  <option value="FIVE_A_SIDE">5-a-side</option>
                  <option value="SEVEN_A_SIDE">7-a-side</option>
                  <option value="ELEVEN_A_SIDE">11-a-side</option>
                  <option value="FUTSAL">Futsal</option>
                  <option value="STREET">Street</option>
                  <option value="OTHER">Other</option>
                </select>
              </label>
              <label>
                Skill level
                <select name="skillLevel" defaultValue={playPrefill.skillLevel || "MIXED"}>
                  <option value="MIXED">Mixed</option>
                  <option value="BEGINNER">Beginner</option>
                  <option value="INTERMEDIATE">Intermediate</option>
                  <option value="ADVANCED">Advanced</option>
                </select>
              </label>
            </div>
            <PlayVisibilityField
              defaultValue={playPrefill.visibility === "PRIVATE" ? "PRIVATE" : "OPEN"}
            />
            <PlayReconfirmationField />
            {playPrefill.pitchBookingId ? null : (
              <label>
                Repeat
                <select name="repeatWeeks" defaultValue="0">
                  <option value="0">Just this game</option>
                  <option value="3">Every week, 4 games in total</option>
                  <option value="7">Every week, 8 games in total</option>
                  <option value="11">Every week, 12 games in total</option>
                </select>
                <small className="muted">
                  Each week is its own game at the same local time, with its own players and spots.
                </small>
              </label>
            )}
            <GameLocationPicker pitches={pitches} initialPlaceId={playPrefill.placeId} />
            <p className="muted">
              Paid game entry is intentionally disabled until Cash and Telegram Stars are wired into
              Payments.
            </p>
            <button
              className="event-form__primary-action"
              type="submit"
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? "Publishing…" : "Publish game"}
            </button>
            {error ? <p className="error">{error}</p> : null}
          </form>
        )}
      </section>
    </div>
  );
}
