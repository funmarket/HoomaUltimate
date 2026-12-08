import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  PitchBookingReadItem,
  PitchOwnerCalendarSlot,
  PitchResourceSummary,
} from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { CalendarIcon } from "../ui/HoomaIcons";
import { createPitchApi } from "./api";
import { PitchCalendarMonthGrid } from "./PitchCalendarMonthGrid";
import { PitchAllFieldsDay } from "./PitchAllFieldsDay";
import { PitchDaySchedule } from "./PitchDaySchedule";
import {
  PitchScheduleBlockEditor,
  type PitchScheduleBlockSubmission,
} from "./PitchScheduleBlockEditor";
import {
  pitchCalendarMonth,
  pitchCalendarToday,
  shiftPitchCalendarDate,
  shiftPitchCalendarMonth,
} from "./pitch-calendar-time";
import {
  usePitchOwnerCalendarBooking,
  usePitchOwnerCalendarDay,
  usePitchOwnerCalendarMonth,
  usePitchOwnerCalendarResources,
} from "./usePitchOwnerCalendarData";
import { usePitchOwnerAllFieldsDay } from "./usePitchOwnerAllFieldsDay";

type Props = {
  readonly placeId: string;
  readonly venueTimeZone: string | null;
  /** The venue's shared field list, owned by Manage Pitch; null while it loads. */
  readonly resources: readonly PitchResourceSummary[] | null;
  /** Advances when the calendar's month, day and booking-detail reads must be re-read. */
  /** Why the shared field list failed to load, if it did. */
  readonly resourcesError: string;
  readonly refreshEpoch: number;
  readonly onBlocksChanged: () => void;
  readonly onPaymentConfirmed: () => void;
};
const ALL_FIELDS = "ALL_FIELDS";
type AvailableSlot = Extract<PitchOwnerCalendarSlot, { readonly status: "AVAILABLE" }>;
type BlockEditorPreset = { readonly startsAt?: string; readonly endsAt?: string };

const SETUP_GAP_LABELS = {
  COUNTRY: "venue location details",
  TIMEZONE: "venue location details",
  BASE_RATE: "field rate",
  CURRENCY: "field currency",
} as const;

function setupGapLabel(missing: readonly string[] | undefined): string {
  const labels = (missing ?? []).flatMap((item) =>
    item in SETUP_GAP_LABELS ? [SETUP_GAP_LABELS[item as keyof typeof SETUP_GAP_LABELS]] : [],
  );
  const unique = [...new Set(labels)];
  return unique.length ? `: ${unique.join(", ")}` : "";
}

export function PitchOwnerCalendar({
  placeId,
  venueTimeZone,
  resources: sharedResources,
  resourcesError,
  refreshEpoch,
  onBlocksChanged,
  onPaymentConfirmed,
}: Props) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const today = pitchCalendarToday(venueTimeZone);
  const [selectedDate, setSelectedDate] = useState(today);
  const [month, setMonth] = useState(() => pitchCalendarMonth(today));
  const [blockEditorPreset, setBlockEditorPreset] = useState<BlockEditorPreset | null>(null);
  const [blockSaving, setBlockSaving] = useState(false);
  const [mutatingBlockId, setMutatingBlockId] = useState<string | null>(null);
  const [expandedBookingId, setExpandedBookingId] = useState<string | null>(null);
  const [booking, setBooking] = useState<PitchBookingReadItem | null>(null);
  const [error, setError] = useState("");
  const { resources, resourceId, setResourceId, allFields, setAllFields, loadingResources } =
    usePitchOwnerCalendarResources(sharedResources);
  const viewRevision = useRef(0);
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
  const activeFields = useMemo(() => resources.filter((item) => !item.archivedAt), [resources]);
  const activeFieldIds = useMemo(() => activeFields.map((item) => item.id), [activeFields]);
  // The all-fields view reads no single field's month or day.
  const singleFieldId = allFields ? "" : resourceId;
  const allFieldsDay = usePitchOwnerAllFieldsDay(
    api,
    placeId,
    activeFieldIds,
    selectedDate,
    allFields && !loadingResources,
    refreshEpoch,
    protectedError,
  );
  const { monthData, loadingMonth } = usePitchOwnerCalendarMonth(
    api,
    placeId,
    singleFieldId,
    month,
    protectedError,
    setError,
    refreshEpoch,
  );
  const { dayData, loadingDay } = usePitchOwnerCalendarDay(
    api,
    placeId,
    singleFieldId,
    selectedDate,
    protectedError,
    setError,
    refreshEpoch,
  );
  usePitchOwnerCalendarBooking(
    api,
    expandedBookingId,
    refreshEpoch,
    setBooking,
    protectedError,
    setError,
  );

  const selectedResource = resources.find((item) => item.id === resourceId) ?? null;

  function changeMonth(amount: number) {
    const nextMonth = shiftPitchCalendarMonth(month, amount);
    selectCalendarContext({ date: `${nextMonth}-01`, bookingId: null });
  }

  function goToday() {
    selectCalendarContext({ date: pitchCalendarToday(venueTimeZone), bookingId: null });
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
    if (
      current.placeId === placeId &&
      current.resourceId === resource &&
      current.date === date &&
      current.bookingId === bookingId
    )
      return;
    viewRevision.current += 1;
    viewContext.current = { placeId, resourceId: resource, date, bookingId };
    if (resource !== resourceId) setResourceId(resource);
    if (date !== selectedDate) setSelectedDate(date);
    const targetMonth = pitchCalendarMonth(date);
    if (targetMonth !== month) setMonth(targetMonth);
    if (bookingId !== expandedBookingId) setExpandedBookingId(bookingId);
  }

  async function createBlock(submission: PitchScheduleBlockSubmission) {
    if (!submission.resourceId || blockSaving) return;
    const mutationRevision = viewRevision.current;
    setBlockSaving(true);
    setError("");
    try {
      const { resourceId: selectedResourceId, date, ...input } = submission;
      await api.createScheduleBlock(placeId, selectedResourceId, input);
      onBlocksChanged();
      if (mutationRevision === viewRevision.current) {
        setBlockEditorPreset(null);
        setBooking(null);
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
    if (!mutationResourceId || mutatingBlockId) return;
    const mutationRevision = viewRevision.current;
    setMutatingBlockId(blockId);
    setError("");
    try {
      await api.cancelScheduleBlock(placeId, mutationResourceId, blockId);
      onBlocksChanged();
    } catch (reason) {
      if (mutationRevision === viewRevision.current)
        setError(protectedError(reason, "Unable to remove this Pitch block"));
    } finally {
      setMutatingBlockId(null);
    }
  }

  // Offline blocks need an approved Pitch, an active field and a venue time zone to interpret
  // the owner's local times. They do not need online-booking pricing, so SETUP_INCOMPLETE
  // (missing country, base rate or currency) must not lock them.
  const offlineBlockUnavailable =
    !venueTimeZone ||
    Boolean(selectedResource?.archivedAt) ||
    monthData?.unavailableReason === "RESOURCE_ARCHIVED" ||
    monthData?.unavailableReason === "PITCH_NOT_APPROVED";

  function openBlockEditor(slot?: AvailableSlot) {
    if (!venueTimeZone) return;
    setBlockEditorPreset(slot ? { startsAt: slot.startsAt, endsAt: slot.endsAt } : {});
  }

  function changeBlockDate(date: string) {
    selectCalendarContext({ date, bookingId: null });
  }

  function changeBlockResource(nextResourceId: string) {
    selectCalendarContext({ resourceId: nextResourceId, bookingId: null });
  }

  const blockActions = (
    <>
      <div className="pitch-owner-calendar__block-toolbar">
        <button
          className="button button--secondary"
          type="button"
          onClick={() => openBlockEditor()}
          disabled={blockSaving || offlineBlockUnavailable}
        >
          Add phone reservation or block
        </button>
      </div>
      {blockEditorPreset && venueTimeZone ? (
        <PitchScheduleBlockEditor
          key={`${blockEditorPreset.startsAt ?? "new"}-${blockEditorPreset.endsAt ?? "new"}`}
          resources={resources}
          resourceId={resourceId}
          date={selectedDate}
          timeZone={venueTimeZone}
          {...(blockEditorPreset.startsAt ? { initialStartsAt: blockEditorPreset.startsAt } : {})}
          {...(blockEditorPreset.endsAt ? { initialEndsAt: blockEditorPreset.endsAt } : {})}
          saving={blockSaving}
          onResourceChange={changeBlockResource}
          onDateChange={changeBlockDate}
          onSave={(submission) => void createBlock(submission)}
          onCancel={() => setBlockEditorPreset(null)}
        />
      ) : null}
    </>
  );

  function openField(fieldId: string) {
    setAllFields(false);
    setBooking(null);
    selectCalendarContext({ resourceId: fieldId, bookingId: null });
  }

  return (
    <section className="pitch-owner-calendar" aria-labelledby="pitch-owner-calendar-title">
      <div className="pitch-owner-calendar__heading">
        <div>
          <h3 id="pitch-owner-calendar-title">
            <CalendarIcon size={22} />
            Manage Availability
          </h3>
        </div>
        {loadingResources && !resourcesError ? <span role="status">Loading fields…</span> : null}
      </div>
      {error || resourcesError ? (
        <p className="error" role="alert">
          {error || resourcesError}
        </p>
      ) : null}
      {resources.length ? (
        <>
          <label className="pitch-owner-calendar__field">
            Field
            <select
              value={allFields ? ALL_FIELDS : resourceId}
              onChange={(event) => {
                if (event.currentTarget.value === ALL_FIELDS) {
                  setAllFields(true);
                  setBooking(null);
                  selectCalendarContext({ bookingId: null });
                } else openField(event.currentTarget.value);
              }}
              aria-label="Calendar field"
            >
              {activeFields.length > 1 ? <option value={ALL_FIELDS}>All fields</option> : null}
              {resources.map((resource) => (
                <option key={resource.id} value={resource.id}>
                  {resource.name}
                  {resource.archivedAt ? " · archived" : ""}
                </option>
              ))}
            </select>
          </label>
          {selectedResource && !allFields ? (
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
                  : `Booking setup is incomplete for online bookings${setupGapLabel(monthData.setupMissing)}.`}
            </p>
          ) : null}
          {!venueTimeZone ? (
            <p className="pitch-owner-calendar__notice" role="status">
              Phone reservations and blocks become available once the venue location details are set
              up, which happens automatically. If that does not complete, open “Advanced: venue time
              zone” under Venue location to set it.
            </p>
          ) : null}
          {allFields ? (
            <PitchAllFieldsDay
              date={selectedDate}
              today={today}
              fields={activeFields.map((field) => [
                field,
                allFieldsDay.states.find(([id]) => id === field.id)?.[1] ?? { status: "loading" },
              ])}
              onDateChange={(date) => selectCalendarContext({ date, bookingId: null })}
              onPreviousDay={() =>
                selectCalendarContext({
                  date: shiftPitchCalendarDate(selectedDate, -1),
                  bookingId: null,
                })
              }
              onNextDay={() =>
                selectCalendarContext({
                  date: shiftPitchCalendarDate(selectedDate, 1),
                  bookingId: null,
                })
              }
              onOpenField={openField}
              onRetry={allFieldsDay.retry}
              actions={blockActions}
            />
          ) : (
            <PitchDaySchedule
              actions={blockActions}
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
          )}
        </>
      ) : !loadingResources ? (
        <p className="muted">Add a rentable field to create its calendar.</p>
      ) : null}
    </section>
  );
}
