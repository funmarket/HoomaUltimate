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
  units,
  selectedSlot,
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
  readonly units: number;
  readonly selectedSlot: VenueSlot | undefined;
  readonly quote: VenueQuote | undefined;
  readonly payment: VenuePaymentMethod | "";
  readonly extraIds: readonly string[];
  readonly notes: string;
  readonly phone: string;
  readonly guestQuestions: readonly VenueGuestQuestion[];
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
  const minutes = option ? option.durationMinutes * units : 0;
  const dayUnit = minutes >= 1440 && minutes % 1440 === 0;
  const duration = new Intl.NumberFormat(language, {
    style: "unit",
    unit: dayUnit ? "day" : "minute",
    unitDisplay: "short",
  }).format(dayUnit ? minutes / 1440 : minutes);
  const rows = [
    ...(listing.options.length > 1
      ? [
          {
            step: "option",
            label: t("whichOffer"),
            value: option ? optionTitle(option, t) : t("choose"),
          },
        ]
      : []),
    { step: "date", label: t("date"), value: date },
    ...(option && option.maxUnits > 1
      ? [{ step: "units", label: t("consecutive"), value: String(units) }]
      : []),
    ...(option && option.maxQuantity > option.minQuantity
      ? [{ step: "size", label: t("participants"), value: String(quantity) }]
      : []),
    {
      step: "time",
      label: t("pickTime"),
      value: start ? venueDateTime(start, language) : t("choose"),
    },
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
    ...guestQuestions.map((question) => ({
      step: question.id,
      label: catalogue(question.label),
      value: question.options
        ? catalogue(String(guestValues[question.id] ?? ""))
        : String(guestValues[question.id] ?? ""),
    })),
    { step: "phone", label: t("contactPhone"), value: phone },
    { step: "payment", label: t("howPay"), value: payment ? t(payment) : t("choose") },
    ...(notes ? [{ step: "request", label: t("specialRequests"), value: notes }] : []),
  ];
  return (
    <div className="venues-review">
      <section className="venues-review__summary">
        <strong className="venues-review__title" dir="auto">
          {listing.title}
        </strong>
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
          </dl>
        ) : (
          <button
            type="button"
            className="hooma-touch-action hooma-touch-action--primary"
            disabled={pending || !selectedSlot}
            onClick={onCalculate}
          >
            {t(pending ? "loading" : "getQuote")}
          </button>
        )}
      </section>
      <section className="venues-review__rows">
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
    </div>
  );
}
