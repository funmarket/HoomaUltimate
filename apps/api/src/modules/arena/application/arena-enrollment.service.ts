import {
  arenaEnrollmentSchema,
  type ArenaEnrollment,
  type ArenaEnrollmentUpdate,
} from "@hooma/contracts/arena";
import type {
  ArenaEnrollmentRepository,
  ArenaEnrollmentRecord,
} from "./arena-enrollment.repository.js";

function enrollmentResponse(record: ArenaEnrollmentRecord | null): ArenaEnrollment {
  return arenaEnrollmentSchema.parse(
    record
      ? {
          enrolled: true,
          nickname: record.nickname,
          sports: record.sports,
          updatedAt: record.updatedAt.toISOString(),
        }
      : { enrolled: false, nickname: null, sports: [], updatedAt: null },
  );
}

export class ArenaEnrollmentService {
  constructor(private readonly repository: ArenaEnrollmentRepository) {}

  async getMine(userId: string): Promise<ArenaEnrollment> {
    return enrollmentResponse(await this.repository.findActiveByUserId(userId));
  }

  async saveMine(userId: string, input: ArenaEnrollmentUpdate): Promise<ArenaEnrollment> {
    const sports = [...new Set(input.sports)];
    const nickname = input.nickname?.trim() || null;
    return enrollmentResponse(await this.repository.saveSports(userId, sports, nickname));
  }

  async withdrawMine(userId: string): Promise<ArenaEnrollment> {
    await this.repository.withdraw(userId);
    return enrollmentResponse(null);
  }
}
