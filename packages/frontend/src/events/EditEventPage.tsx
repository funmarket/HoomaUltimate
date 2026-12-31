import { countryCodeSchema } from "@hooma/contracts/countries";
import { HoomaBackIcon } from "@hooma/ui/shell";
import { PlayCatalogPending } from "./PlayCatalogPending";
import { playFailure, playText } from "./play-copy";
import { setInterfaceProduct, useHoomaTranslation } from "@hooma/ui";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { PlayEventVisibility } from "@hooma/contracts";
import { useHoomaFrontend } from "../context";
import { createEventApi, type PublicEvent } from "./api";
import { PlayManualVenueFields } from "./PlayManualVenueFields";
import { PlayReconfirmationField } from "./PlayReconfirmationField";
import { PlayVisibilityField } from "./PlayVisibilityField";
import "./play-theme.css";
import "./play-form.css";
import type { ManualVenue } from "./play-manual-venue";
import { WatchEventForm, type WatchEventFormValue } from "./WatchEventForm";

export function EditEventPage({ eventId }: { readonly eventId: string }) {
  const { t, ready } = useHoomaTranslation("play");
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createEventApi(transport), [transport]);
  const [event, setEvent] = useState<PublicEvent | null>(null);
  /** The name, address and map pin of an Other location game; null for a registered pitch. */
  const [venue, setVenue] = useState<ManualVenue | null>(null);
  const isPlayEvent = event?.id === eventId && event.type === "PLAY";
  useEffect(() => {
    if (isPlayEvent) void setInterfaceProduct("play").catch(() => undefined);
  }, [eventId, isPlayEvent]);
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void api
      .manage(eventId)
      .then((loaded) => {
        setEvent(loaded);
        setVenue(
          loaded.type === "PLAY" && !loaded.place
            ? {
                name: loaded.venueName ?? "",
                address: loaded.address ?? "",
                pin: loaded.venuePin ?? null,
                city: loaded.playDetails?.venueCity ?? null,
                countryCode: loaded.playDetails?.venueCountryCode ?? null,
              }
            : null,
        );
      })
      .catch((reason) => setError(protectedError(reason, "Unable to open Event settings")));
  }, [api, eventId, protectedError]);

  async function saveWatch(value: WatchEventFormValue) {
    if (!event || event.type !== "WATCH") return;
    setPending(true);
    setNotice("");
    setError("");
    try {
      const updated = await api.update(event.id, {
        title: value.title,
        description: value.description,
        startsAt: value.startsAt,
        endsAt: value.endsAt,
        capacity: value.capacity,
        watch: value.watch,
      });
      const matchFiles = event.watchDetails?.kind === "MATCH";
      if (matchFiles && value.teamOneLogoFile)
        await api.uploadMatchLogo(
          event.id,
          "teamOne",
          value.teamOneLogoFile,
          value.teamOneLogoFile.type,
        );
      else if (matchFiles && value.removeTeamOneLogo)
        await api.deleteMatchLogo(event.id, "teamOne");
      if (matchFiles && value.teamTwoLogoFile)
        await api.uploadMatchLogo(
          event.id,
          "teamTwo",
          value.teamTwoLogoFile,
          value.teamTwoLogoFile.type,
        );
      else if (matchFiles && value.removeTeamTwoLogo)
        await api.deleteMatchLogo(event.id, "teamTwo");
      if (
        matchFiles &&
        (value.teamOneLogoFile ||
          value.removeTeamOneLogo ||
          value.teamTwoLogoFile ||
          value.removeTeamTwoLogo)
      ) {
        setEvent(await api.manage(event.id));
      } else if (value.posterFile) {
        await api.uploadCulturalPoster(event.id, value.posterFile, value.posterFile.type);
        setEvent(await api.manage(event.id));
      } else if (value.removePoster) {
        await api.deleteCulturalPoster(event.id);
        setEvent(await api.manage(event.id));
      } else {
        setEvent(updated);
      }
      setNotice("Watch event saved.");
    } catch (reason) {
      setError(protectedError(reason, "Unable to save Watch event"));
    } finally {
      setPending(false);
    }
  }

  async function savePlay(eventForm: FormEvent<HTMLFormElement>) {
    eventForm.preventDefault();
    if (!event || event.type !== "PLAY") return;
    const data = new FormData(eventForm.currentTarget);
    const visibility = String(data.get("visibility")) as PlayEventVisibility;
    setPending(true);
    setNotice("");
    setError("");
    try {
      const reconfirmationEnabled = data.get("reconfirmation") === "on";
      // A registered pitch keeps its venue; an Other location game saves its name, address and pin together.
      const updated = await api.update(event.id, {
        ...(venue ? { venueName: venue.name.trim() || null, address: venue.address } : {}),
        play: {
          visibility,
          reconfirmationEnabled,
          ...(venue
            ? {
                venuePin: venue.pin,
                venueCity: venue.city?.trim() || null,
                venueCountryCode: countryCodeSchema.safeParse(venue.countryCode).data ?? null,
              }
            : {}),
        },
      });
      setEvent(updated);
      setNotice(playText("matchSettingsSaved"));
    } catch (reason) {
      setError(playFailure(reason, "saveVisibilityError", protectedError));
    } finally {
      setPending(false);
    }
  }

  async function deleteEvent() {
    if (!event || deleting) return;
    const surface = event.type === "WATCH" ? "Watch" : "Play";
    if (
      !window.confirm(
        event.type === "PLAY"
          ? playText("confirmDeleteMatch", { title: event.title })
          : `Delete ${event.title}? It will leave active ${surface} surfaces while participation history is preserved.`,
      )
    )
      return;
    setDeleting(true);
    setError("");
    try {
      await api.cancel(event.id);
      window.location.href = event.type === "WATCH" ? "/watch" : "/play";
    } catch (reason) {
      setError(
        protectedError(
          reason,
          event.type === "PLAY"
            ? playText("deleteMatchError")
            : `Unable to delete ${surface} event`,
        ),
      );
      setDeleting(false);
    }
  }

  if (!event)
    return error ? (
      <div className="hooma-lane--content">
        <p className="error">{error}</p>
      </div>
    ) : (
      <div className="hooma-lane--content">
        <p className="status">Loading Event settings…</p>
      </div>
    );

  if (event.type === "PLAY") {
    if (!ready) return <PlayCatalogPending />;
    return (
      <div className="hooma-lane--content">
        <section className="watch-event-form-page">
          <a className="hooma-back-link" href={`/events/${event.id}`}>
            <HoomaBackIcon />
            {t("backMatch")}
          </a>
          <header className="watch-event-form-page__header">
            <p className="eyebrow">{t("matchSettings")}</p>
            <h1>{t("editMatch")}</h1>
            <p>{t("matchPrivacyHelp")}</p>
          </header>
          <form className="play-form play-form--page panel" onSubmit={savePlay}>
            {venue ? (
              <fieldset className="play-group play-venue">
                <legend>{t("wherePlaying")}</legend>
                <PlayManualVenueFields value={venue} onChange={setVenue} />
              </fieldset>
            ) : null}
            <PlayVisibilityField
              defaultValue={event.playDetails?.visibility ?? "OPEN"}
              disabled={pending || deleting}
            />
            <PlayReconfirmationField
              defaultChecked={event.playDetails?.reconfirmationEnabled ?? false}
              disabled={pending || deleting}
            />
            <button
              className="event-form__primary-action"
              type="submit"
              disabled={pending || deleting}
            >
              {pending ? t("saving") : t("saveMatch")}
            </button>
          </form>
          {notice ? <p className="success">{notice}</p> : null}
          {error ? <p className="error">{error}</p> : null}
          <section className="entity-danger-zone event-danger-zone">
            <p className="eyebrow">{t("matchManagement")}</p>
            <h3>{t("deleteMatch")}</h3>
            <p>{t("deleteMatchHelp")}</p>
            <button
              type="button"
              disabled={deleting || pending}
              data-light-action="danger"
              onClick={() => void deleteEvent()}
            >
              {deleting ? t("deleting") : t("deleteMatch")}
            </button>
          </section>
        </section>
      </div>
    );
  }

  return (
    <div className="hooma-lane--content">
      <section className="watch-event-form-page">
        <a className="hooma-back-link" href={`/events/${event.id}`}>
          <HoomaBackIcon />
          Event
        </a>
        <header className="watch-event-form-page__header">
          <p className="eyebrow">WATCH EVENT SETTINGS</p>
          <h1>Edit Event</h1>
          <p>Update this Watch event without changing its published event type.</p>
        </header>
        <WatchEventForm
          places={[]}
          initialEvent={event}
          lockPlace
          submitLabel="Save Event"
          pending={pending}
          onSubmit={saveWatch}
        />
        {notice ? <p className="success">{notice}</p> : null}
        {error ? <p className="error">{error}</p> : null}
        <section className="entity-danger-zone event-danger-zone">
          <p className="eyebrow">EVENT MANAGEMENT</p>
          <h3>Delete Event</h3>
          <p>Remove this event from active Watch feeds while keeping its historical records.</p>
          <button
            type="button"
            disabled={deleting || pending}
            data-light-action="danger"
            onClick={() => void deleteEvent()}
          >
            {deleting ? "Deleting…" : "Delete Event"}
          </button>
        </section>
      </section>
    </div>
  );
}
