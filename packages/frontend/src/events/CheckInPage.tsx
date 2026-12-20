import { PlayCatalogPending } from "./PlayCatalogPending";
import { playFailure, playText } from "./play-copy";
import { useHoomaTranslation } from "@hooma/ui";
import { useEffect, useRef, useState } from "react";
import { useHoomaFrontend } from "../context";
import { createDeviceLocation } from "../maps/device/create-device-location";
import { createDeviceLocationSession } from "../maps/device/device-location-session";
import type { EventParticipationActions } from "./api";
import { useEventApi } from "./useEventApi";

export function CheckInPage({ eventId }: { readonly eventId: string }) {
  const { t, ready, language } = useHoomaTranslation("play");
  const eventApi = useEventApi();
  const { protectedError } = useHoomaFrontend();
  const [actions, setActions] = useState<EventParticipationActions | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const submission = useRef<AbortController | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setPending(false);
    setActions(null);
    setMessage("");
    setError("");
    void eventApi
      .myRsvp(eventId)
      .then((result) => {
        if (active) setActions(result.actions);
      })
      .catch((reason) => {
        if (active) setError(playFailure(reason, "checkInLoadError", protectedError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      submission.current?.abort();
      submission.current = null;
    };
  }, [eventApi, eventId, protectedError]);

  async function checkIn() {
    if (!actions?.canCheckIn || submission.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    submission.current = controller;
    const device = createDeviceLocationSession(createDeviceLocation());
    setPending(true);
    setError("");
    setMessage("");
    try {
      const result = await device.acquire(
        { freshness: "FRESH_REQUIRED", maximumAgeMs: 0, timeoutMs: 10_000, highAccuracy: false },
        signal,
      );
      if (signal.aborted) return;
      const point = result.ok ? result.location.coordinates : undefined;
      await eventApi.checkIn(eventId, point?.latitude, point?.longitude, signal);
      if (signal.aborted) return;
      setMessage(point ? playText("checkInDone") : playText("checkInNoLocation"));
      const refreshed = await eventApi.myRsvp(eventId);
      if (!signal.aborted) setActions(refreshed.actions);
    } catch (reason) {
      if (!signal.aborted) setError(playFailure(reason, "checkInError", protectedError));
    } finally {
      device.dispose();
      if (submission.current === controller) {
        submission.current = null;
        setPending(false);
      }
    }
  }

  const unavailable =
    actions?.checkInUnavailableReason === "TOO_EARLY"
      ? t("checkInOpens", { date: new Date(actions.checkInOpensAt).toLocaleString(language) })
      : actions?.checkInUnavailableReason === "CREATOR"
        ? t("organizerNoCheckIn")
        : actions?.checkInUnavailableReason === "ALREADY_ATTENDED"
          ? t("checkedInAlready")
          : actions && !actions.canCheckIn
            ? t("checkInNotAllowed")
            : "";

  if (!ready) return <PlayCatalogPending />;
  if (actions?.checkInUnavailableReason === "ORGANIZER_RECORDS_PLAY_ATTENDANCE")
    return (
      <div className="hooma-lane--content">
        <p role="status">{t("playAttendanceOrganizer")}</p>
      </div>
    );

  return (
    <div className="hooma-lane--content">
      <section className="panel">
        <p className="eyebrow">CHECK-IN</p>
        <h2>{t("arrivedTitle")}</h2>
        <p>{t("locationOptionalRsvp")}</p>
        <button
          type="button"
          disabled={loading || pending || !actions?.canCheckIn}
          onClick={() => void checkIn()}
        >
          {loading
            ? t("checkEligibility")
            : pending
              ? t("checkingIn")
              : actions?.attended
                ? t("checkedIn")
                : t("checkIn")}
        </button>
        {unavailable ? <p className="status">{unavailable}</p> : null}
        {message ? <p className="success">{message}</p> : null}
        {error ? <p className="error">{error}</p> : null}
      </section>
    </div>
  );
}
