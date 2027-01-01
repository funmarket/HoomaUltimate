import type { VenueListingInput, VenueSchedule } from "@hooma/contracts/venues";
import type { ListingChange } from "./ListingCapabilities";
import { newSchedule, NumberField, ResourceSelect } from "./ListingOfferEditor";
import { venueWeekdays } from "./venue-catalogue";
import { useVenuesText } from "./use-venues-text";

function minuteLabel(value: number) {
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

function ClockField({
  label,
  minute,
  onChange,
  end = false,
}: {
  readonly label: string;
  readonly minute: number;
  readonly onChange: (value: number) => void;
  readonly end?: boolean;
}) {
  return (
    <label className="hooma-touch-field">
      {label}
      <input
        required
        type="text"
        pattern={end ? "(?:[01][0-9]|2[0-3]):[0-5][0-9]|24:00" : "(?:[01][0-9]|2[0-3]):[0-5][0-9]"}
        placeholder="HH:MM"
        maxLength={5}
        defaultValue={minuteLabel(minute)}
        onChange={(event) => {
          const [hours, minutes] = event.currentTarget.value.split(":").map(Number);
          if (hours !== undefined && minutes !== undefined && event.currentTarget.validity.valid)
            onChange(hours * 60 + minutes);
        }}
      />
    </label>
  );
}

export function ListingSchedules({
  draft,
  update,
  part = "hours",
}: {
  readonly part?: "hours" | "closures";
  readonly draft: VenueListingInput;
  readonly update: ListingChange;
}) {
  const { t } = useVenuesText();
  const [resource] = draft.resources;
  function change(index: number, patch: Partial<VenueSchedule>) {
    update({
      schedules: draft.schedules.map((schedule, position) =>
        index === position ? { ...schedule, ...patch } : schedule,
      ),
    });
  }
  if (part === "closures")
    return (
      <div className="venues-editor">
        <fieldset>
          <legend>{t("closures")}</legend>
          {draft.blackoutDates.map((day, index) => (
            <div key={index} className="venues-row">
              <label className="hooma-touch-field">
                {t("date")}
                <input
                  type="date"
                  required
                  value={day}
                  onChange={(event) =>
                    update({
                      blackoutDates: draft.blackoutDates.map((value, position) =>
                        position === index ? event.currentTarget.value : value,
                      ),
                    })
                  }
                />
              </label>
              <button
                type="button"
                className="hooma-touch-action"
                onClick={() =>
                  update({
                    blackoutDates: draft.blackoutDates.filter((_, position) => position !== index),
                  })
                }
              >
                {t("remove")}
              </button>
            </div>
          ))}
          <button
            type="button"
            className="hooma-touch-action"
            disabled={draft.blackoutDates.length >= 120}
            onClick={() => update({ blackoutDates: [...draft.blackoutDates, ""] })}
          >
            {t("addClosure")}
          </button>
        </fieldset>
      </div>
    );
  return (
    <div className="venues-editor">
      {draft.schedules.map((schedule, index) => (
        <fieldset key={index}>
          <legend>
            {t("opening")} {index + 1}
          </legend>
          <ResourceSelect
            resources={draft.resources}
            selected={schedule.resourceId}
            t={t}
            onChange={(resourceId) => change(index, { resourceId })}
          />
          <label className="hooma-touch-field">
            {t("weekday")}
            <select
              value={schedule.weekday}
              onChange={(event) => change(index, { weekday: Number(event.currentTarget.value) })}
            >
              {venueWeekdays.map((day, value) => (
                <option key={day} value={value}>
                  {t(day)}
                </option>
              ))}
            </select>
          </label>
          <ClockField
            label={t("opens")}
            minute={schedule.startMinute}
            onChange={(startMinute) => change(index, { startMinute })}
          />
          <ClockField
            label={t("closes")}
            minute={schedule.endMinute}
            end
            onChange={(endMinute) => change(index, { endMinute })}
          />
          <NumberField
            label={t("cadence")}
            value={schedule.cadenceMinutes}
            min={1}
            max={1440}
            required={false}
            onChange={(minutes) => change(index, { cadenceMinutes: minutes || undefined })}
          />
          <label className="hooma-touch-field">
            {t("fromDate")}
            <input
              type="date"
              value={schedule.fromDate ?? ""}
              onChange={(event) =>
                change(index, { fromDate: event.currentTarget.value || undefined })
              }
            />
          </label>
          <label className="hooma-touch-field">
            {t("throughDate")}
            <input
              type="date"
              value={schedule.throughDate ?? ""}
              onChange={(event) =>
                change(index, { throughDate: event.currentTarget.value || undefined })
              }
            />
          </label>
          {draft.schedules.length > 1 ? (
            <button
              type="button"
              className="hooma-touch-action"
              onClick={() =>
                update({ schedules: draft.schedules.filter((_, position) => position !== index) })
              }
            >
              {t("remove")}
            </button>
          ) : null}
        </fieldset>
      ))}
      <button
        type="button"
        className="hooma-touch-action"
        disabled={!resource || draft.schedules.length >= 120}
        onClick={() => {
          if (resource) update({ schedules: [...draft.schedules, newSchedule(resource.id)] });
        }}
      >
        {t("addHours")}
      </button>
    </div>
  );
}
