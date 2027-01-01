import type { VenueListingInput } from "@hooma/contracts/venues";
import { CalendarDays, Clock } from "lucide-react";
import { VenueStep } from "./VenueGuide";
import { useVenuesText } from "./use-venues-text";
import type { ListingChange } from "./ListingCapabilities";

export function useListingClassQuestions(draft: VenueListingInput, update: ListingChange) {
  const { t } = useVenuesText();
  const schedule = draft.attributes["schedule-type"];
  if (draft.kind !== "CLASS" || !(schedule === "Recurring weekly" || schedule === "One-off event"))
    return [];
  const section = t("sectionOffer");
  const date = String(draft.attributes["class-start-date"] ?? "");
  const time = String(draft.attributes["class-start-time"] ?? "");
  const [hour, minute] = time.split(":").map(Number);
  const startMinute = (hour ?? 0) * 60 + (minute ?? 0);
  const weekday = (new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7;
  const fits = Boolean(
    date &&
    time &&
    !draft.blackoutDates.includes(date) &&
    draft.options.every((option) =>
      draft.schedules.some(
        (row) =>
          row.resourceId === option.resourceId &&
          row.weekday === weekday &&
          (!row.fromDate || row.fromDate <= date) &&
          (!row.throughDate || row.throughDate >= date) &&
          row.startMinute <= startMinute &&
          (option.unit === "SESSION"
            ? startMinute + option.durationMinutes <= row.endMinute
            : startMinute < row.endMinute),
      ),
    ),
  );

  return [
    <VenueStep
      key="class-start-date"
      id="class-start-date"
      section={section}
      title={t(schedule === "One-off event" ? "eventDateQuestion" : "firstClassQuestion")}
      contextIcon={<CalendarDays size={19} />}
      answer={date}
    >
      <label className="venue-prototype-field">
        <input
          required
          aria-label={t("date")}
          type="date"
          value={date}
          onChange={(e) =>
            update({
              attributes: { ...draft.attributes, "class-start-date": e.currentTarget.value },
            })
          }
        />
      </label>
    </VenueStep>,
    <VenueStep
      key="class-start-time"
      id="class-start-time"
      section={section}
      title={t("eventTimeQuestion")}
      contextIcon={<Clock size={19} />}
      answer={time}
    >
      <label className="venue-prototype-field">
        <input
          required
          aria-label={t("pickTime")}
          type="time"
          value={time}
          onChange={(e) =>
            update({
              attributes: { ...draft.attributes, "class-start-time": e.currentTarget.value },
            })
          }
        />
      </label>
      <input
        className="venues-validity"
        required
        tabIndex={-1}
        aria-label={t("eventTimeQuestion")}
        value={fits ? "valid" : ""}
        onChange={() => undefined}
      />
      {time && !fits ? <p role="alert">{t("classTimeInvalid")}</p> : null}
    </VenueStep>,
  ];
}
