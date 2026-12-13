-- Official report lifecycle and history (additive, local candidate; not applied to any hosted database).
-- The report row is the current version; the action table keeps every step with its actor and reason.
CREATE TYPE "OfficiatingReportStatus" AS ENUM ('SUBMITTED', 'RETURNED', 'CONFIRMING', 'CONFIRMED');
CREATE TYPE "OfficiatingReportActionKind" AS ENUM ('SUBMITTED', 'RETURNED', 'RESUBMITTED', 'CONFIRMING', 'CONFIRMED');

ALTER TABLE "OfficiatingReport"
    ADD COLUMN "status" "OfficiatingReportStatus" NOT NULL DEFAULT 'SUBMITTED',
    ADD COLUMN "returnReason" TEXT,
    ADD COLUMN "returnedByUserId" TEXT,
    ADD COLUMN "returnedAt" TIMESTAMP(3),
    ADD COLUMN "confirmedByUserId" TEXT,
    ADD COLUMN "confirmedAt" TIMESTAMP(3);

ALTER TABLE "OfficiatingReport" ADD CONSTRAINT "OfficiatingReport_returnedBy_fkey"
    FOREIGN KEY ("returnedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OfficiatingReport" ADD CONSTRAINT "OfficiatingReport_confirmedBy_fkey"
    FOREIGN KEY ("confirmedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A return has a reason and a returner; a confirmation has a confirmer and a time. Nothing else is implied.
ALTER TABLE "OfficiatingReport" ADD CONSTRAINT "OfficiatingReport_status_check" CHECK (
    ("status" = 'RETURNED') = ("returnReason" IS NOT NULL AND "returnedByUserId" IS NOT NULL AND "returnedAt" IS NOT NULL)
    AND ("status" IN ('CONFIRMING', 'CONFIRMED')) = ("confirmedByUserId" IS NOT NULL AND "confirmedAt" IS NOT NULL)
);

CREATE TABLE "OfficiatingReportAction" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "action" "OfficiatingReportActionKind" NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "reason" TEXT,
    "boardRevision" INTEGER NOT NULL,
    "factsDigest" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OfficiatingReportAction_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OfficiatingReportAction_revision_check" CHECK ("boardRevision" >= 1),
    CONSTRAINT "OfficiatingReportAction_reason_check" CHECK (
        ("action" IN ('RETURNED')) = ("reason" IS NOT NULL)
    )
);

CREATE INDEX "OfficiatingReportAction_reportId_createdAt_idx" ON "OfficiatingReportAction"("reportId", "createdAt");

ALTER TABLE "OfficiatingReportAction" ADD CONSTRAINT "OfficiatingReportAction_reportId_fkey"
    FOREIGN KEY ("reportId") REFERENCES "OfficiatingReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OfficiatingReportAction" ADD CONSTRAINT "OfficiatingReportAction_actorUserId_fkey"
    FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
