import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import {
  pitchResourceScheduleReplaceSchema,
  pitchWeekdaySchema,
  type PitchResourceScheduleEntry,
  type PitchWeekday,
} from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { minuteLabel, minuteValue } from "./pitch-clock";

type OpeningPeriod = { readonly start: string; readonly end: string };
type Draft = Readonly<Partial<Record<PitchWeekday, readonly OpeningPeriod[]>>>;

type Props = {
  readonly placeId: string;
  readonly resourceId: string;
  readonly name: string;
  readonly slotDurationMinutes: number;
  readonly venueTimeZone?: string | null;
  readonly onSaved: () => void;
  readonly onSavingChange: (saving: boolean) => void;
};

const weekdays = pitchWeekdaySchema.options;
const maxWindows = 28;
const action = "hooma-outline-control hooma-action";

function toDraft(entries: readonly PitchResourceScheduleEntry[]): Draft {
  const draft: Partial<Record<PitchWeekday, OpeningPeriod[]>> = {};
  for (const entry of entries) {
    (draft[entry.weekday] ??= []).push({
      start: minuteLabel(entry.startMinute),
      end: minuteLabel(entry.endMinute),
    });
  }
  return draft;
}

function dayLabel(day: PitchWeekday) {
  return day[0] + day.slice(1).toLowerCase();
}

function slotPreview(period: OpeningPeriod, slotDurationMinutes: number) {
  const start = minuteValue(period.start, false);
  const end = minuteValue(period.end, true);
  if (start === null || end === null || end <= start || slotDurationMinutes < 1) return null;
  const minutes = end - start;
  return {
    slots: Math.floor(minutes / slotDurationMinutes),
    unused: minutes % slotDurationMinutes,
  };
}

function slotLabel(slots: number) {
  return `${slots} full ${slots === 1 ? "slot" : "slots"}`;
}

function toEntries(draft: Draft) {
  const entries: PitchResourceScheduleEntry[] = [];
  for (const day of weekdays) {
    for (const period of draft[day] ?? []) {
      const startMinute = minuteValue(period.start, false);
      const endMinute = minuteValue(period.end, true);
      if (startMinute === null || endMinute === null) {
        throw new Error(`Enter valid times for ${dayLabel(day)} in HH:MM format.`);
      }
      entries.push({ weekday: day, startMinute, endMinute });
    }
  }
  const validation = pitchResourceScheduleReplaceSchema.safeParse(entries);
  if (!validation.success) {
    throw new Error(validation.error.issues[0]?.message ?? "Invalid weekly opening hours");
  }
  return validation.data;
}

export function PitchWeeklyScheduleEditor({
  placeId,
  resourceId,
  name,
  slotDurationMinutes,
  venueTimeZone,
  onSaved,
  onSavingChange,
}: Props) {
  const id = useId();
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [loadRevision, setLoadRevision] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const live = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copySource, setCopySource] = useState<PitchWeekday>("MONDAY");
  const [copyDestinations, setCopyDestinations] = useState<readonly PitchWeekday[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    live.current = true;
    setLoading(true);
    setDraft(null);
    setError("");
    setNotice("");
    void api
      .getResourceSchedule(placeId, resourceId, controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setDraft(toDraft(loaded));
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          setError(protectedError(reason, "Unable to load weekly opening hours"));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      live.current = false;
      controller.abort();
    };
  }, [api, loadRevision, placeId, protectedError, resourceId]);

  function editDay(
    day: PitchWeekday,
    edit: (periods: readonly OpeningPeriod[]) => readonly OpeningPeriod[],
  ) {
    setDraft((current) => current && { ...current, [day]: edit(current[day] ?? []) });
    setNotice("");
    setError("");
  }

  function copyOpeningPeriods() {
    if (!draft || !copyAllowed) return;
    setDraft({
      ...draft,
      ...Object.fromEntries(copyDestinations.map((day) => [day, draft[copySource]])),
    });
    setNotice("Opening periods copied to the draft. Save to apply them.");
    setError("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || savingRef.current) return;
    let entries: ReturnType<typeof toEntries>;
    setNotice("");
    setError("");
    try {
      entries = toEntries(draft);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Invalid weekly opening hours");
      return;
    }

    savingRef.current = true;
    setSaving(true);
    onSavingChange(true);
    try {
      // The service returns a fresh repository read after replacing the schedule.
      const persisted = await api.replaceResourceSchedule(placeId, resourceId, entries);
      if (live.current) {
        setDraft(toDraft(persisted));
        setNotice("Weekly opening hours saved.");
      }
      onSaved();
    } catch (reason) {
      if (live.current) setError(protectedError(reason, "Unable to save weekly opening hours"));
    } finally {
      savingRef.current = false;
      if (live.current) setSaving(false);
      onSavingChange(false);
    }
  }

  const total = draft ? weekdays.reduce((count, day) => count + (draft[day]?.length ?? 0), 0) : 0;
  const sourceCount = draft?.[copySource]?.length ?? 0;
  const copyCount = copyDestinations.reduce(
    (count, day) => count + sourceCount - (draft?.[day]?.length ?? 0),
    total,
  );
  const copyAllowed = sourceCount > 0 && copyDestinations.length > 0 && copyCount <= maxWindows;

  return (
    <form
      className="hooma-form hooma-canvas-fields pitch-weekly-editor"
      onSubmit={(event) => void save(event)}
      aria-labelledby={id}
    >
      <div>
        <h4 id={id}>Weekly opening hours</h4>
        <p>
          {name} · {slotDurationMinutes}-minute rental slots
          {venueTimeZone ? ` · ${venueTimeZone}` : ""}
        </p>
        <p className="muted">
          These hours repeat every week in venue time. For a one-off closure, block the time in the
          calendar. To open overnight, end one period at 24:00 and start another at 00:00 the next
          day.
        </p>
      </div>
      {loading ? <p role="status">Loading weekly opening hours…</p> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="success" role="status">
          {notice}
        </p>
      ) : null}
      {!draft && !loading ? (
        <button
          type="button"
          className={action}
          onClick={() => setLoadRevision((revision) => revision + 1)}
        >
          Retry opening hours
        </button>
      ) : null}
      {draft ? (
        <fieldset className="hooma-form__section pitch-opening-copy" disabled={saving}>
          <legend>Copy opening periods</legend>
          <label className="hooma-field">
            <span>Copy from</span>
            <select
              value={copySource}
              onChange={(event) => {
                const day = event.currentTarget.value as PitchWeekday;
                setCopySource(day);
                setCopyDestinations((days) => days.filter((destination) => destination !== day));
              }}
            >
              {weekdays.map((day) => (
                <option key={day} value={day}>
                  {dayLabel(day)}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="pitch-opening-copy__destinations">
            <legend>Copy to</legend>
            {weekdays
              .filter((day) => day !== copySource)
              .map((day) => (
                <label key={day}>
                  <input
                    type="checkbox"
                    checked={copyDestinations.includes(day)}
                    onChange={(event) => {
                      const checked = event.currentTarget.checked;
                      setCopyDestinations((days) =>
                        checked
                          ? [...days, day]
                          : days.filter((destination) => destination !== day),
                      );
                    }}
                  />
                  {dayLabel(day)}
                </label>
              ))}
          </fieldset>
          <p className="muted">Copying replaces periods on the selected days in this draft.</p>
          {copyCount > maxWindows ? (
            <p className="muted">This copy would exceed {maxWindows} opening periods.</p>
          ) : null}
          <button
            type="button"
            className={action}
            disabled={!copyAllowed}
            onClick={copyOpeningPeriods}
          >
            Copy opening periods
          </button>
        </fieldset>
      ) : null}
      {draft &&
        weekdays.map((day) => {
          const label = dayLabel(day);
          const periods = draft[day] ?? [];
          const previews = periods.map((period) => slotPreview(period, slotDurationMinutes));
          return (
            <section key={day} className="hooma-form__section" aria-label={label}>
              <h5>
                {label} · {periods.length ? "Open" : "Closed"}
              </h5>
              <label className="pitch-opening-day-toggle">
                <input
                  type="checkbox"
                  checked={periods.length > 0}
                  disabled={saving || (!periods.length && total >= maxWindows)}
                  onChange={(event) => {
                    const open = event.currentTarget.checked;
                    editDay(day, () => (open ? [{ start: "", end: "" }] : []));
                  }}
                />
                Open on {label}
              </label>
              {periods.map((period, index) => {
                const preview = previews[index];
                return (
                  <div className="pitch-opening-period" key={index}>
                    <label className="hooma-field">
                      <span>Starts</span>
                      <input
                        type="text"
                        autoComplete="off"
                        placeholder="07:30"
                        maxLength={5}
                        aria-label={`${label} period ${index + 1} starts`}
                        value={period.start}
                        disabled={saving}
                        onChange={(event) => {
                          const start = event.currentTarget.value;
                          editDay(day, (rows) =>
                            rows.map((row, current) =>
                              current === index ? { ...row, start } : row,
                            ),
                          );
                        }}
                      />
                    </label>
                    <label className="hooma-field">
                      <span>Ends</span>
                      <input
                        type="text"
                        autoComplete="off"
                        placeholder="13:30"
                        maxLength={5}
                        aria-label={`${label} period ${index + 1} ends`}
                        value={period.end}
                        disabled={saving}
                        onChange={(event) => {
                          const end = event.currentTarget.value;
                          editDay(day, (rows) =>
                            rows.map((row, current) => (current === index ? { ...row, end } : row)),
                          );
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className={action}
                      aria-label={`Remove ${label} period ${index + 1}`}
                      disabled={saving}
                      onClick={() =>
                        editDay(day, (rows) => rows.filter((_row, current) => current !== index))
                      }
                    >
                      Remove
                    </button>
                    {preview ? (
                      <p className="muted pitch-opening-period__preview">
                        {slotLabel(preview.slots)}
                        {preview.unused
                          ? ` · ${preview.unused} unused ${preview.unused === 1 ? "minute" : "minutes"}`
                          : ""}
                      </p>
                    ) : null}
                  </div>
                );
              })}
              {periods.length > 1 && previews.every((preview) => preview !== null) ? (
                <p className="muted">
                  {slotLabel(previews.reduce((sum, preview) => sum + (preview?.slots ?? 0), 0))}{" "}
                  total
                </p>
              ) : null}
              <button
                type="button"
                className={action}
                aria-label={`Add ${label} opening period`}
                disabled={saving || total >= maxWindows}
                onClick={() => editDay(day, (rows) => [...rows, { start: "", end: "" }])}
              >
                Add opening period
              </button>
            </section>
          );
        })}
      {draft ? (
        <>
          <p className="muted">
            {total} of {maxWindows} opening periods.
          </p>
          <button
            type="submit"
            className={`${action} hooma-outline-control--primary`}
            disabled={saving}
          >
            {saving ? "Saving opening hours…" : "Save weekly opening hours"}
          </button>
        </>
      ) : null}
    </form>
  );
}
