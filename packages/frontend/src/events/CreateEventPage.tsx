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
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  FOOTBALL_FORMATS,
  ISO_3166_ALPHA_2_CODES,
  FOOTBALL_FORMAT_PLAYER_COUNTS,
  footballFormatLabel,
  footballFormatSchema,
  type MeResponse,
  type PlayEventVisibility,
  type WatchEventKind,
} from "@hooma/contracts";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import type { PublicPitch } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { searchLocations } from "../maps/location-api";
import { countryFromVenueAddress, countryFromVenueLookup } from "./play-venue-country";
import { GameLocationPicker } from "../game-location/GameLocationPicker";
import { successNavigationState } from "../interaction-feedback";
import { createPlacesApi } from "../places/api";
import { createPitchApi } from "../pitch/api";
import { PlayCreateRefereeField } from "./PlayCreateRefereeField";
import { PlayReconfirmationField } from "./PlayReconfirmationField";
import { PlayShareWithField } from "./PlayShareWithField";
import { PlayVisibilityField } from "./PlayVisibilityField";
import { detectDeviceTimezone, deviceTimezone } from "../time/device-timezone";
import { playEventPrefillFromSearch, resolvePlayScheduleTime } from "./play-event-prefill";
import { useEventApi } from "./useEventApi";
import { WatchEventForm, type WatchEventFormValue } from "./WatchEventForm";

export function CreateEventPage() {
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
  const playPrefill = useMemo(
    () => playEventPrefillFromSearch(searchParams, watchMode),
    [searchParams, watchMode],
  );
  const [selectedCommunity, setSelectedCommunity] = useState<string>();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [places, setPlaces] = useState<PublicPlaceSummary[]>([]);
  const [pitches, setPitches] = useState<PublicPitch[]>([]);
  const [pending, setPending] = useState(false);
  const [requiresContribution, setRequiresContribution] = useState(false);
  const defaultVisibility = playPrefill.visibility === "PRIVATE" ? "PRIVATE" : "OPEN";
  const [visibility, setVisibility] = useState<PlayEventVisibility>(defaultVisibility);
  const [shareGroup, setShareGroup] = useState<PlayShareGroup["kind"] | "EVERYONE">("EVERYONE");
  const [pitchCountry, setPitchCountry] = useState<string | null>(null);
  const [countryOverride, setCountryOverride] = useState<string | null>(null);
  const changeVenueCountry = useCallback((country: string | null) => {
    setPitchCountry(country);
    setCountryOverride(null);
  }, []);
  const [manualAddress, setManualAddress] = useState<string | null>(null);
  const [countryLookup, setCountryLookup] = useState<{
    address: string;
    pending: boolean;
    country: string | null;
  }>();
  const countryLookupRequest = useRef<AbortController | null>(null);
  useEffect(() => () => countryLookupRequest.current?.abort(), []);
  const changeManualAddress = useCallback((address: string | null) => {
    countryLookupRequest.current?.abort();
    setCountryLookup(undefined);
    setManualAddress(address);
  }, []);
  const addressQuery = manualAddress?.trim() ?? "";
  const literalCountry = useMemo(
    () => countryFromVenueAddress(addressQuery, language),
    [addressQuery, language],
  );
  const currentCountryLookup = countryLookup?.address === addressQuery ? countryLookup : undefined;
  const detectedCountry = pitchCountry ?? literalCountry ?? currentCountryLookup?.country ?? null;

  async function detectAddressCountry() {
    if (!addressQuery || addressQuery.length > 200 || currentCountryLookup?.pending) return;
    const request = new AbortController();
    countryLookupRequest.current?.abort();
    countryLookupRequest.current = request;
    setCountryLookup({ address: addressQuery, pending: true, country: null });
    let country = null;
    try {
      country = countryFromVenueLookup(
        await searchLocations(transport, addressQuery, request.signal),
      );
    } catch {
      // Lookup failure must not prevent entering the country or publishing the match.
    }
    if (!request.signal.aborted)
      setCountryLookup({ address: addressQuery, pending: false, country });
  }
  const countryNames = useMemo(
    () => new Intl.DisplayNames(language, { type: "region" }),
    [language],
  );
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
    const refereeUsername = String(data.get("refereeUsername") ?? "").trim();
    const frequency = playDisplayFrequencySchema.safeParse(data.get("displayFrequency"));
    const timezone = playPrefill.pitchBookingId ? playPrefill.timeZone : device.timezone;
    const placeId = String(data.get("placeId") || "").trim() || null;
    const venueName = placeId ? null : String(data.get("venueName") || "").trim() || null;
    const address = placeId ? null : String(data.get("address") || "").trim() || null;
    if (!placeId && (!venueName || !address)) {
      setError(playText("playVenueRequired"));
      return;
    }
    const submittedVisibility = data.get("visibility") === "PRIVATE" ? "PRIVATE" : "OPEN";
    const shareTargetId = String(data.get("shareTargetId") ?? "");
    if (submittedVisibility === "OPEN" && shareGroup !== "EVERYONE" && !shareTargetId) {
      setError(playText("playShareChooseTarget"));
      return;
    }
    const venueCountryCode = countryOverride ?? detectedCountry;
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
          }),
          ...(venueCountryCode && { venueCountryCode }),
          pitchContribution: requiresContribution
            ? { kind: "PAID", ...(amountMinor ? { amountMinor, currency } : {}) }
            : { kind: "FREE" },
          skillLevel: String(data.get("skillLevel")) as "MIXED",
          format: footballFormatSchema.parse(data.get("format")),
          visibility: submittedVisibility,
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
        <form className="event-form panel" onSubmit={submitPlay}>
          {playPrefill.isPlayAgain ? (
            <>
              <p className="muted">{t("playAgainChooseTime")}</p>
              {scheduleFields}
            </>
          ) : null}
          <GameLocationPicker
            play
            required
            pitches={pitches}
            initialPlaceId={playPrefill.placeId}
            onCountryChange={changeVenueCountry}
            onManualAddressChange={changeManualAddress}
          />
          <label>
            {t("venueCountry")}
            <select
              value={countryOverride ?? detectedCountry ?? ""}
              onChange={(event) => setCountryOverride(event.target.value || null)}
            >
              <option value="">{t("playCountryAutomatic")}</option>
              {ISO_3166_ALPHA_2_CODES.map((country) => (
                <option key={country} value={country}>
                  {countryNames.of(country) ?? country}
                </option>
              ))}
            </select>
          </label>
          {manualAddress !== null &&
          !literalCountry &&
          !countryOverride &&
          !currentCountryLookup?.country ? (
            <>
              <button
                type="button"
                className="hooma-outline-control hooma-action"
                disabled={
                  !addressQuery || addressQuery.length > 200 || currentCountryLookup?.pending
                }
                onClick={() => void detectAddressCountry()}
              >
                {t("playFindCountry")}
              </button>
              <small aria-live="polite">
                {currentCountryLookup && !currentCountryLookup.pending
                  ? t("playCountryNotFound")
                  : t("playCountryLookupNote")}
              </small>
            </>
          ) : null}
          {error === playText("playVenueRequired") ? (
            <p role="alert" className="error">
              {error}
            </p>
          ) : null}
          <label>
            {t("hoomaCommunity")}
            <select
              name="communityId"
              value={effectiveCommunity}
              onChange={(event) => setSelectedCommunity(event.target.value)}
            >
              <option value="">{t("optional")}</option>
              {communities.map((community) => (
                <option value={community.id} key={community.id}>
                  {community.name}
                </option>
              ))}
            </select>
          </label>
          {!playPrefill.isPlayAgain ? scheduleFields : null}
          <label>
            {t("gameTitle")} <small>{t("optional")}</small>
            <input name="title" maxLength={220} defaultValue={playPrefill.title} />
          </label>
          <label>
            {t("description")}
            <textarea name="description" rows={4} defaultValue={playPrefill.description} />
          </label>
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
                    {footballFormatLabel(option)} ·{" "}
                    {t("formatPlayerTotal", { count: FOOTBALL_FORMAT_PLAYER_COUNTS[option] * 2 })}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="form-grid">
            <label>
              {t("pitchSurface")}
              <select
                name="pitchSurface"
                required
                defaultValue={playPitchSurfaceSchema.safeParse(playPrefill.pitchSurface).data ?? ""}
              >
                <option value="" disabled>
                  {t("pitchSurfaceChoose")}
                </option>
                {playPitchSurfaceSchema.options.map((surface) => (
                  <option key={surface} value={surface}>
                    {t(`pitchSurface_${surface}`)}
                  </option>
                ))}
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
            defaultValue={defaultVisibility}
            onVisibilityChange={(next) => {
              setVisibility(next);
              if (next === "PRIVATE") setShareGroup("EVERYONE");
            }}
          />
          {visibility === "OPEN" ? (
            <PlayShareWithField
              kind={shareGroup}
              onKindChange={setShareGroup}
              enabled={Boolean(me)}
            />
          ) : null}
          <PlayReconfirmationField />
          <label>
            {t("playMatchFrequency")}
            <select name="displayFrequency" defaultValue="CURRENT">
              {playDisplayFrequencySchema.options.map((option) => (
                <option key={option} value={option}>
                  {t(`playFrequency_${option}`)}
                </option>
              ))}
            </select>
            <small className="muted">{t("playFrequencyHint")}</small>
          </label>
          <PlayCreateRefereeField
            key={me?.id}
            communityId={effectiveCommunity}
            pitchBookingId={playPrefill.pitchBookingId}
            busy={pending}
          />
          <label>
            {t("pitchContribution")}
            <select
              value={requiresContribution ? "paid" : "free"}
              onChange={(event) => setRequiresContribution(event.target.value === "paid")}
            >
              <option value="free">{t("pitchContributionFree")}</option>
              <option value="paid">{t("pitchContributionPaid")}</option>
            </select>
          </label>
          {requiresContribution ? (
            <div className="form-grid">
              <label>
                {t("pitchContributionAmount")}
                <input name="pitchAmount" inputMode="decimal" maxLength={14} />
              </label>
              <label>
                {t("pitchContributionCurrency")}
                <select name="pitchCurrency" defaultValue="TND">
                  {supportedCashCurrencies.map((currency) => (
                    <option key={currency} value={currency}>
                      {currency}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}
          <button
            className="event-form__primary-action"
            type="submit"
            disabled={pending}
            aria-busy={pending}
          >
            {pending ? t("publishing") : t("publishGame")}
          </button>
          {error && error !== playText("playVenueRequired") ? (
            <p className="error">{error}</p>
          ) : null}
        </form>
      </section>
    </div>
  );
}
