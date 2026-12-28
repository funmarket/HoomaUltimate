import { PlayWhenField } from "../../events/PlayWhenField";

export const TIME_PASSED = "Pick a day and a time that have not passed";
const LEGENDS = { day: "Day", time: "Start time" };

/** When and where, as typed. Null without a time, or when it has passed. */
export function readMeeting(data: FormData) {
  const startsAt = String(data.get("startsAt") ?? "");
  if (!startsAt || Date.parse(startsAt) <= Date.now()) return null;
  return {
    startsAt: new Date(startsAt).toISOString(),
    place: String(data.get("place") ?? "").trim() || null,
  };
}

/** Create Match's own day and time, asked in Arena's words. */
export function StartTimeField({
  start = "",
  active = true,
}: {
  /** What a datetime-local field holds. */
  readonly start?: string;
  readonly active?: boolean;
}) {
  return (
    <PlayWhenField
      kickoffOnly
      active={active}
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
