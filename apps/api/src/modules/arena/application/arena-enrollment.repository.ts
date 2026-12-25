import type { AthletesSport } from "@hooma/contracts/athletes";

export type ArenaEnrollmentRecord = {
  enrolled: true;
  nickname: string | null;
  sports: AthletesSport[];
  shown: boolean;
  /** The Passport photo, when the athlete chose one. */
  photoMediaId: string | null;
  updatedAt: Date;
};

export interface ArenaEnrollmentRepository {
  findActiveByUserId(userId: string): Promise<ArenaEnrollmentRecord | null>;
  saveSports(
    userId: string,
    sports: readonly AthletesSport[],
    nickname: string | null,
  ): Promise<ArenaEnrollmentRecord>;
  /** Null when the member is not in Arena. */
  setShown(userId: string, shown: boolean): Promise<ArenaEnrollmentRecord | null>;
  withdraw(userId: string): Promise<void>;
}
