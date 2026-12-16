ALTER TABLE "OfficiatingMatch" ADD COLUMN "reviewDeadlineAt" TIMESTAMP(3);
CREATE INDEX "OfficiatingMatch_reviewDeadlineAt_idx" ON "OfficiatingMatch"("reviewDeadlineAt");
ALTER TABLE "OfficiatingReportAction" ALTER COLUMN "actorUserId" DROP NOT NULL;

-- A deadline transition is audited as a system action. The recording referee remains the report submitter.
ALTER TABLE "OfficiatingReport" DROP CONSTRAINT "OfficiatingReport_status_check";
ALTER TABLE "OfficiatingReport" ADD CONSTRAINT "OfficiatingReport_status_check" CHECK (
    ("status" = 'RETURNED') = ("returnReason" IS NOT NULL AND "returnedByUserId" IS NOT NULL AND "returnedAt" IS NOT NULL)
    AND ("status" = 'CONFIRMED') = ("confirmedAt" IS NOT NULL)
    AND ("status" = 'CONFIRMED' OR "confirmedByUserId" IS NULL)
);
ALTER TABLE "OfficiatingReportAction" ADD CONSTRAINT "OfficiatingReportAction_system_actor_check"
    CHECK ("actorUserId" IS NOT NULL OR "action" IN ('SUBMITTED', 'CONFIRMED'));
