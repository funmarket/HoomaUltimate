import { useMemo, useState, type FormEvent } from "react";
import { HoomaApiError } from "../http";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { pitchVenueLocalDateTimeToIso } from "./pitch-calendar-time";

type ResourceOption = { readonly resourceId: string; readonly name: string };

export function PitchAvailabilityWatchForm({
  placeId,
  resources,
  timeZone,
}: {
  readonly placeId: string;
  readonly resources: readonly ResourceOption[];
  readonly timeZone: string | null;
}) {
  const { transport, protectedError, authenticationHref } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const returnParams = new URLSearchParams(window.location.search);
  const initialResourceId = returnParams.get("watchResource");
  const [resourceId, setResourceId] = useState(
    resources.some((resource) => resource.resourceId === initialResourceId)
      ? initialResourceId!
      : (resources[0]?.resourceId ?? ""),
  );
  const [date, setDate] = useState(returnParams.get("watchDate") ?? "");
  const [startTime, setStartTime] = useState(returnParams.get("watchStart") ?? "");
  const [endTime, setEndTime] = useState(returnParams.get("watchEnd") ?? "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loginHref, setLoginHref] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    setLoginHref(null);
    const startsAt = pitchVenueLocalDateTimeToIso(`${date}T${startTime}`, timeZone);
    const endsAt = pitchVenueLocalDateTimeToIso(`${date}T${endTime}`, timeZone);
    if (startsAt.kind !== "OK" || endsAt.kind !== "OK") {
      setError(
        startsAt.kind === "AMBIGUOUS" || endsAt.kind === "AMBIGUOUS"
          ? "That time occurs twice because of the venue's clock change. Choose another time."
          : startsAt.kind === "NONEXISTENT" || endsAt.kind === "NONEXISTENT"
            ? "That time does not exist because of the venue's clock change. Choose another time."
            : "Enter a valid venue date and time.",
      );
      setSaving(false);
      return;
    }
    if (Date.parse(endsAt.iso) <= Date.parse(startsAt.iso)) {
      setError("End time must be after start time.");
      setSaving(false);
      return;
    }
    try {
      const result = await api.createAvailabilityWatch(placeId, resourceId, {
        startsAt: startsAt.iso,
        endsAt: endsAt.iso,
      });
      setMessage(
        result.kind === "CREATED"
          ? "You’ll be notified if this time opens. The watch does not reserve the field."
          : "You’re already watching this field time.",
      );
    } catch (reason) {
      setError(protectedError(reason, "Unable to watch this Pitch time"));
      if (reason instanceof HoomaApiError && reason.code === "AUTH_REQUIRED") {
        const query = new URLSearchParams({
          watchResource: resourceId,
          watchDate: date,
          watchStart: startTime,
          watchEnd: endTime,
        });
        setLoginHref(authenticationHref(`/pitch/${encodeURIComponent(placeId)}?${query}`));
      }
    } finally {
      setSaving(false);
    }
  }

  if (resources.length === 0) return null;

  return (
    <details className="pitch-availability-watch">
      <summary>Notify me if a field time opens</summary>
      <p className="muted">
        Choose an occupied time. We’ll notify you if it reopens; this does not reserve the field.
      </p>
      <form onSubmit={submit}>
        <label>
          Field
          <select
            aria-label="Watch field"
            value={resourceId}
            onChange={(event) => setResourceId(event.currentTarget.value)}
            required
          >
            {resources.map((resource) => (
              <option key={resource.resourceId} value={resource.resourceId}>
                {resource.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Date
          <input
            aria-label="Watch date"
            type="date"
            value={date}
            onChange={(event) => setDate(event.currentTarget.value)}
            required
          />
        </label>
        <div className="pitch-availability-watch__times">
          <label>
            Start time
            <input
              aria-label="Watch start time"
              type="time"
              value={startTime}
              onChange={(event) => setStartTime(event.currentTarget.value)}
              required
            />
          </label>
          <label>
            End time
            <input
              aria-label="Watch end time"
              type="time"
              value={endTime}
              onChange={(event) => setEndTime(event.currentTarget.value)}
              required
            />
          </label>
        </div>
        <small>{timeZone ? `Times use venue time · ${timeZone}` : "Times use UTC"}</small>
        <button type="submit" className="button button--secondary" disabled={saving}>
          {saving ? "Saving watch…" : "Watch this time"}
        </button>
      </form>
      {message ? (
        <p className="success" role="status">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {loginHref ? (
        <a className="pitch-availability-watch__signin" href={loginHref}>
          Sign in to watch this time
        </a>
      ) : null}
    </details>
  );
}
