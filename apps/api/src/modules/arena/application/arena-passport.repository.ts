import type { ArenaPassportFields, ArenaPassportUpdate } from "@hooma/contracts/arena-passport";
import type { ArenaEnrollmentRecord } from "./arena-enrollment.repository.js";

export type ArenaHighlightRecord = {
  readonly id: string;
  readonly title: string;
  readonly link: string;
  readonly coverMediaId: string;
};
export type ArenaPassportRecord = {
  readonly enrollment: ArenaEnrollmentRecord | null;
  readonly fields: ArenaPassportFields;
  readonly photoMediaId: string | null;
  readonly highlights: readonly ArenaHighlightRecord[];
};

/** Says what to write, seeing the Passport as it stands under its lock. */
export type ArenaPassportDecision = (current: {
  readonly sports: ArenaPassportFields["sports"];
  readonly published: boolean;
  readonly cardLinked: boolean;
}) => ArenaPassportUpdate;

export interface ArenaPassportRepository {
  /** A member who never wrote anything has an empty Passport. */
  read(userId: string): Promise<ArenaPassportRecord>;
  update(userId: string, decide: ArenaPassportDecision): Promise<void>;
  /** Puts a stored picture in place, or none. The one before it is cleaned up. */
  setPhoto(userId: string, mediaId: string | null): Promise<void>;
  addHighlight(
    userId: string,
    input: { readonly title: string; readonly link: string; readonly coverMediaId: string },
  ): Promise<void>;
  removeHighlight(userId: string, highlightId: string): Promise<void>;
}
