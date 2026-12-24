CREATE TABLE "PlayOfficialResult" (
    "eventId" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "homeScore" INTEGER NOT NULL,
    "awayScore" INTEGER NOT NULL,
    "facts" JSONB NOT NULL,
    CONSTRAINT "PlayOfficialResult_pkey" PRIMARY KEY ("eventId")
);
CREATE UNIQUE INDEX "PlayOfficialResult_reportId_key" ON "PlayOfficialResult"("reportId");
ALTER TABLE "PlayOfficialResult" ADD CONSTRAINT "PlayOfficialResult_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlayOfficialResult" ADD CONSTRAINT "PlayOfficialResult_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "OfficiatingReport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
