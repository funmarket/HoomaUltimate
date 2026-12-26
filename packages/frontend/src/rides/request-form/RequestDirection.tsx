import { RideChoiceSwitch } from "../RideChoiceSwitch";

export interface RequestJourney {
  readonly direction: "TO" | "FROM";
  readonly hoomaPlaces: boolean;
  readonly matchDayRide: boolean;
  readonly pickMeUp: boolean;
}

/** To or from the venue, for the two venue journeys; the ordinary request has no direction. */
export function RequestDirection({
  direction,
  hoomaPlaces,
  matchDayRide,
  fixed,
  onChoose,
}: RequestJourney & {
  /** The direction of a saved request can no longer change. */
  readonly fixed: boolean;
  readonly onChoose: (direction: "TO" | "FROM") => void;
}) {
  if (!hoomaPlaces && !matchDayRide) return null;
  const label = hoomaPlaces ? "HOOMA Places direction" : "Match Day direction";
  const titles = hoomaPlaces
    ? { TO: "Ride To HOOMA Places", FROM: "Pick Up From HOOMA Places" }
    : { TO: "To The Game", FROM: "Off The Game" };
  return fixed ? (
    <p className="ride-state">
      {label}: <strong>{titles[direction]}</strong>. It is fixed once this Ride request is created.
    </p>
  ) : (
    <RideChoiceSwitch
      label={label}
      selectedId={direction}
      options={[
        { id: "TO", title: titles.TO },
        { id: "FROM", title: titles.FROM },
      ]}
      onSelect={(id) => onChoose(id === "FROM" ? "FROM" : "TO")}
    />
  );
}
