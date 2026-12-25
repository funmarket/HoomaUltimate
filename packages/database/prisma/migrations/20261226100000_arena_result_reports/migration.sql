-- Both athletes report a result with a photo; a platform admin settles disputes. Additive only.
CREATE TYPE "ArenaResultResolution" AS ENUM ('MATCHED_REPORTS', 'SINGLE_REPORT_TIMEOUT', 'ADMIN_ACCEPTED_REPORT', 'ADMIN_VOID');

ALTER TABLE "ArenaChallenge"
  ADD COLUMN "resultDueAt" TIMESTAMP(3),
  ADD COLUMN "resolution" "ArenaResultResolution",
  ADD COLUMN "resolvedAt" TIMESTAMP(3),
  ADD COLUMN "moderatorNotes" TEXT;

ALTER TABLE "ArenaChallengeResultProposal"
  ADD COLUMN "proofObjectKey" TEXT,
  ADD COLUMN "proofContentType" TEXT;

CREATE INDEX "ArenaChallenge_status_resultDueAt_idx" ON "ArenaChallenge"("status", "resultDueAt");
