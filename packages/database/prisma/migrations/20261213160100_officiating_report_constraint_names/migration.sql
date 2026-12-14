-- Name the report's return and confirmation foreign keys by the schema's convention (additive rename; no data change).
ALTER TABLE "OfficiatingReport" RENAME CONSTRAINT "OfficiatingReport_returnedBy_fkey" TO "OfficiatingReport_returnedByUserId_fkey";
ALTER TABLE "OfficiatingReport" RENAME CONSTRAINT "OfficiatingReport_confirmedBy_fkey" TO "OfficiatingReport_confirmedByUserId_fkey";
