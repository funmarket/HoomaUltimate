import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PitchBookingReadItem, PitchOwnerCalendarSlot } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { PitchCalendarMonthGrid } from "./PitchCalendarMonthGrid";
import { PitchDaySchedule } from "./PitchDaySchedule";
import {
  PitchScheduleBlockEditor,
  type PitchScheduleBlockSubmission,
} from "./PitchScheduleBlockEditor";
import {
  pitchCalendarMonth,
  pitchCalendarToday,
  shiftPitchCalendarMonth,
} from "./pitch-calendar-time";
import {
  usePitchOwnerCalendarBooking,
  usePitchOwnerCalendarDay,
  usePitchOwnerCalendarMonth,
  usePitchOwnerCalendarResources,
} from "./usePitchOwnerCalendarData";

type Props = { readonly placeId: string; readonly venueTimeZone: string | null };
type AvailableSlot = Extract<PitchOwnerCalendarSlot, { readonly status: "AVAILABLE" }>;
type BlockEditorPreset = { readonly startsAt?: string; readonly endsAt?: string };

export function PitchOwnerCalendar({ placeId, venueTimeZone }: Props) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const today = useMemo(() => pitchCalendarToday(venueTimeZone), [venueTimeZone]);
  const [selectedDate, setSelectedDate] = useState(today);
  const [month, setMonth] = useState(() => pitchCalendarMonth(today));
  const [blockEditorPreset, setBlockEditorPreset] = useState<BlockEditorPreset | null>(null);
  const [blockSaving, setBlockSaving] = useState(false);
  const [mutatingBlockId, setMutatingBlockId] = useState<string | null>(null);
  const [expandedBookingId, setExpandedBookingId] = useState<string | null>(null);
  const [booking, setBooking] = useState<PitchBookingReadItem | null>(null);
  const [error, setError] = useState("");
  const { resources, resourceId, setResourceId, loadingResources } = usePitchOwnerCalendarResources(
    api,
    placeId,
    protectedError,
    setError,
  );
  const viewRevision = useRef(0);
  const refreshSequence = useRef(0);
  const calendarReadEpoch = useRef(0);
  const viewContext = useRef({
    placeId,
    resourceId,
    date: selectedDate,
    bookingId: expandedBookingId,
  });
  useLayoutEffect(() => {
    const current = viewContext.current;
    if (
      current.placeId !== placeId ||
      current.resourceId !== resourceId ||
      current.date !== selectedDate ||
      current.bookingId !== expandedBookingId
    ) {
      viewRevision.current += 1;
      viewContext.current = {
        placeId,
        resourceId,
        date: selectedDate,
        bookingId: expandedBookingId,
      };
    }
  }, [expandedBookingId, placeId, resourceId, selectedDate]);
  const { monthData, setMonthData, loadingMonth } = usePitchOwnerCalendarMonth(
    api,
    placeId,
    resourceId,
    month,
    protectedError,
    setError,
    calendarReadEpoch,
  );
  const { dayData, setDayData, loadingDay } = usePitchOwnerCalendarDay(
    api,
    placeId,
    resourceId,
    selectedDate,
    setExpandedBookingId,
    setBooking,
    protectedError,
    setError,
    calendarReadEpoch,
  );
  usePitchOwnerCalendarBooking(api, expandedBookingId, setBooking, protectedError, setError);

  const selectedResource = resources.find((item) => item.id === resourceId) ?? null;

  function changeMonth(amount: number) {
    const nextMonth = shiftPitchCalendarMonth(month, amount);
    selectCalendarContext({ date: `${nextMonth}-01`, bookingId: null });
  }

  function goToday() {
    selectCalendarContext({ date: today, bookingId: null });
  }

  function toggleBooking(slot: PitchOwnerCalendarSlot) {
    if (!("bookingId" in slot)) return;
    const next = expandedBookingId === slot.bookingId ? null : slot.bookingId;
    selectCalendarContext({ bookingId: next });
    setBooking(null);
  }

  function selectCalendarContext(next: {
    readonly resourceId?: string;
    readonly date?: string;
    readonly bookingId?: string | null;
  }) {
    const current = viewContext.current;
    const resource = next.resourceId ?? current.resourceId;
    const date = next.date ?? current.date;
    const bookingId = next.bookingId === undefined ? current.bookingId : next.bookingId;
    viewRevision.current += 1;
    viewContext.current = { placeId, resourceId: resource, date, bookingId };
    if (resource !== resourceId) setResourceId(resource);
    if (date !== selectedDate) setSelectedDate(date);
    const targetMonth = pitchCalendarMonth(date);
    if (targetMonth !== month) setMonth(targetMonth);
    if (bookingId !== expandedBookingId) setExpandedBookingId(bookingId);
  }

  async function refreshBookingState() {
    const target = { ...viewContext.current };
    if (!target.resourceId) return;
    const revision = viewRevision.current;
    const sequence = ++refreshSequence.current;
    let results: [
      Awaited<ReturnType<typeof api.getOwnerCalendarMonth>>,
      Awaited<ReturnType<typeof api.getOwnerCalendarDay>>,
      PitchBookingReadItem | null,
    ];
    try {
      results = await Promise.all([
        api.getOwnerCalendarMonth(target.placeId, target.resourceId, target.date.slice(0, 7)),
        api.getOwnerCalendarDay(target.placeId, target.resourceId, target.date),
        target.bookingId ? api.getBooking(target.bookingId) : Promise.resolve(null),
      ]);
    } catch (reason) {
      if (revision === viewRevision.current && sequence === refreshSequence.current) throw reason;
      return;
    }
    if (
      revision !== viewRevision.current ||
      sequence !== refreshSequence.current ||
      target.placeId !== viewContext.current.placeId ||
      target.resourceId !== viewContext.current.resourceId ||
      target.date !== viewContext.current.date ||
      target.bookingId !== viewContext.current.bookingId
    )
      return;
    const [monthResult, day, updatedBooking] = results;
    setMonthData(monthResult);
    setDayData(day);
    setBooking(updatedBooking);
  }

  async function createBlock(submission: PitchScheduleBlockSubmission) {
    if (!submission.resourceId || blockSaving) return;
    const mutationRevision = viewRevision.current;
    setBlockSaving(true);
    setError("");
    try {
      const { resourceId: selectedResourceId, date, ...input } = submission;
      await api.createScheduleBlock(placeId, selectedResourceId, input);
      calendarReadEpoch.current += 1;
      if (mutationRevision === viewRevision.current) {
        setBlockEditorPreset(null);
        setBooking(null);
        selectCalendarContext({ resourceId: selectedResourceId, date, bookingId: null });
      }
      await refreshBookingState();
    } catch (reason) {
      if (mutationRevision === viewRevision.current)
        setError(protectedError(reason, "Unable to create this Pitch block"));
    } finally {
      setBlockSaving(false);
    }
  }

  async function cancelBlock(blockId: string) {
    const mutationResourceId = viewContext.current.resourceId;
    if (!mutationResourceId || mutatingBlockId) return;
    const mutationRevision = viewRevision.current;
    setMutatingBlockId(blockId);
    setError("");
    try {
      await api.cancelScheduleBlock(placeId, mutationResourceId, blockId);
      calendarReadEpoch.current += 1;
      await refreshBookingState();
    } catch (reason) {
      if (mutationRevision === viewRevision.current)
        setError(protectedError(reason, "Unable to remove this Pitch block"));
    } finally {
      setMutatingBlockId(null);
    }
  }

  function openBlockEditor(slot?: AvailableSlot) {
    setBlockEditorPreset(slot ? { startsAt: slot.startsAt, endsAt: slot.endsAt } : {});
  }

  function changeBlockDate(date: string) {
    selectCalendarContext({ date, bookingId: null });
  }

  function changeBlockResource(nextResourceId: string) {
    selectCalendarContext({ resourceId: nextResourceId, bookingId: null });
  }

  function showRefreshError(reason: unknown) {
    setError(protectedError(reason, "Unable to refresh this Pitch schedule"));
  }

  function onPaymentConfirmed() {
    calendarReadEpoch.current += 1;
    void refreshBookingState().catch(showRefreshError);
  }

  return (
    <section className="panel pitch-owner-calendar" aria-labelledby="pitch-owner-calendar-title">
      <div className="pitch-owner-calendar__heading">
        <div>
          <p className="eyebrow">PITCH OPERATIONS</p>
          <h3 id="pitch-owner-calendar-title">Field calendar</h3>
        </div>
        {loadingResources ? <span role="status">Loading fields…</span> : null}
      </div>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {resources.length ? (
        <>
          <label className="pitch-owner-calendar__field">
            Field
            <select
              value={resourceId}
              onChange={(event) => {
                selectCalendarContext({ resourceId: event.currentTarget.value, bookingId: null });
                setBooking(null);
              }}
              aria-label="Calendar field"
            >
              {resources.map((resource) => (
                <option key={resource.id} value={resource.id}>
                  {resource.name}
                  {resource.archivedAt ? " · archived" : ""}
                </option>
              ))}
            </select>
          </label>
          {selectedResource ? (
            <PitchCalendarMonthGrid
              month={month}
              monthData={monthData}
              selectedDate={selectedDate}
              today={today}
              loading={loadingMonth}
              onMonthChange={changeMonth}
              onToday={goToday}
              onSelectDate={(date) => selectCalendarContext({ date, bookingId: null })}
            />
          ) : null}
          {monthData?.unavailableReason ? (
            <p className="pitch-owner-calendar__notice" role="status">
              {monthData.unavailableReason === "RESOURCE_ARCHIVED"
                ? "This field is archived and cannot accept new bookings."
                : monthData.unavailableReason === "PITCH_NOT_APPROVED"
                  ? "This Pitch is not currently approved for bookings."
                  : "Booking setup is incomplete. Confirm the venue time zone and field pricing."}
            </p>
          ) : null}
          {!venueTimeZone ? (
            <p className="pitch-owner-calendar__notice">
              Venue time zone is not configured; event times are shown in UTC.
            </p>
          ) : null}
          <div className="pitch-owner-calendar__block-toolbar">
            <button
              className="button button--secondary"
              type="button"
              onClick={() => openBlockEditor()}
              disabled={
                blockSaving ||
                Boolean(selectedResource?.archivedAt) ||
                Boolean(monthData?.unavailableReason)
              }
            >
              Add phone reservation or block
            </button>
          </div>
          {blockEditorPreset ? (
            <PitchScheduleBlockEditor
              key={`${blockEditorPreset.startsAt ?? "new"}-${blockEditorPreset.endsAt ?? "new"}`}
              resources={resources}
              resourceId={resourceId}
              date={selectedDate}
              timeZone={venueTimeZone}
              {...(blockEditorPreset.startsAt
                ? { initialStartsAt: blockEditorPreset.startsAt }
                : {})}
              {...(blockEditorPreset.endsAt ? { initialEndsAt: blockEditorPreset.endsAt } : {})}
              saving={blockSaving}
              onResourceChange={changeBlockResource}
              onDateChange={changeBlockDate}
              onSave={(submission) => void createBlock(submission)}
              onCancel={() => setBlockEditorPreset(null)}
            />
          ) : null}
          <PitchDaySchedule
            date={selectedDate}
            data={dayData}
            loading={loadingDay}
            expandedBookingId={expandedBookingId}
            booking={booking}
            onToggleBooking={toggleBooking}
            mutatingBlockId={mutatingBlockId}
            onBlockTime={openBlockEditor}
            onCancelBlock={(blockId) => void cancelBlock(blockId)}
            onPaymentConfirmed={onPaymentConfirmed}
          />
        </>
      ) : !loadingResources ? (
        <p className="muted">Add a rentable field to create its calendar.</p>
      ) : null}
    </section>
  );
}
