import { PlayWhenField } from "../../events/PlayWhenField";

export const TIME_PASSED = "Pick a time that has not passed";
const LEGENDS = { day: "Day", time: "Start time" };

/** When and where, as typed. Null when that time has passed. */
export function readMeeting(data: FormData) {
  const startsAt = String(data.get("startsAt") ?? "");
  if (startsAt && Date.parse(startsAt) <= Date.now()) return null;
  return {
    startsAt: startsAt ? new Date(startsAt).toISOString() : null,
    place: String(data.get("place") ?? "").trim() || null,
  };
}

/** Create Match's own day and time, asked in Arena's words. */
export function StartTimeField({
  start = "",
  active = true,
  optional = false,
}: {
  /** What a datetime-local field holds. */
  readonly start?: string;
  readonly active?: boolean;
  readonly optional?: boolean;
}) {
  return (
    <PlayWhenField
      kickoffOnly
      active={active}
      optional={optional}
      defaultStart={start}
      defaultEnd=""
      legends={LEGENDS}
    />
  );
}

export function PlaceField({ place = "" }: { readonly place?: string }) {
  return (
    <label className="play-field">
      <span>
        Place <small>(optional)</small>
      </span>
      <input
        className="play-input"
        name="place"
        autoComplete="off"
        maxLength={120}
        defaultValue={place}
        placeholder="Where you meet"
      />
    </label>
  );
}
