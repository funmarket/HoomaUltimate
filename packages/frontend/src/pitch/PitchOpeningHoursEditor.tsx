import { usePitchText } from "./use-pitch-text";
import { Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  PITCH_SCHEDULE_MAX_WINDOWS,
  pitchResourceScheduleReplaceSchema,
  type PitchResourceScheduleEntry,
  type PitchWeekday,
} from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import { createPitchApi } from "./api";
import { minuteLabel, minuteValue } from "./pitch-minutes";

type Props = {
  readonly placeId: string;
  readonly resourceId: string;
  readonly readOnly: boolean;
  /** Rental slot length of this field; used only for the bookable-slot preview. */
  readonly slotDurationMinutes: number;
  readonly onSaved: () => void;
};

type WindowDraft = { weekday: PitchWeekday; startTime: string; endTime: string };

const WEEKDAYS: readonly PitchWeekday[] = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
];

function toDrafts(entries: readonly PitchResourceScheduleEntry[]): WindowDraft[] {
  return [...entries]
    .sort(
      (a, b) =>
        WEEKDAYS.indexOf(a.weekday) - WEEKDAYS.indexOf(b.weekday) || a.startMinute - b.startMinute,
    )
    .map((entry) => ({
      weekday: entry.weekday,
      startTime: minuteLabel(entry.startMinute),
      endTime: minuteLabel(entry.endMinute),
    }));
}

function parseDrafts(drafts: readonly WindowDraft[]): PitchResourceScheduleEntry[] {
  const entries = drafts.map((draft) => {
    const startMinute = minuteValue(draft.startTime, false);
    const endMinute = minuteValue(draft.endTime, true);
    if (startMinute === null || endMinute === null) {
      throw new Error("Enter times as HH:MM; an end time of 24:00 is allowed.");
    }
    return { weekday: draft.weekday, startMinute, endMinute };
  });
  const parsed = pitchResourceScheduleReplaceSchema.safeParse(entries);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Check the opening hours.");
  }
  return parsed.data;
}

/** Whole rental slots that fit in a window; the server stays authoritative for bookability. */
function slotCount(draft: WindowDraft, slotDurationMinutes: number): number | null {
  const start = minuteValue(draft.startTime, false);
  const end = minuteValue(draft.endTime, true);
  if (start === null || end === null || end <= start || slotDurationMinutes <= 0) return null;
  return Math.floor((end - start) / slotDurationMinutes);
}

export function PitchOpeningHoursEditor({
  placeId,
  resourceId,
  readOnly,
  slotDurationMinutes,
  onSaved,
}: Props) {
  const { t, language } = usePitchText();
  const dayLabel = (day: PitchWeekday) =>
    new Intl.DateTimeFormat(language, { weekday: "long", timeZone: "UTC" }).format(
      new Date(Date.UTC(2024, 0, 1 + WEEKDAYS.indexOf(day))),
    );
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [drafts, setDrafts] = useState<WindowDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [copySource, setCopySource] = useState<PitchWeekday>("MONDAY");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoaded(false);
    setDrafts([]);
    setError("");
    setStatus("");
    void api
      .listSchedule(placeId, resourceId)
      .then((entries) => {
        if (!active) return;
        setDrafts(toDrafts(entries));
        setLoaded(true);
      })
      .catch((reason) => {
        if (active) setError(protectedError(reason, "Unable to load opening hours"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, placeId, protectedError, resourceId, reloadKey]);

  // While a save is pending the draft is frozen so the saved result matches what was submitted.
  const locked = readOnly || saving;

  function update(index: number, patch: Partial<WindowDraft>) {
    if (locked) return;
    setStatus("");
    setDrafts((rows) =>
      rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)),
    );
  }

  function copyToAllDays() {
    if (locked) return;
    setStatus("");
    const source = drafts.filter((row) => row.weekday === copySource);
    if (source.length * WEEKDAYS.length > PITCH_SCHEDULE_MAX_WINDOWS) {
      setError(
        `Copying would create more than ${PITCH_SCHEDULE_MAX_WINDOWS} windows. Remove some windows first.`,
      );
      return;
    }
    setError("");
    setDrafts(
      WEEKDAYS.flatMap((day) =>
        day === copySource ? source : source.map((row) => ({ ...row, weekday: day })),
      ),
    );
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || !loaded) return;
    setSaving(true);
    setError("");
    setStatus("");
    try {
      const saved = await api.replaceSchedule(placeId, resourceId, parseDrafts(drafts));
      setDrafts(toDrafts(saved));
      setStatus(t("hoursSaved"));
      onSaved();
    } catch (reason) {
      if (reason instanceof HoomaApiError && reason.code === "PITCH_ACTIVE_BOOKING_CONFLICT") {
        setError(
          "Active bookings fall outside these hours. Keep those times open or resolve the bookings first.",
        );
      } else if (reason instanceof Error && !(reason instanceof HoomaApiError)) {
        setError(reason.message);
      } else {
        setError(protectedError(reason, "Unable to save opening hours"));
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="status">{t("hoursLoading")}</p>;
  if (!loaded) {
    // A failed read must never leave a writable empty schedule that could overwrite saved hours.
    return (
      <div>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="button" className="pitch-btn" onClick={() => setReloadKey((key) => key + 1)}>
          Retry loading opening hours
        </button>
      </div>
    );
  }

  return (
    <form className="pitch-sheet-fields" onSubmit={(event) => void save(event)}>
      <h3>{t("weeklyHours")}</h3>
      <p className="muted">{t("hoursVenueHint")}</p>
      {readOnly ? <p className="muted">{t("hoursReadOnly")}</p> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {status ? (
        <p className="status" role="status">
          {status}
        </p>
      ) : null}
      <div className="pitch-sheet-fields">
        {drafts.length === 0 ? <p className="muted">{t("hoursEmpty")}</p> : null}
        {drafts.map((draft, index) => {
          const slots = slotCount(draft, slotDurationMinutes);
          return (
            <div className="pitch-row pitch-row--block" key={`${resourceId}-hours-${index}`}>
              <label>
                {t("dayLabel")}
                <select
                  value={draft.weekday}
                  disabled={locked}
                  onChange={(event) =>
                    update(index, { weekday: event.target.value as PitchWeekday })
                  }
                >
                  {WEEKDAYS.map((day) => (
                    <option key={day} value={day}>
                      {dayLabel(day)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="pitch-pair">
                <label>
                  {t("opens")}
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="08:00"
                    value={draft.startTime}
                    disabled={locked}
                    onChange={(event) => update(index, { startTime: event.target.value })}
                  />
                </label>
                <label>
                  {t("closes")}
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="23:00 or 24:00"
                    value={draft.endTime}
                    disabled={locked}
                    onChange={(event) => update(index, { endTime: event.target.value })}
                  />
                </label>
              </div>
              <span className="muted">
                {slots === null
                  ? ""
                  : `${slots} ${slotDurationMinutes}-minute slot${slots === 1 ? "" : "s"}`}
              </span>
              {!readOnly ? (
                <button
                  type="button"
                  className="pitch-remove"
                  disabled={locked}
                  aria-label={`Remove ${dayLabel(draft.weekday)} ${draft.startTime}-${draft.endTime}`}
                  onClick={() => {
                    setStatus("");
                    setDrafts((rows) => rows.filter((_, rowIndex) => rowIndex !== index));
                  }}
                >
                  <Trash2 size={20} />
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      {!readOnly ? (
        <>
          <div>
            <button
              type="button"
              className="pitch-btn"
              disabled={locked || drafts.length >= PITCH_SCHEDULE_MAX_WINDOWS}
              onClick={() => {
                setStatus("");
                setDrafts((rows) => [
                  ...rows,
                  { weekday: "MONDAY", startTime: "08:00", endTime: "23:00" },
                ]);
              }}
            >
              {t("addOpeningWindow")}
            </button>
          </div>
          <div className="pitch-sheet-fields">
            <label>
              {t("copyHoursFrom")}
              <select
                value={copySource}
                disabled={locked}
                onChange={(event) => setCopySource(event.target.value as PitchWeekday)}
              >
                {WEEKDAYS.map((day) => (
                  <option key={day} value={day}>
                    {dayLabel(day)}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="pitch-btn" disabled={locked} onClick={copyToAllDays}>
              {t("copyAllDays")}
            </button>
          </div>
          <button className="pitch-btn pitch-btn--primary" type="submit" disabled={saving}>
            {saving ? t("savingPitch") : t("saveHours")}
          </button>
        </>
      ) : null}
    </form>
  );
}
