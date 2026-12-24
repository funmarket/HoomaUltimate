-- CONFIRMING is a reservation taken before Tournament applies the result, so it carries no confirmation fields yet.
-- CONFIRMED must carry both confirmation fields. Replaces the check from 20261213160000 (that migration is not edited).
ALTER TABLE "OfficiatingReport" DROP CONSTRAINT "OfficiatingReport_status_check";

ALTER TABLE "OfficiatingReport" ADD CONSTRAINT "OfficiatingReport_status_check" CHECK (
    ("status" = 'RETURNED') = ("returnReason" IS NOT NULL AND "returnedByUserId" IS NOT NULL AND "returnedAt" IS NOT NULL)
    AND ("status" = 'CONFIRMED') = ("confirmedByUserId" IS NOT NULL AND "confirmedAt" IS NOT NULL)
    AND ("status" = 'CONFIRMED' OR ("confirmedByUserId" IS NULL AND "confirmedAt" IS NULL))
);
