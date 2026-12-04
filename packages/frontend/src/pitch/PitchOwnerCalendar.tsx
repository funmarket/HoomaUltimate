import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PitchOwnerCalendarMonth, PitchOwnerCalendarSlot } from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";
import { PitchOwnerDayStrip } from "./PitchOwnerDayStrip";
import { PitchDaySchedule } from "./PitchDaySchedule";
import {
  PitchScheduleBlockEditor,
  type PitchScheduleBlockSubmission,
} from "./PitchScheduleBlockEditor";
import {
  pitchCalendarMonth,
  pitchCalendarToday,
  shiftPitchCalendarDate,
} from "./pitch-calendar-time";
import type { PitchManagedResources } from "./usePitchManagedResources";
import {
  usePitchOwnerCalendarBooking,
  usePitchOwnerCalendarDay,
  usePitchOwnerCalendarMonth,
} from "./usePitchOwnerCalendarData";

type Props = {
  readonly placeId: string;
  readonly venueTimeZone: string | null;
  readonly managedResources: PitchManagedResources;
  readonly setupRevision?: number;
};
type AvailableSlot = Extract<PitchOwnerCalendarSlot, { readonly status: "AVAILABLE" }>;
type BlockEditorPreset = { readonly startsAt?: string; readonly endsAt?: string };

export function PitchOwnerCalendar({
  placeId,
  venueTimeZone,
  managedResources,
  setupRevision = 0,
}: Props) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const today = pitchCalendarToday(venueTimeZone);
  const [selectedDate, setSelectedDate] = useState(today);
  const [stripStartDate, setStripStartDate] = useState(today);
  const [month, setMonth] = useState(() => pitchCalendarMonth(today));
  const [blockEditorPreset, setBlockEditorPreset] = useState<BlockEditorPreset | null>(null);
  const [blockSaving, setBlockSaving] = useState(false);
  const [mutatingBlockId, setMutatingBlockId] = useState<string | null>(null);
  const [expandedBookingId, setExpandedBookingId] = useState<string | null>(null);
  const [selection, setSelection] = useState<{
    readonly placeId: string;
    readonly id: string;
    readonly archived: boolean;
  } | null>(null);
  const [error, setError] = useState("");
  const [operationRevision, setCalendarReadEpoch] = useState(0);
  const calendarReadEpoch = operationRevision + setupRevision;
  const resources = managedResources.status === "ready" ? managedResources.items : [];
  const preferred =
    selection?.placeId === placeId ? resources.find((item) => item.id === selection.id) : null;
  // An explicitly selected archived field remains readable, but a field just archived
  // by setup yields to an active field when possible.
  const selectedResource =
    (preferred && (!preferred.archivedAt || selection?.archived) ? preferred : null) ??
    resources.find((item) => !item.archivedAt) ??
    preferred ??
    resources[0] ??
    null;
  const resourceId = selectedResource?.id ?? "";
  const { monthData } = usePitchOwnerCalendarMonth(
    api,
    placeId,
    resourceId,
    month,
    protectedError,
    setError,
    calendarReadEpoch,
  );
  const firstStripMonth = pitchCalendarMonth(stripStartDate);
  const lastStripMonth = pitchCalendarMonth(shiftPitchCalendarDate(stripStartDate, 20));
  const adjacentMonth =
    firstStripMonth === lastStripMonth
      ? null
      : month === firstStripMonth
        ? lastStripMonth
        : firstStripMonth;
  const { monthData: adjacentMonthData } = usePitchOwnerCalendarMonth(
    api,
    placeId,
    adjacentMonth ? resourceId : "",
    adjacentMonth ?? month,
    protectedError,
    setError,
    calendarReadEpoch,
  );
  const summaryMonths = [monthData, adjacentMonthData].filter(
    (item): item is PitchOwnerCalendarMonth => item !== null,
  );
  const { dayData, loadingDay } = usePitchOwnerCalendarDay(
    api,
    placeId,
    resourceId,
    selectedDate,
    protectedError,
    setError,
    calendarReadEpoch,
  );
  // A scoped calendar read may already see an archive while inventory still shows active.
  const isArchived =
    Boolean(selectedResource?.archivedAt) ||
    monthData?.unavailableReason === "RESOURCE_ARCHIVED" ||
    adjacentMonthData?.unavailableReason === "RESOURCE_ARCHIVED" ||
    dayData?.unavailableReason === "RESOURCE_ARCHIVED";
  const pitchNotApproved =
    monthData?.unavailableReason === "PITCH_NOT_APPROVED" ||
    adjacentMonthData?.unavailableReason === "PITCH_NOT_APPROVED" ||
    dayData?.unavailableReason === "PITCH_NOT_APPROVED";
  const canManageBlocks = Boolean(selectedResource && !isArchived && !pitchNotApproved);
  // Offline operations do not require online hours or pricing. A saved venue
  // zone is still required to convert a newly entered local time to an instant.
  const canCreateBlock = canManageBlocks && Boolean(venueTimeZone);
  const unavailableReason = isArchived
    ? "RESOURCE_ARCHIVED"
    : pitchNotApproved
      ? "PITCH_NOT_APPROVED"
      : (monthData?.unavailableReason ?? dayData?.unavailableReason);
  const viewRevision = useRef(0);
  const viewContext = useRef({
    placeId,
    resourceId,
    date: selectedDate,
    bookingId: expandedBookingId,
  });
  useLayoutEffect(() => {
    const current = viewContext.current;
    const scopeChanged = current.placeId !== placeId || current.resourceId !== resourceId;
    if (scopeChanged || current.date !== selectedDate || current.bookingId !== expandedBookingId) {
      viewRevision.current += 1;
      viewContext.current = {
        placeId,
        resourceId,
        date: selectedDate,
        bookingId: scopeChanged ? null : expandedBookingId,
      };
      if (scopeChanged) setExpandedBookingId(null);
    }
    if (scopeChanged || !canCreateBlock) setBlockEditorPreset(null);
    if (
      selectedResource &&
      (selection?.id !== selectedResource.id || selection.placeId !== placeId)
    ) {
      setSelection({
        placeId,
        id: selectedResource.id,
        archived: Boolean(selectedResource.archivedAt),
      });
    }
  }, [
    canCreateBlock,
    expandedBookingId,
    placeId,
    resourceId,
    selectedDate,
    selectedResource,
    selection,
  ]);
  const activeBookingId =
    viewContext.current.placeId === placeId && viewContext.current.resourceId === resourceId
      ? expandedBookingId
      : null;
  const booking = usePitchOwnerCalendarBooking(
    api,
    resourceId,
    activeBookingId,
    calendarReadEpoch,
    protectedError,
    setError,
  );

  function shiftDays(amount: number) {
    const nextDate = shiftPitchCalendarDate(stripStartDate, amount);
    setStripStartDate(nextDate);
    selectCalendarContext({ date: nextDate, bookingId: null });
  }

  function goToday() {
    const nextToday = pitchCalendarToday(venueTimeZone);
    setStripStartDate(nextToday);
    selectCalendarContext({ date: nextToday, bookingId: null });
  }

  function toggleBooking(slot: PitchOwnerCalendarSlot) {
    if (!("bookingId" in slot)) return;
    const next = expandedBookingId === slot.bookingId ? null : slot.bookingId;
    selectCalendarContext({ bookingId: next });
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
    if (
      current.placeId === placeId &&
      current.resourceId === resource &&
      current.date === date &&
      current.bookingId === bookingId
    )
      return;
    viewRevision.current += 1;
    viewContext.current = { placeId, resourceId: resource, date, bookingId };
    if (resource !== resourceId) {
      const field = resources.find((item) => item.id === resource);
      if (field) setSelection({ placeId, id: field.id, archived: Boolean(field.archivedAt) });
    }
    if (date !== selectedDate) setSelectedDate(date);
    if (date < stripStartDate || date > shiftPitchCalendarDate(stripStartDate, 20)) {
      setStripStartDate(date);
    }
    const targetMonth = pitchCalendarMonth(date);
    if (targetMonth !== month) setMonth(targetMonth);
    if (bookingId !== expandedBookingId) setExpandedBookingId(bookingId);
  }

  async function createBlock(submission: PitchScheduleBlockSubmission) {
    if (
      blockSaving ||
      !canCreateBlock ||
      !resources.some((item) => item.id === submission.resourceId && !item.archivedAt)
    )
      return;
    const mutationRevision = viewRevision.current;
    setBlockSaving(true);
    setError("");
    try {
      const { resourceId: selectedResourceId, date, ...input } = submission;
      await api.createScheduleBlock(placeId, selectedResourceId, input);
      setCalendarReadEpoch((epoch) => epoch + 1);
      if (mutationRevision === viewRevision.current) {
        setBlockEditorPreset(null);
        selectCalendarContext({ resourceId: selectedResourceId, date, bookingId: null });
      }
    } catch (reason) {
      if (mutationRevision === viewRevision.current)
        setError(protectedError(reason, "Unable to create this Pitch block"));
    } finally {
      setBlockSaving(false);
    }
  }

  async function cancelBlock(blockId: string) {
    const mutationResourceId = viewContext.current.resourceId;
    if (!canManageBlocks || !mutationResourceId || mutatingBlockId) return;
    const mutationRevision = viewRevision.current;
    setMutatingBlockId(blockId);
    setError("");
    try {
      await api.cancelScheduleBlock(placeId, mutationResourceId, blockId);
      setCalendarReadEpoch((epoch) => epoch + 1);
    } catch (reason) {
      if (mutationRevision === viewRevision.current)
        setError(protectedError(reason, "Unable to remove this Pitch block"));
    } finally {
      setMutatingBlockId(null);
    }
  }

  function openBlockEditor(slot?: AvailableSlot) {
    if (!canCreateBlock || blockSaving) return;
    setBlockEditorPreset(slot ? { startsAt: slot.startsAt, endsAt: slot.endsAt } : {});
  }

  function changeBlockDate(date: string) {
    selectCalendarContext({ date, bookingId: null });
  }

  function changeBlockResource(nextResourceId: string) {
    selectCalendarContext({ resourceId: nextResourceId, bookingId: null });
  }

  function onPaymentConfirmed() {
    setCalendarReadEpoch((epoch) => epoch + 1);
  }

  return (
    <section className="panel pitch-owner-calendar" aria-labelledby="pitch-owner-calendar-title">
      <div className="pitch-owner-calendar__heading">
        <div>
          <p className="eyebrow">PITCH OPERATIONS</p>
          <h3 id="pitch-owner-calendar-title">Field calendar</h3>
        </div>
        {managedResources.status === "loading" ? <span role="status">Loading fields…</span> : null}
      </div>
      {managedResources.status === "failed" ? (
        <p className="error" role="alert">
          {managedResources.message}
        </p>
      ) : resources.length && error ? (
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
                setBlockEditorPreset(null);
                selectCalendarContext({ resourceId: event.currentTarget.value, bookingId: null });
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
            <PitchOwnerDayStrip
              startDate={stripStartDate}
              monthData={summaryMonths}
              selectedDate={selectedDate}
              today={today}
              onToday={goToday}
              onSelectDate={(date) => selectCalendarContext({ date, bookingId: null })}
              onShift={shiftDays}
            />
          ) : null}
          {unavailableReason ? (
            <p className="pitch-owner-calendar__notice" role="status">
              {unavailableReason === "RESOURCE_ARCHIVED"
                ? "This field is archived and cannot accept new bookings."
                : unavailableReason === "PITCH_NOT_APPROVED"
                  ? "This Pitch is not currently approved for bookings."
                  : "Complete booking setup to take online reservations."}
            </p>
          ) : null}
          {!venueTimeZone ? (
            <p className="pitch-owner-calendar__notice">
              Save the venue time zone before adding a phone reservation or block. Existing event
              times are shown in UTC.
            </p>
          ) : null}
          <div className="pitch-owner-calendar__block-toolbar">
            <button
              className="button button--secondary"
              type="button"
              onClick={() => openBlockEditor()}
              disabled={blockSaving || !canCreateBlock}
            >
              Add phone reservation or block
            </button>
          </div>
          {blockEditorPreset && canCreateBlock ? (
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
            expandedBookingId={activeBookingId}
            booking={booking}
            onToggleBooking={toggleBooking}
            allowBlockActions={canManageBlocks}
            mutatingBlockId={mutatingBlockId}
            onBlockTime={openBlockEditor}
            onCancelBlock={(blockId) => void cancelBlock(blockId)}
            onPaymentConfirmed={onPaymentConfirmed}
          />
        </>
      ) : managedResources.status === "ready" ? (
        <p className="muted">Add a rentable field to create its calendar.</p>
      ) : null}
    </section>
  );
}
