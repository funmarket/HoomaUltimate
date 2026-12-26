import type { RideDestinationInput, RideDestinationSummary } from "@hooma/contracts/rides";

export type DestinationFormState = {
  readonly type: RideDestinationInput["type"];
  readonly eventId: string;
  readonly placeId: string;
  readonly customDestinationLabel: string;
  readonly customDestinationLocation?: {
    readonly latitude: number;
    readonly longitude: number;
  } | null;
};

export const emptyDestination: DestinationFormState = {
  type: "CUSTOM",
  eventId: "",
  placeId: "",
  customDestinationLabel: "",
};

export function errorMessage(reason: unknown, fallback: string): string {
  return reason instanceof Error ? reason.message : fallback;
}

export function dateTimeInputValue(minutesFromNow: number): string {
  const date = new Date(Date.now() + minutesFromNow * 60_000);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

export function dateTimeInputValueFromIso(value: string): string {
  const date = new Date(value);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

export function toIsoDateTime(value: string): string {
  return new Date(value).toISOString();
}

export function destinationInput(state: DestinationFormState): RideDestinationInput {
  if (state.type === "EVENT") return { type: "EVENT", eventId: state.eventId.trim() };
  if (state.type === "PLACE") return { type: "PLACE", placeId: state.placeId.trim() };
  return {
    type: "CUSTOM",
    customDestinationLabel: state.customDestinationLabel.trim(),
    ...(state.customDestinationLocation ?? {}),
  };
}

export function destinationFormState(
  destination: RideDestinationSummary,
  location?: { readonly latitude: number; readonly longitude: number } | null,
): DestinationFormState {
  if (destination.type === "EVENT") {
    return {
      type: "EVENT",
      eventId: destination.eventId,
      placeId: "",
      customDestinationLabel: "",
    };
  }
  if (destination.type === "PLACE") {
    return {
      type: "PLACE",
      eventId: "",
      placeId: destination.placeId,
      customDestinationLabel: "",
    };
  }
  return {
    type: "CUSTOM",
    eventId: "",
    placeId: "",
    customDestinationLabel: destination.label,
    customDestinationLocation: location ?? null,
  };
}

export function destinationLabel(destination: RideDestinationSummary): string {
  switch (destination.type) {
    case "EVENT":
      return destination.title;
    case "PLACE":
      return [destination.name, destination.houma, destination.city].filter(Boolean).join(" - ");
    case "CUSTOM":
      return destination.label;
  }
}

export function formatRideTime(value: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale === "en" ? undefined : locale, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function passengerLabel(participation: {
  readonly passengerUserId: string;
  readonly passenger: {
    readonly displayName: string;
    readonly username: string;
    readonly photoUrl: string | null;
  } | null;
}): string {
  const presentation = participation.passenger;
  if (presentation) return `${presentation.displayName} (@${presentation.username})`;
  return `Passenger ${participation.passengerUserId.slice(0, 8)}`;
}

/**
 * Match Day, HOOMA Places, Pick Me Up and one-driver Requests are matched by selecting a responding
 * driver, read from the stored journey identity and audience. The server enforces the same rule; this only hides the manual action.
 */
export function isDriverSelectionRequest(request: {
  readonly matchDayLeg?: unknown;
  readonly endpointPolicy?: unknown;
  readonly audience: { readonly scope: string };
}): boolean {
  return (
    request.audience.scope === "DRIVER" ||
    request.matchDayLeg != null ||
    request.endpointPolicy != null
  );
}

/**
 * The saved journey direction in words, from the stored enums only. A driver learns whether the trip
 * goes to or from the venue without the passenger's private pickup. Ordinary Requests have none.
 */
export function rideDirectionLabel(request: {
  readonly matchDayLeg?: "TO_GAME" | "OFF_GAME" | null | undefined;
  readonly endpointPolicy?:
    "HOOMA_PLACE_DESTINATION" | "HOOMA_PLACE_PICKUP" | "CURRENT_LOCATION_PICKUP" | null | undefined;
}): string | null {
  if (request.matchDayLeg === "TO_GAME") return "Match Day · Ride to the game";
  if (request.matchDayLeg === "OFF_GAME") return "Match Day · Ride from the game";
  if (request.endpointPolicy === "HOOMA_PLACE_DESTINATION") return "HOOMA Places · Ride to a place";
  if (request.endpointPolicy === "HOOMA_PLACE_PICKUP") return "HOOMA Places · Pick up from a place";
  if (request.endpointPolicy === "CURRENT_LOCATION_PICKUP")
    return "Pick Me Up · From the passenger";
  return null;
}

/** The match of a stadium ride, as the driver reads it. */
export function teamsLabel(teams: { readonly teamA: string; readonly teamB: string }): string {
  return `${teams.teamA} vs ${teams.teamB}`;
}
