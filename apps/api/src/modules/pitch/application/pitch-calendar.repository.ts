import type {
  PitchResourceScheduleEntry,
  PitchRentalCurrency,
  PitchRateRule,
} from "@hooma/contracts/pitch";

export type PitchCalendarBooking = {
  readonly id: string;
  readonly status: "ACTIVE" | "COMPLETED";
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly quotedPriceMinor: number;
  readonly quotedCurrency: PitchRentalCurrency;
  readonly paymentStatus: "NOT_REQUIRED" | "UNPAID" | "PAID";
};

export type PitchCalendarBlock = {
  readonly id: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly reason: string | null;
};

export type PitchCalendarConflictWindow = Pick<PitchCalendarBlock, "startsAt" | "endsAt">;

export type PitchCalendarSource = {
  readonly placeId: string;
  readonly resourceId: string;
  readonly resourceName: string;
  readonly slotDurationMinutes: number;
  readonly baseRateMinor: number | null;
  readonly currency: PitchRentalCurrency | null;
  readonly countryCode: string | null;
  readonly resourceArchived: boolean;
  readonly pitchApproved: boolean;
  readonly timeZone: string | null;
  readonly schedules: readonly PitchResourceScheduleEntry[];
  readonly rateRules: readonly PitchRateRule[];
};

export type PitchCalendarRange = {
  readonly startsAt: Date;
  readonly endsAt: Date;
};

export type PitchPublicCalendarSnapshot = {
  readonly source: PitchCalendarSource;
  readonly conflicts: {
    readonly bookings: readonly PitchCalendarConflictWindow[];
    readonly blocks: readonly PitchCalendarConflictWindow[];
  };
};

export type PitchOwnerCalendarSnapshot = {
  readonly source: PitchCalendarSource;
  readonly events: {
    readonly bookings: readonly PitchCalendarBooking[];
    readonly blocks: readonly PitchCalendarBlock[];
  };
};

export interface PitchCalendarRepository {
  readPublicCalendar(
    placeId: string,
    resourceId: string,
    range: PitchCalendarRange,
  ): Promise<PitchPublicCalendarSnapshot | null>;
  readOwnerCalendar(
    userId: string,
    placeId: string,
    resourceId: string,
    range: PitchCalendarRange,
  ): Promise<PitchOwnerCalendarSnapshot | null>;
}
