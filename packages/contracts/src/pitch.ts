export * from "./pitch/profile.js";
export * from "./pitch/resources.js";
export * from "./pitch/schedules.js";
export * from "./pitch/pricing.js";
export * from "./pitch/availability.js";
export * from "./pitch/bookings.js";
export * from "./pitch/setup.js";
export * from "./pitch/calendar.js";
export * from "./pitch/watches.js";
export * from "./pitch/events.js";
export * from "./pitch/shares.js";
export * from "./pitch/share-targets.js";

/** Verified ownership presentation, projected from canonical Places; never grants management authority. */
export interface PitchOwnerProfile {
  readonly places: readonly {
    readonly id: string;
    readonly name: string;
    readonly address: string;
    readonly phone: string | null;
    readonly email: string | null;
    readonly websiteUrl: string | null;
  }[];
  readonly nextCursor: string | null;
}
