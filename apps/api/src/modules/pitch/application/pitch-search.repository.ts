import type {
  PitchAvailabilitySearchQuery,
  PitchRentalCurrency,
  PitchRateRule,
  PitchResourceEnvironment,
  PitchResourceSurfaceType,
  PitchResourceScheduleEntry,
} from "@hooma/contracts/pitch";
import type { FootballFormatInput } from "@hooma/contracts";

export type PitchSearchCandidate = {
  readonly resourceId: string;
  readonly resourceName: string;
  readonly format: FootballFormatInput;
  readonly surfaceType: PitchResourceSurfaceType;
  readonly environment: PitchResourceEnvironment;
  readonly floodlit: boolean;
  readonly slotDurationMinutes: number;
  readonly baseRateMinor: number | null;
  readonly currency: PitchRentalCurrency | null;
  readonly countryCode: string | null;
  readonly timeZone: string;
  readonly place: {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly address: string;
    readonly city: string | null;
    readonly houma: string | null;
    readonly latitude: number | null;
    readonly longitude: number | null;
    readonly submissionOrigin: "OWNER" | "FANHUB" | null;
    readonly directorySource: "OWNER" | "FANHUB" | null;
    readonly hasActiveVerifiedOwnership: boolean;
  };
};

export type PitchSearchSchedule = PitchResourceScheduleEntry & { readonly resourceId: string };

export type PitchSearchBlock = {
  readonly resourceId: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
};

export type PitchSearchBooking = PitchSearchBlock;

export type PitchSearchRateRule = PitchRateRule & { readonly resourceId: string };

export interface PitchSearchRepository {
  withReadSnapshot<T>(read: (repository: PitchSearchSnapshot) => Promise<T>): Promise<T>;
}

export interface PitchSearchSnapshot {
  listCandidates(
    query: PitchAvailabilitySearchQuery,
  ): Promise<{ readonly items: readonly PitchSearchCandidate[]; readonly hasMore: boolean }>;
  listSchedules(
    resourceIds: readonly string[],
    weekday: PitchResourceScheduleEntry["weekday"],
  ): Promise<readonly PitchSearchSchedule[]>;
  listActiveBlocks(
    resourceIds: readonly string[],
    startsAt: Date,
    endsAt: Date,
  ): Promise<readonly PitchSearchBlock[]>;
  listActiveBookings(
    resourceIds: readonly string[],
    startsAt: Date,
    endsAt: Date,
  ): Promise<readonly PitchSearchBooking[]>;
  listRateRules(
    resourceIds: readonly string[],
  ): Promise<readonly (PitchRateRule & { readonly resourceId: string })[]>;
}
