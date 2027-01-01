import type {
  VenueListing,
  VenueOption,
  VenueSlot,
  VenueAvailabilityDaysResult,
  VenueAvailabilityResult,
  VenueGuestQuestion as GuestQuestion,
  VenuePaymentMethod,
} from "@hooma/contracts/venues";
import { Banknote, Ticket, CalendarDays, Clock, Phone, ShoppingBag } from "lucide-react";
import { type ReactNode } from "react";
import { useHoomaTranslation } from "@hooma/ui";
import { MonthCalendarSheet } from "../forms/MonthCalendarSheet";
import { GuidedPhoneField } from "../forms/GuidedPhoneField";
import { VenueStep } from "./VenueGuide";
import { VenueAnswer } from "./VenueAnswer";
import { VenueGuestQuestion } from "./VenueGuestQuestion";
import { VenueQuantityControl } from "./VenueQuantityControl";
import { VenueInformation } from "./VenueInformation";
import { optionTitle } from "./venue-catalogue";
import { venueMoney, venueError } from "./venue-presentation";
import { VenueFeedback } from "./VenueFrame";
import { useVenuesText } from "./use-venues-text";
type Read<T> = { value: T | undefined; error: unknown; loading: boolean; retry: () => void };
type Questions = { session: readonly GuestQuestion[]; equipment: readonly GuestQuestion[] };
type GuestValues = Record<string, string | number>;
function BookingOverview({ listing }: { listing: VenueListing }) {
  return <VenueInformation listing={listing} />;
}
/** A slot in the device's own time, with its day when that differs from the chosen venue day. */
function slotTime(startsAt: string, venueDay: string, language: string) {
  const start = new Date(startsAt);
  const day = [start.getFullYear(), start.getMonth() + 1, start.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  return new Intl.DateTimeFormat(language, {
    hour: "numeric",
    minute: "2-digit",
    ...(day === venueDay ? {} : { weekday: "short", day: "numeric" }),
  }).format(start);
}
export function useBookingSessionQuestions({
  listing,
  optionId,
  option,
  dateOnlyPass,
  date,
  setDate,
  calendarOpen,
  setCalendarOpen,
  dateWindowStart,
  setDateWindowStart,
  initialDate,
  availableDays,
  slots,
  step,
  chooseOption,
  clearSelection,
  units,
  setUnits,
  useBundle,
  pack,
  setBundle,
  guestQuestions,
  guestValues,
  setGuestValue,
  quantity,
  setQuantity,
  setOpen,
  setOpenSpots,
  listingActivityCategory,
  selectedSlot,
  onSlot,
}: {
  listing: VenueListing & { timezone: string };
  optionId: string;
  option: VenueOption | undefined;
  dateOnlyPass: boolean;
  date: string;
  setDate: (v: string) => void;
  calendarOpen: boolean;
  setCalendarOpen: (v: boolean) => void;
  dateWindowStart: string;
  setDateWindowStart: (v: string) => void;
  initialDate: string;
  availableDays: Read<VenueAvailabilityDaysResult>;
  slots: Read<VenueAvailabilityResult>;
  step: string;
  chooseOption: (option: VenueOption) => void;
  clearSelection: () => void;
  units: number;
  setUnits: (v: number) => void;
  useBundle: boolean;
  pack: { count: number; discount: number } | null;
  setBundle: (value: boolean) => void;
  guestQuestions: Questions;
  guestValues: GuestValues;
  setGuestValue: (id: string, value: string | number | undefined) => void;
  quantity: number;
  setQuantity: (v: number) => void;
  setOpen: (v: boolean) => void;
  setOpenSpots: (v: number) => void;
  listingActivityCategory: string | undefined;
  selectedSlot: VenueSlot | undefined;
  onSlot: (slot: VenueSlot) => void;
}): ReactNode {
  const { t, catalogue, language } = useVenuesText();
  const { t: calendarText } = useHoomaTranslation("play");
  return (
    <>
      {listing.options.length > 1 ? (
        <VenueStep id="option" title={t("bookingOptionQuestion")} section={t("sectionSession")}>
          <div className="venues-answer-list">
            {listing.options.map((item) => (
              <VenueAnswer
                key={item.id}
                selected={item.id === optionId}
                icon={<Ticket size={22} aria-hidden="true" />}
                description={venueMoney(item.priceMinor, listing.currency, language)}
                onClick={() => chooseOption(item)}
              >
                {optionTitle(item, t)}
              </VenueAnswer>
            ))}
          </div>
          <BookingOverview listing={listing} />
        </VenueStep>
      ) : null}
      <VenueStep
        id="date"
        title={t(
          listing.kind === "GYM"
            ? "planStartQuestion"
            : option?.unit === "NIGHT"
              ? "checkInDayQuestion"
              : dateOnlyPass
                ? "passStartQuestion"
                : "bookingDayQuestion",
        )}
        section={t("sectionSession")}
      >
        <VenueFeedback
          loading={availableDays.loading}
          error={availableDays.error ? venueError(availableDays.error, t, "readError") : undefined}
          retry={availableDays.retry}
        />
        {availableDays.value && !availableDays.value.dates.length ? <p>{t("noSlots")}</p> : null}
        <div className="venues-answer-list">
          {availableDays.value?.dates.map((value) => (
            <VenueAnswer
              key={value}
              selected={date === value}
              icon={<CalendarDays size={22} aria-hidden="true" />}
              onClick={() => {
                setDate(value);
                clearSelection();
              }}
            >
              {new Intl.DateTimeFormat(language, {
                weekday: "long",
                month: "short",
                day: "numeric",
                timeZone: "UTC",
              }).format(new Date(value + "T12:00:00Z"))}
            </VenueAnswer>
          ))}
        </div>
        <button
          type="button"
          className="venue-prototype-outline"
          onClick={() => setCalendarOpen(true)}
        >
          <CalendarDays size={18} />
          {t("calendarQuestion")}
        </button>
        {calendarOpen && step === "date" ? (
          <MonthCalendarSheet
            today={initialDate}
            selected={dateWindowStart}
            language={language}
            labels={{
              close: calendarText("closeGame"),
              previous: calendarText("previousCalendarMonth"),
              next: calendarText("nextCalendarMonth"),
              dayCount: () => "",
            }}
            gameCount={() => null}
            onClose={() => setCalendarOpen(false)}
            onSelect={(value) => {
              setDateWindowStart(value);
              setDate("");
              clearSelection();
              setCalendarOpen(false);
            }}
          />
        ) : null}
        <input
          className="venues-validity"
          tabIndex={-1}
          required
          aria-label={t("whichDay")}
          value={date}
          onChange={() => undefined}
        />
        <p className="venues-muted">{t("scheduleZone", { timezone: listing.timezone })}</p>
        <BookingOverview listing={listing} />
      </VenueStep>
      {option && option.maxUnits > 1 && !useBundle ? (
        <VenueStep
          id="units"
          title={t(option?.unit === "NIGHT" ? "nightsQuestion" : "bookingUnitsQuestion")}
          section={t("sectionSession")}
        >
          <div className="venues-answer-list">
            {Array.from({ length: option.maxUnits }, (_, index) => index + 1).map((value) => (
              <VenueAnswer
                key={value}
                selected={units === value}
                icon={<Clock size={22} aria-hidden="true" />}
                description={new Intl.NumberFormat(language, {
                  style: "unit",
                  unit: "minute",
                  unitDisplay: "long",
                }).format(option.durationMinutes * value)}
                onClick={() => {
                  setUnits(value);
                  clearSelection();
                }}
              >
                {value} × {optionTitle(option, t)}
              </VenueAnswer>
            ))}
          </div>
        </VenueStep>
      ) : null}
      {pack ? (
        <VenueStep id="bundle" title={t("whichBundle")} section={t("sectionSession")}>
          <div className="venues-answer-list">
            <VenueAnswer
              selected={!useBundle}
              icon={<Ticket size={22} aria-hidden="true" />}
              onClick={() => {
                setBundle(false);
                clearSelection();
              }}
            >
              {t("oneSession")}
            </VenueAnswer>
            <VenueAnswer
              selected={useBundle}
              icon={<Ticket size={22} aria-hidden="true" />}
              description={t("packDiscount", { count: pack.discount })}
              onClick={() => {
                setBundle(true);
                setUnits(1);
                clearSelection();
              }}
            >
              {t("packSessions", { count: pack.count })}
            </VenueAnswer>
          </div>
          <p className="venues-muted">{t("packFirstSession")}</p>
        </VenueStep>
      ) : null}
      {guestQuestions.session.map((question) => (
        <VenueStep
          key={question.id}
          id={question.id}
          title={catalogue(question.label)}
          section={t("sectionSession")}
        >
          <VenueGuestQuestion
            question={question}
            value={guestValues[question.id]}
            onChange={(value) => setGuestValue(question.id, value)}
          />
        </VenueStep>
      ))}
      {listing.kind !== "GYM" && option && option.maxQuantity > option.minQuantity ? (
        <VenueStep
          id="size"
          title={t(
            option?.unit === "NIGHT"
              ? "guestCountQuestion"
              : listing.kind === "CLASS"
                ? "studentCountQuestion"
                : listingActivityCategory === "MOTOR_OFFROAD"
                  ? "driverCountQuestion"
                  : listingActivityCategory === "EQUESTRIAN"
                    ? "riderCountQuestion"
                    : "participantCountQuestion",
          )}
          section={t("sectionSession")}
        >
          <VenueQuantityControl
            compact
            label={t("participants")}
            value={quantity}
            min={option.minQuantity}
            max={option.maxQuantity}
            onChange={(value) => {
              setQuantity(value);
              setOpen(false);
              setOpenSpots(1);
              clearSelection();
            }}
          />
        </VenueStep>
      ) : null}
      {!dateOnlyPass ? (
        <VenueStep
          id="time"
          title={t(option?.unit === "NIGHT" ? "checkInTimeQuestion" : "startTimeQuestion")}
          section={t("sectionSession")}
        >
          <VenueFeedback
            loading={slots.loading}
            error={slots.error ? venueError(slots.error, t, "readError") : undefined}
            retry={slots.retry}
          />
          {slots.value?.slots.length ? (
            <div className="venues-slot-grid">
              {slots.value.slots.map((slot) => (
                <button
                  type="button"
                  className="venues-answer"
                  aria-pressed={selectedSlot?.startsAt === slot.startsAt}
                  disabled={!slot.available}
                  key={slot.startsAt}
                  onClick={() => {
                    onSlot(slot);
                  }}
                >
                  {slotTime(slot.startsAt, date, language)}
                  {!slot.available ? ` · ${t("unavailable")}` : ""}
                </button>
              ))}
            </div>
          ) : null}
          {step === "time" &&
          !selectedSlot &&
          !slots.loading &&
          !slots.error &&
          !slots.value?.slots.some((slot) => slot.available) ? (
            <p>{t("noSlots")}</p>
          ) : null}
          <input
            className="venues-validity"
            type="text"
            tabIndex={-1}
            readOnly={false}
            required
            aria-label={t("pickTime")}
            value={selectedSlot?.startsAt ?? ""}
            onChange={() => undefined}
          />
        </VenueStep>
      ) : null}
    </>
  ).props.children;
}
export function useBookingEquipmentQuestions({
  listing,
  option,
  extraIds,
  toggleExtra,
  guestQuestions,
  guestValues,
  setGuestValue,
  openEligible,
  open,
  setOpen,
  openSpots,
  setOpenSpots,
  quantity,
  clearQuoteForOpenMatch,
}: {
  listing: VenueListing;
  option: VenueOption | undefined;
  extraIds: readonly string[];
  toggleExtra: (id: string, checked: boolean) => void;
  guestQuestions: Questions;
  guestValues: GuestValues;
  setGuestValue: (id: string, value: string | number | undefined) => void;
  openEligible: boolean;
  open: boolean;
  setOpen: (v: boolean) => void;
  openSpots: number;
  setOpenSpots: (v: number) => void;
  quantity: number;
  clearQuoteForOpenMatch: () => void;
}): ReactNode {
  const { t, catalogue, language } = useVenuesText();
  return (
    <>
      {listing.extras.length ? (
        <VenueStep id="extras" title={t("whichExtras")} section={t("sectionEquipment")}>
          <div className="venues-answer-list">
            {listing.extras.map((extra) => (
              <VenueAnswer
                key={extra.id}
                icon={<ShoppingBag size={21} />}
                selected={extraIds.includes(extra.id)}
                description={
                  venueMoney(extra.priceMinor, listing.currency, language) +
                  " · " +
                  t(extra.rateBasis)
                }
                onClick={() => toggleExtra(extra.id, !extraIds.includes(extra.id))}
              >
                {catalogue(extra.name)}
              </VenueAnswer>
            ))}
          </div>
        </VenueStep>
      ) : null}
      {guestQuestions.equipment
        .filter((question) => question.id !== "entry-requirements")
        .map((question) => (
          <VenueStep
            key={question.id}
            id={question.id}
            title={catalogue(question.label)}
            section={t("sectionEquipment")}
          >
            <VenueGuestQuestion
              question={question}
              value={guestValues[question.id]}
              onChange={(value) => setGuestValue(question.id, value)}
            />
          </VenueStep>
        ))}
      {openEligible ? (
        <VenueStep id="open-match" title={t("openMatchWho")} section={t("sectionEquipment")}>
          <div className="venues-answer-list">
            <VenueAnswer
              selected={!open}
              onClick={() => {
                setOpen(false);
                clearQuoteForOpenMatch();
              }}
            >
              {t("keepPrivate")}
            </VenueAnswer>
            <VenueAnswer
              selected={open}
              description={t("openMatchOrganizerPays")}
              onClick={() => {
                setOpen(true);
                clearQuoteForOpenMatch();
              }}
            >
              {t("openMatch")}
            </VenueAnswer>
          </div>
        </VenueStep>
      ) : null}
      {open && openEligible && option ? (
        <VenueStep id="open-spots" title={t("openSpots")} section={t("sectionEquipment")}>
          <VenueQuantityControl
            compact
            label={t("openSpots")}
            min={1}
            max={option.maxQuantity - quantity}
            value={openSpots}
            onChange={(value) => {
              setOpenSpots(value);
              clearQuoteForOpenMatch();
            }}
          />
          <p>{t("openMatchOrganizerPays")}</p>
        </VenueStep>
      ) : null}
      {guestQuestions.equipment
        .filter((question) => question.id === "entry-requirements")
        .map((question) => (
          <VenueStep
            key={question.id}
            id={question.id}
            title={catalogue(question.label)}
            section={t("sectionEquipment")}
          >
            {listing.safety ? (
              <p className="venue-prototype-note">
                {[
                  listing.safety.minimumAge
                    ? catalogue("Minimum age") + " " + listing.safety.minimumAge
                    : "",
                  listing.safety.flags.includes("license") ? catalogue("License required") : "",
                  listing.safety.instructions,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            ) : null}
            <VenueGuestQuestion
              question={question}
              value={guestValues[question.id]}
              onChange={(value) => setGuestValue(question.id, value)}
            />
          </VenueStep>
        ))}
    </>
  ).props.children;
}
export function useBookingContactQuestions({
  listing,
  notes,
  setNotes,
  phone,
  setPhone,
  payment,
  setPayment,
}: {
  listing: VenueListing;
  notes: string;
  setNotes: (v: string) => void;
  phone: string;
  setPhone: (v: string) => void;
  payment: VenuePaymentMethod | "";
  setPayment: (v: VenuePaymentMethod) => void;
}): ReactNode {
  const { t, language } = useVenuesText();
  return (
    <>
      <VenueStep
        id="request"
        actionLabel={notes ? t("next") : t("skip")}
        title={t("customRequestQuestion")}
        section={t("sectionContact")}
      >
        <label className="venue-prototype-field venue-question-input">
          <textarea
            aria-label={t("specialRequests")}
            value={notes}
            maxLength={2000}
            rows={4}
            onChange={(event) => setNotes(event.currentTarget.value)}
          />
        </label>
        {listing.instructions ? <p dir="auto">{listing.instructions}</p> : null}
      </VenueStep>
      <VenueStep
        id="phone"
        title={t("venueCallbackQuestion")}
        section={t("sectionContact")}
        contextIcon={<Phone size={18} />}
      >
        <p className="venue-prototype-note">{t("venueCallbackNote")}</p>
        <GuidedPhoneField
          name="contactPhone"
          country={null}
          value={phone}
          onChange={setPhone}
          language={language}
          countryLabel={t("venueCallingCode")}
          chooseCountry={t("choose")}
          phoneLabel={t("venueCallbackPhone")}
          help={t("venuePhoneHelp")}
          invalidLabel={t("invalid")}
        />
      </VenueStep>
      <VenueStep id="payment" title={t("howPay")} section={t("sectionContact")}>
        <div className="venues-answer-list">
          {listing.paymentMethods.map((value) => (
            <VenueAnswer
              key={value}
              selected={payment === value}
              icon={<Banknote size={22} aria-hidden="true" />}
              onClick={() => setPayment(value)}
            >
              {t(value)}
            </VenueAnswer>
          ))}
        </div>
        <p>{t("offlinePayment")}</p>
        <input
          className="venues-validity"
          tabIndex={-1}
          required
          aria-label={t("howPay")}
          value={payment}
          onChange={() => undefined}
        />
      </VenueStep>
    </>
  ).props.children;
}
