import {
  pitchAvailabilityWatchCreateSchema,
  type PitchAvailabilityWatchCreateInput,
} from "@hooma/contracts/pitch";
import { calculatePitchRentalQuote } from "./pitch-rental-quote.policy.js";
import { pitchIntervalsOverlap } from "./pitch-schedule-time.js";
import { PitchAvailabilityWatchError } from "./pitch-availability-watch.error.js";
import type { PitchAvailabilityWatchRepository } from "./pitch-availability-watch.repository.js";

export class PitchAvailabilityWatchService {
  constructor(
    private readonly repository: PitchAvailabilityWatchRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async subscribe(
    userId: string,
    placeId: string,
    resourceId: string,
    input: PitchAvailabilityWatchCreateInput,
  ) {
    const parsed = pitchAvailabilityWatchCreateSchema.safeParse(input);
    if (!parsed.success) {
      throw new PitchAvailabilityWatchError(
        400,
        "INVALID_PITCH_AVAILABILITY_WATCH",
        parsed.error.issues[0]?.message ?? "Invalid Pitch availability watch",
      );
    }
    const startsAt = new Date(parsed.data.startsAt);
    const endsAt = new Date(parsed.data.endsAt);
    const now = this.now();
    const result = await this.repository.createIfOccupied({
      userId,
      placeId,
      resourceId,
      startsAt,
      endsAt,
      now,
      evaluate(facts, conflicts, currentTime) {
        const durationMinutes = (endsAt.getTime() - startsAt.getTime()) / 60_000;
        if (!Number.isInteger(durationMinutes)) return "NOT_BOOKABLE";
        const outcome = calculatePitchRentalQuote(
          facts,
          { startsAt: startsAt.toISOString(), durationMinutes },
          [],
          currentTime,
        );
        if (outcome.kind !== "QUOTED" || Date.parse(outcome.quote.endsAt) !== endsAt.getTime()) {
          return "NOT_BOOKABLE";
        }
        return conflicts.some((conflict) =>
          pitchIntervalsOverlap(startsAt, endsAt, conflict.startsAt, conflict.endsAt),
        )
          ? "WATCHABLE"
          : "NOT_OCCUPIED";
      },
    });
    switch (result.kind) {
      case "CREATED":
      case "IDEMPOTENT":
        return result;
      case "RESOURCE_NOT_FOUND":
        throw new PitchAvailabilityWatchError(
          404,
          "PITCH_RESOURCE_NOT_FOUND",
          "Pitch resource not found",
        );
      case "NOT_BOOKABLE":
        throw new PitchAvailabilityWatchError(
          409,
          "PITCH_SLOT_NOT_BOOKABLE",
          "This time cannot be booked under the field's current schedule and rates",
        );
      case "NOT_OCCUPIED":
        throw new PitchAvailabilityWatchError(
          409,
          "PITCH_SLOT_NOT_OCCUPIED",
          "This time is no longer occupied; check current availability",
        );
    }
  }

  async cancel(userId: string, watchId: string) {
    const result = await this.repository.cancel(userId, watchId, this.now());
    if (result.kind === "NOT_FOUND") {
      throw new PitchAvailabilityWatchError(
        404,
        "PITCH_AVAILABILITY_WATCH_NOT_FOUND",
        "Pitch availability watch not found",
      );
    }
    return { kind: result.kind } as const;
  }
}
