import {
  arenaEnrollmentSchema,
  type ArenaEnrollment,
  type ArenaEnrollmentUpdate,
} from "@hooma/contracts/arena";
import type { ArenaAgeReader } from "./arena-age.reader.js";
import type {
  ArenaEnrollmentRepository,
  ArenaEnrollmentRecord,
} from "./arena-enrollment.repository.js";
import { OWN_PICTURES_PATH } from "./arena-passport-pictures.js";
import { tooYoungForArena } from "../domain/arena-age.js";
import { ArenaChallengeError } from "../domain/arena-challenge-error.js";

export function enrollmentResponse(record: ArenaEnrollmentRecord | null): ArenaEnrollment {
  return arenaEnrollmentSchema.parse(
    record
      ? {
          enrolled: true,
          nickname: record.nickname,
          sports: record.sports,
          shown: record.shown,
          photoUrl: record.photoMediaId && `${OWN_PICTURES_PATH}/${record.photoMediaId}`,
          updatedAt: record.updatedAt.toISOString(),
        }
      : { enrolled: false, nickname: null, sports: [], shown: false, updatedAt: null },
  );
}

export class ArenaEnrollmentService {
  constructor(
    private readonly repository: ArenaEnrollmentRepository,
    private readonly ages: ArenaAgeReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getMine(userId: string): Promise<ArenaEnrollment> {
    return enrollmentResponse(await this.repository.findActiveByUserId(userId));
  }

  async saveMine(userId: string, input: ArenaEnrollmentUpdate): Promise<ArenaEnrollment> {
    if (await this.ages.someoneIsUnder16([userId], this.now())) throw tooYoungForArena();
    const sports = [...new Set(input.sports)];
    const nickname = input.nickname?.trim() || null;
    return enrollmentResponse(await this.repository.saveSports(userId, sports, nickname));
  }

  async setShown(userId: string, shown: boolean): Promise<ArenaEnrollment> {
    const record = await this.repository.setShown(userId, shown);
    if (!record) {
      throw new ArenaChallengeError(409, "ARENA_ENROLLMENT_REQUIRED", "Choose your sports first");
    }
    return enrollmentResponse(record);
  }

  async withdrawMine(userId: string): Promise<ArenaEnrollment> {
    await this.repository.withdraw(userId);
    return enrollmentResponse(null);
  }
}
