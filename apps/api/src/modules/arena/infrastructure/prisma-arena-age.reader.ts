import { ARENA_ADULT_AGE, ageOn } from "@hooma/contracts/arena-passport";
import type { PrismaClient } from "@hooma/database";
import type { ArenaAgeReader } from "../application/arena-age.reader.js";

export class PrismaArenaAgeReader implements ArenaAgeReader {
  constructor(private readonly database: PrismaClient) {}

  async someoneIsUnder18(userIds: readonly string[], now: Date) {
    const passports = await this.database.arenaAthletePassport.findMany({
      where: { userId: { in: [...userIds] }, birthDate: { not: null } },
      select: { birthDate: true },
    });
    return passports.some(
      ({ birthDate }) =>
        birthDate && ageOn(birthDate.toISOString().slice(0, 10), now) < ARENA_ADULT_AGE,
    );
  }
}
