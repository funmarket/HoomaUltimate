import { VENUE_ACTIVITY_CATALOG } from "./venues-catalog.js";
import {
  VENUE_GUEST_PROFILES,
  type VenueGuestQuestion,
  type VenueSafetyFlag,
} from "./venue-guest-catalog.js";
export type { VenueGuestQuestion, VenueSafetyFlag } from "./venue-guest-catalog.js";

export const VENUE_SAFETY_FLAGS = {
  lessons: "Offers lessons",
  gear: "Requires gear sizing",
  camera: "Camera mount available",
  women: "Women-only option",
  license: "License required",
} as const;

export interface VenueGuestPolicy {
  readonly flags: readonly VenueSafetyFlag[];
  readonly minimumAge?: number | undefined;
  readonly instructions?: string | undefined;
}
type GuestListing = {
  readonly activityId: string;
  readonly kind: "RENTAL" | "GYM" | "CLASS";
  readonly customCategory?: string | undefined;
  readonly attributes: Readonly<Record<string, string | number | boolean | readonly string[]>>;
  readonly safety?: VenueGuestPolicy | undefined;
  readonly extras: readonly {
    readonly id: string;
    readonly requiresSizing?: boolean | undefined;
  }[];
};
export interface VenueGuestAnswer {
  readonly id: string;
  readonly label: string;
  readonly kind: "choice" | "number" | "text";
  readonly value: string | number;
}
export type VenueGuestValues = Readonly<Record<string, string | number>>;
const profiles = new Map(
  VENUE_GUEST_PROFILES.flatMap((profile) =>
    profile.activities.map((activity) => [activity, profile] as const),
  ),
);

export function allowedVenueSafetyFlags(
  listing: Pick<GuestListing, "activityId" | "kind" | "customCategory">,
): readonly VenueSafetyFlag[] {
  const profile = profiles.get(listing.activityId);
  if (profile) return profile.flags;
  if (listing.activityId !== "custom") return [];
  if (listing.kind === "GYM") return ["women", "gear"];
  return listing.customCategory === "MOTOR_OFFROAD"
    ? ["lessons", "gear", "camera", "women", "license"]
    : ["lessons", "gear", "camera", "women"];
}

/** Resolve against the saved activity and selected capabilities, never a display label or guessed sport. */
export function venueGuestQuestions(listing: GuestListing, extraIds: readonly string[]) {
  const profile = profiles.get(listing.activityId);
  const session: VenueGuestQuestion[] = [...(profile?.questions ?? [])];
  for (const rule of profile?.variants ?? []) {
    const value = listing.attributes[rule.field];
    const active =
      rule.mode === "list"
        ? Array.isArray(value)
        : rule.mode === "notBoth"
          ? typeof value === "string" && value !== "Both" && value.length > 0
          : value === true;
    if (!active) continue;
    const removedPositions = new Map<string, number>();
    for (const id of rule.remove) {
      const index = session.findIndex((question) => question.id === id);
      if (index >= 0) {
        removedPositions.set(id, index);
        session.splice(index, 1);
      }
    }
    for (const question of rule.add) {
      const options =
        rule.mode === "list" && Array.isArray(value)
          ? question.options?.filter((option) => value.includes(option))
          : question.options;
      if (!options || options.length < 2) continue;
      const after = rule.order
        .slice(rule.order.indexOf(question.id) + 1)
        .find((id) => session.some((item) => item.id === id));
      const position = after
        ? session.findIndex((item) => item.id === after)
        : (removedPositions.get(question.id) ?? session.length);
      session.splice(position, 0, { ...question, options });
    }
  }
  const gear = Boolean(
    listing.safety?.flags.includes("gear") ||
    listing.extras.some(({ id, requiresSizing }) => requiresSizing && extraIds.includes(id)),
  );
  const equipment: VenueGuestQuestion[] = gear
    ? [...(profile?.sizing ?? [{ id: "size-shoe", label: "Shoe size and sizing system" }])]
    : [];
  if (
    listing.safety &&
    (listing.safety.flags.includes("license") ||
      Boolean(listing.safety.minimumAge) ||
      listing.safety.instructions?.trim())
  ) {
    equipment.push({
      id: "entry-requirements",
      label: "Do you meet the entry requirements?",
      options: ["I meet these requirements"],
    });
  }
  return { session, equipment };
}

/** Validate submitted fields against the current listing and exact selected extra IDs.
 * The private booking snapshot owns the resulting labels and values.
 */
export function venueGuestAnswerSnapshot(
  listing: GuestListing,
  extraIds: readonly string[],
  values: VenueGuestValues,
): VenueGuestAnswer[] | null {
  const { session, equipment } = venueGuestQuestions(listing, extraIds);
  return venueAnswerSnapshot([...session, ...equipment], values);
}

export function venueAnswerSnapshot(
  questions: readonly VenueGuestQuestion[],
  values: VenueGuestValues,
): VenueGuestAnswer[] | null {
  if (Object.keys(values).length !== questions.length) return null;
  const answers: VenueGuestAnswer[] = [];
  for (const question of questions) {
    const value = values[question.id];
    if (question.options) {
      if (typeof value !== "string" || !question.options.includes(value)) return null;
    } else if (question.min !== undefined || question.max !== undefined) {
      if (
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        value < (question.min ?? -Infinity) ||
        value > (question.max ?? Infinity)
      )
        return null;
    } else if (typeof value !== "string" || !value.trim() || value.length > 70) return null;
    answers.push({
      id: question.id,
      label: question.label,
      kind: question.options ? "choice" : typeof value === "number" ? "number" : "text",
      value: typeof value === "string" ? value.trim() : value,
    });
  }
  return answers;
}

export const venueGuestProfileCoverage = () =>
  VENUE_ACTIVITY_CATALOG.filter(({ id }) => profiles.has(id)).map(({ id }) => id);
