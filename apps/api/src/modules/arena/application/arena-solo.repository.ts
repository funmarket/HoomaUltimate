import type { ArenaStreamProvider } from "@hooma/contracts/arena-live";
import type { ArenaSoloKind } from "@hooma/contracts/arena-solo";

export type ArenaSoloRecord = {
  readonly id: string;
  readonly userId: string;
  readonly kind: ArenaSoloKind;
  readonly name: string;
  readonly provider: ArenaStreamProvider;
  readonly ref: string;
  readonly startedAt: Date;
  readonly finishedAt: Date | null;
  readonly hiddenAt: Date | null;
};

export interface ArenaSoloRepository {
  /** Ends the athlete's live before it: one at a time. Null when they are not in Arena. */
  start(
    input: Pick<ArenaSoloRecord, "userId" | "kind" | "name" | "provider" | "ref" | "startedAt">,
  ): Promise<ArenaSoloRecord | null>;
  find(id: string): Promise<ArenaSoloRecord | null>;
  /** The athlete's own live, started since `since` and not finished. */
  findOwn(userId: string, since: Date): Promise<ArenaSoloRecord | null>;
  /** Everything to watch: started since `since`, not finished, not hidden. The latest first. */
  list(since: Date): Promise<readonly ArenaSoloRecord[]>;
  finish(id: string, now: Date): Promise<void>;
  /** Who stepped into the circle, the first ones first. */
  listCircle(id: string): Promise<readonly string[]>;
  /** False when the member is not in Arena. */
  stepIn(id: string, userId: string): Promise<boolean>;
  stepOut(id: string, userId: string): Promise<void>;
  /** One report per member; enough of them hide it. */
  report(id: string, reporterUserId: string, now: Date): Promise<void>;
}
