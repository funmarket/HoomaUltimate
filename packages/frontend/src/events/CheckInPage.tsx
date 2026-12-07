import { useEffect, useRef, useState } from "react";
import { useHoomaFrontend } from "../context";
import { createBrowserDeviceLocation } from "../maps/device/browser-device-location";
import { createDeviceLocationSession } from "../maps/device/device-location-session";
import type { EventParticipationActions } from "./api";
import { useEventApi } from "./useEventApi";

export function CheckInPage({ eventId }: { readonly eventId: string }) {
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
        if (active) setError(protectedError(reason, "Unable to load check-in state"));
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
    const device = createDeviceLocationSession(createBrowserDeviceLocation());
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
      setMessage(point ? "Checked in." : "Checked in without location.");
      const refreshed = await eventApi.myRsvp(eventId);
      if (!signal.aborted) setActions(refreshed.actions);
    } catch (reason) {
      if (!signal.aborted) setError(protectedError(reason, "Unable to check in"));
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
      ? `Check-in opens ${new Date(actions.checkInOpensAt).toLocaleString()}.`
      : actions?.checkInUnavailableReason === "CREATOR"
        ? "Event creators do not use participant check-in."
        : actions?.checkInUnavailableReason === "ALREADY_ATTENDED"
          ? "You are already checked in."
          : actions && !actions.canCheckIn
            ? "Check-in is not available for your current Event participation state."
            : "";

  return (
    <div className="hooma-lane--content">
      <section className="panel">
        <p className="eyebrow">CHECK-IN</p>
        <h2>Confirm you arrived</h2>
        <p>Location is optional. RSVP authority is always checked on the server.</p>
        <button
          type="button"
          disabled={loading || pending || !actions?.canCheckIn}
          onClick={() => void checkIn()}
        >
          {loading
            ? "Checking eligibility…"
            : pending
              ? "Checking in…"
              : actions?.attended
                ? "Checked in"
                : "Check in"}
        </button>
        {unavailable ? <p className="status">{unavailable}</p> : null}
        {message ? <p className="success">{message}</p> : null}
        {error ? <p className="error">{error}</p> : null}
      </section>
    </div>
  );
}
