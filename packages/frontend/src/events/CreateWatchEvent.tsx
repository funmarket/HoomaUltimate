import type { WatchEventKind } from "@hooma/contracts";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useHoomaFrontend } from "../context";
import { successNavigationState } from "../interaction-feedback";
import { createPlacesApi } from "../places/api";
import { deviceTimezone } from "../time/device-timezone";
import { useEventApi } from "./useEventApi";
import { WatchEventForm, type WatchEventFormValue } from "./WatchEventForm";

export function CreateWatchEvent() {
  const eventApi = useEventApi();
  const { api, transport, protectedError } = useHoomaFrontend();
  const navigate = useNavigate();
  const placesApi = useMemo(() => createPlacesApi(transport), [transport]);
  const [searchParams] = useSearchParams();
  const initialWatchKind: WatchEventKind =
    searchParams.get("kind") === "CULTURAL" ? "CULTURAL" : "MATCH";
  const initialPlaceId = searchParams.get("placeId") ?? "";
  const [signedIn, setSignedIn] = useState(false);
  const [places, setPlaces] = useState<PublicPlaceSummary[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [createdWatchId, setCreatedWatchId] = useState("");
  const [pendingPoster, setPendingPoster] = useState<File | null>(null);
  const [pendingTeamOneLogo, setPendingTeamOneLogo] = useState<File | null>(null);
  const [pendingTeamTwoLogo, setPendingTeamTwoLogo] = useState<File | null>(null);

  useEffect(() => {
    setError("");
    void Promise.all([api.identity.me(), placesApi.list()])
      .then(([, placeRows]) => {
        setSignedIn(true);
        setPlaces(placeRows);
      })
      .catch((reason) => setError(protectedError(reason, "Authentication required")));
  }, [api, placesApi, protectedError]);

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

  if (!signedIn && error)
    return (
      <div className="hooma-lane--content">
        <section className="panel">
          <p className="error">{error}</p>
        </section>
      </div>
    );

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
        {createdWatchId && (pendingPoster || pendingTeamOneLogo || pendingTeamTwoLogo) && error ? (
          <button type="button" disabled={pending} onClick={() => void retryPoster()}>
            {pending ? "Retrying…" : "Retry media"}
          </button>
        ) : null}
      </section>
    </div>
  );
}
