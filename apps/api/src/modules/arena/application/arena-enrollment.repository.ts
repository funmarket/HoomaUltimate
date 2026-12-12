import type { AthletesSport } from "@hooma/contracts/athletes";

export type ArenaEnrollmentRecord = {
  enrolled: true;
  nickname: string | null;
  sports: AthletesSport[];
  updatedAt: Date;
};

export interface ArenaEnrollmentRepository {
  findActiveByUserId(userId: string): Promise<ArenaEnrollmentRecord | null>;
  saveSports(
    userId: string,
    sports: readonly AthletesSport[],
    nickname: string | null,
  ): Promise<ArenaEnrollmentRecord>;
  withdraw(userId: string): Promise<void>;
}
