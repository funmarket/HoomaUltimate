import { useMemo, useState } from "react";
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
  const { monthData, setMonthData, loadingMonth } = usePitchOwnerCalendarMonth(
    api,
    placeId,
    resourceId,
    month,
    protectedError,
    setError,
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
  );
  usePitchOwnerCalendarBooking(api, expandedBookingId, setBooking, protectedError, setError);

  const selectedResource = resources.find((item) => item.id === resourceId) ?? null;

  function changeMonth(amount: number) {
    const nextMonth = shiftPitchCalendarMonth(month, amount);
    setMonth(nextMonth);
    setSelectedDate(`${nextMonth}-01`);
  }

  function goToday() {
    setMonth(pitchCalendarMonth(today));
    setSelectedDate(today);
  }

  function toggleBooking(slot: PitchOwnerCalendarSlot) {
    if (!("bookingId" in slot)) return;
    const next = expandedBookingId === slot.bookingId ? null : slot.bookingId;
    setExpandedBookingId(next);
    setBooking(null);
  }

  async function refreshBookingState(resource = resourceId, date = selectedDate) {
    if (!resource) return;
    const [monthResult, day, updatedBooking] = await Promise.all([
      api.getOwnerCalendarMonth(placeId, resource, date.slice(0, 7)),
      api.getOwnerCalendarDay(placeId, resource, date),
      expandedBookingId ? api.getBooking(expandedBookingId) : Promise.resolve(null),
    ]);
    setMonth(date.slice(0, 7));
    setSelectedDate(date);
    setMonthData(monthResult);
    setDayData(day);
    setBooking(updatedBooking);
  }

  async function createBlock(submission: PitchScheduleBlockSubmission) {
    if (!submission.resourceId || blockSaving) return;
    setBlockSaving(true);
    setError("");
    try {
      const { resourceId: selectedResourceId, date, ...input } = submission;
      await api.createScheduleBlock(placeId, selectedResourceId, input);
      setBlockEditorPreset(null);
      setExpandedBookingId(null);
      setBooking(null);
      setResourceId(selectedResourceId);
      setSelectedDate(date);
      setMonth(date.slice(0, 7));
      await refreshBookingState(selectedResourceId, date);
    } catch (reason) {
      setError(protectedError(reason, "Unable to create this Pitch block"));
    } finally {
      setBlockSaving(false);
    }
  }

  async function cancelBlock(blockId: string) {
    if (!resourceId || mutatingBlockId) return;
    setMutatingBlockId(blockId);
    setError("");
    try {
      await api.cancelScheduleBlock(placeId, resourceId, blockId);
      await refreshBookingState();
    } catch (reason) {
      setError(protectedError(reason, "Unable to remove this Pitch block"));
    } finally {
      setMutatingBlockId(null);
    }
  }

  function openBlockEditor(slot?: AvailableSlot) {
    setBlockEditorPreset(slot ? { startsAt: slot.startsAt, endsAt: slot.endsAt } : {});
  }

  function changeBlockDate(date: string) {
    setSelectedDate(date);
    setMonth(date.slice(0, 7));
  }

  function changeBlockResource(nextResourceId: string) {
    setResourceId(nextResourceId);
  }

  function showRefreshError(reason: unknown) {
    setError(protectedError(reason, "Unable to refresh this Pitch schedule"));
  }

  function onPaymentConfirmed() {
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
                setResourceId(event.currentTarget.value);
                setExpandedBookingId(null);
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
              onSelectDate={setSelectedDate}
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
                Boolean(selectedResource?.archivedAt) || Boolean(monthData?.unavailableReason)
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
