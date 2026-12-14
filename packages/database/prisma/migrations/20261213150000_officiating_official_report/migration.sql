-- Official report for a Referee Board fixture (additive, local candidate; not applied to any hosted database).
-- One submitted report per fixture; facts are taken from the board at full time, never from the Tournament result.
CREATE TABLE "OfficiatingReport" (
    "id" TEXT NOT NULL,
    "officiatingMatchId" TEXT NOT NULL,
    "submittedByUserId" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "boardRevision" INTEGER NOT NULL,
    "homeScore" INTEGER NOT NULL,
    "awayScore" INTEGER NOT NULL,
    "firstHalfStoppageSeconds" INTEGER NOT NULL,
    "secondHalfStoppageSeconds" INTEGER NOT NULL,
    "eventCount" INTEGER NOT NULL,
    "factsDigest" TEXT NOT NULL,

    CONSTRAINT "OfficiatingReport_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OfficiatingReport_facts_check" CHECK (
        "boardRevision" >= 1
        AND "homeScore" >= 0
        AND "awayScore" >= 0
        AND "firstHalfStoppageSeconds" >= 0
        AND "secondHalfStoppageSeconds" >= 0
        AND "eventCount" >= 0
    )
);

CREATE UNIQUE INDEX "OfficiatingReport_officiatingMatchId_key" ON "OfficiatingReport"("officiatingMatchId");

ALTER TABLE "OfficiatingReport" ADD CONSTRAINT "OfficiatingReport_officiatingMatchId_fkey"
    FOREIGN KEY ("officiatingMatchId") REFERENCES "OfficiatingMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OfficiatingReport" ADD CONSTRAINT "OfficiatingReport_submittedByUserId_fkey"
    FOREIGN KEY ("submittedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
