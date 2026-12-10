import type { AthletesCalendarCreateInput } from "@hooma/contracts/athletes";
import type { PitchAthletesCalendar } from "../modules/pitch/application/pitch-share-target.repository.js";

interface CalendarCreator {
  create(
    userId: string,
    athletesCommunityId: string,
    input: AthletesCalendarCreateInput,
  ): Promise<{ readonly id: string }>;
}

/** Lets Pitch promote a proposal through the Athletes Calendar owner's own create path. */
export function createPitchAthletesCalendar(calendar: CalendarCreator): PitchAthletesCalendar {
  return {
    async createEntry(userId, athletesId, facts) {
      const entry = await calendar.create(userId, athletesId, {
        title: `${facts.fieldName} · ${facts.placeName}`.slice(0, 120),
        description: `Booked pitch, ${facts.format.replaceAll("_", " ").toLowerCase()}.`,
        location: [facts.address, facts.city].filter(Boolean).join(", ").slice(0, 200),
        meetingPoint:
          facts.latitude !== null && facts.longitude !== null
            ? {
                latitude: facts.latitude,
                longitude: facts.longitude,
                label: facts.placeName.slice(0, 120),
              }
            : null,
        startsAt: facts.startsAt.toISOString(),
        endsAt: facts.endsAt.toISOString(),
        timezone: facts.timezone ?? "UTC",
      });
      return { entryId: entry.id };
    },
  };
}
