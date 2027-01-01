import { canOpenVenueMatch, venueClassPack } from "@hooma/contracts/venues";
import type {
  VenueListing,
  VenueOption,
  VenuePaymentMethod,
  VenueQuote,
  VenueSlot,
  VenueGuestQuestion,
  VenueGuestValues,
} from "@hooma/contracts/venues";
import { CalendarDays, ChevronRight, Clock, MapPin } from "lucide-react";
import { optionTitle } from "./venue-catalogue";
import { venueDateTime, venueMoney } from "./venue-presentation";
import { useVenuesText } from "./use-venues-text";

export function VenueBookingReview({
  listing,
  option,
  date,
  quantity,
  openSpots,
  reservedQuantity,
  units,
  bundle,
  selectedSlot,
  dateOnlyPass,
  quote,
  payment,
  extraIds,
  notes,
  phone,
  guestQuestions,
  guestValues,
  pending,
  onCalculate,
  onEdit,
}: {
  readonly listing: VenueListing;
  readonly option: VenueOption | undefined;
  readonly date: string;
  readonly quantity: number;
  readonly openSpots: number;
  readonly reservedQuantity: number;
  readonly units: number;
  readonly bundle: boolean;
  readonly selectedSlot: VenueSlot | undefined;
  readonly dateOnlyPass: boolean;
  readonly quote: VenueQuote | undefined;
  readonly payment: VenuePaymentMethod | "";
  readonly extraIds: readonly string[];
  readonly notes: string;
  readonly phone: string;
  readonly guestQuestions: {
    readonly session: readonly VenueGuestQuestion[];
    readonly equipment: readonly VenueGuestQuestion[];
  };
  readonly guestValues: VenueGuestValues;
  readonly pending: boolean;
  readonly onCalculate: () => void;
  readonly onEdit: (step: string) => void;
}) {
  const { t, catalogue, language } = useVenuesText();
  const money = (amount: number) =>
    venueMoney(amount, quote?.currency ?? listing.currency, language);
  const city = listing.place?.city ?? listing.standaloneLocation?.city;
  const start = quote?.startsAt ?? selectedSlot?.startsAt;
  const end = quote?.endsAt ?? selectedSlot?.endsAt;
  const pack = option ? venueClassPack(listing, option) : null;
  const minutes = option ? option.durationMinutes * units : 0;
  const dayUnit = minutes >= 1440 && minutes % 1440 === 0;
  const duration = new Intl.NumberFormat(language, {
    style: "unit",
    unit: dayUnit ? "day" : "minute",
    unitDisplay: "short",
  }).format(dayUnit ? minutes / 1440 : minutes);
  const guestRows = (questions: readonly VenueGuestQuestion[]) =>
    questions.map((question) => ({
      step: question.id,
      label: catalogue(question.label),
      value: question.options
        ? catalogue(String(guestValues[question.id] ?? ""))
        : String(guestValues[question.id] ?? ""),
    }));
  const groups = [
    {
      label: t("sectionSession"),
      rows: [
        ...(listing.options.length > 1
          ? [
              {
                step: "option",
                label: t("bookingOptionQuestion"),
                value: option ? optionTitle(option, t) : t("choose"),
              },
            ]
          : []),
        {
          step: "date",
          label: t(
            listing.kind === "GYM"
              ? "planStartQuestion"
              : option?.unit === "NIGHT"
                ? "checkInDayQuestion"
                : dateOnlyPass
                  ? "passStartQuestion"
                  : "bookingDayQuestion",
          ),
          value: date,
        },
        ...(option && option.maxUnits > 1 && !bundle
          ? [
              {
                step: "units",
                label: t(option?.unit === "NIGHT" ? "nightsQuestion" : "bookingUnitsQuestion"),
                value: String(units),
              },
            ]
          : []),
        ...(pack
          ? [
              {
                step: "bundle",
                label: t("whichBundle"),
                value: bundle ? t("packSessions", { count: pack.count }) : t("oneSession"),
              },
            ]
          : []),
        ...guestRows(guestQuestions.session),
        ...(listing.kind !== "GYM" && option && option.maxQuantity > option.minQuantity
          ? [{ step: "size", label: t("participants"), value: String(quantity) }]
          : []),
        ...(!dateOnlyPass
          ? [
              {
                step: "time",
                label: t(option?.unit === "NIGHT" ? "checkInTimeQuestion" : "startTimeQuestion"),
                value: start ? venueDateTime(start, language) : t("choose"),
              },
            ]
          : []),
      ],
    },
    {
      label: t("sectionEquipment"),
      rows: [
        ...(listing.extras.length
          ? [
              {
                step: "extras",
                label: t("whichExtras"),
                value:
                  listing.extras
                    .filter(({ id }) => extraIds.includes(id))
                    .map(({ name }) => name)
                    .join(", ") || "—",
              },
            ]
          : []),
        ...guestRows(
          guestQuestions.equipment.filter((question) => question.id !== "entry-requirements"),
        ),
        ...(option && canOpenVenueMatch(listing, option) && quantity < option.maxQuantity
          ? [
              {
                step: "open-match",
                label: t("openMatchWho"),
                value: t(openSpots ? "openMatch" : "keepPrivate"),
              },
            ]
          : []),
        ...(openSpots
          ? [{ step: "open-spots", label: t("openSpots"), value: String(openSpots) }]
          : []),
        ...guestRows(
          guestQuestions.equipment.filter((question) => question.id === "entry-requirements"),
        ),
      ],
    },
    {
      label: t("sectionContact"),
      rows: [
        { step: "request", label: t("customRequestQuestion"), value: notes || "—" },
        { step: "phone", label: t("venueCallbackQuestion"), value: phone },
        { step: "payment", label: t("howPay"), value: payment ? t(payment) : t("choose") },
      ],
    },
  ];
  return (
    <div className="venues-review">
      <section className="venues-review__summary">
        <strong className="venues-review__title" dir="auto">
          {listing.title}
        </strong>
        {option ? <p dir="auto">{optionTitle(option, t)}</p> : null}
        {city ? (
          <p>
            <MapPin size={16} aria-hidden="true" /> <span dir="auto">{city}</span>
          </p>
        ) : null}
        <p>
          <CalendarDays size={16} aria-hidden="true" />{" "}
          <span>{start ? venueDateTime(start, language) : date}</span>
        </p>
        {end ? (
          <p>
            <Clock size={16} aria-hidden="true" />{" "}
            <span>
              {venueDateTime(end, language)} · {option ? duration : ""}
            </span>
          </p>
        ) : null}
        {quote ? (
          <dl className="venues-review__prices">
            {quote.lines.map((line, index) => (
              <div key={index}>
                <dt dir="auto">
                  {line.label} × {new Intl.NumberFormat(language).format(line.quantity)}
                </dt>
                <dd>{money(line.amountMinor)}</dd>
              </div>
            ))}
            <div className="venues-review__total">
              <dt>{t("total")}</dt>
              <dd>{money(quote.totalMinor)}</dd>
            </div>
            {quote.includedSessions ? (
              <div>
                <dt>{t("packFirstSession")}</dt>
                <dd>{t("packSessions", { count: quote.includedSessions })}</dd>
              </div>
            ) : null}
            {openSpots > 0 ? (
              <div>
                <dt>{t("estimatedShare")}</dt>
                <dd>{money(Math.round(quote.totalMinor / reservedQuantity))}</dd>
              </div>
            ) : null}
          </dl>
        ) : (
          <button
            type="button"
            className="hooma-touch-action hooma-touch-action--primary"
            disabled={pending || (!selectedSlot && !(dateOnlyPass && date))}
            onClick={onCalculate}
          >
            {t(pending ? "loading" : "getQuote")}
          </button>
        )}
      </section>
      {groups
        .filter(({ rows }) => rows.length)
        .map(({ label: section, rows }) => (
          <section key={section} className="venues-review__rows">
            <h3 className="venues-review__section">{section}</h3>
            {rows.map(({ step, label, value }) => (
              <button
                type="button"
                key={label}
                className="venues-review__row"
                onClick={() => onEdit(step)}
              >
                <span>
                  <small>{label}</small>
                  <strong dir="auto">{value}</strong>
                </span>
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            ))}
          </section>
        ))}
    </div>
  );
}
