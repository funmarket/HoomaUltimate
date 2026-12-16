ALTER TABLE "OfficiatingEvent"
  ADD COLUMN "ownGoal" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "assistUserId" TEXT,
  ADD COLUMN "correctsEventId" TEXT,
  ADD CONSTRAINT "OfficiatingEvent_assistUserId_fkey"
    FOREIGN KEY ("assistUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "OfficiatingEvent_correctsEventId_fkey"
    FOREIGN KEY ("correctsEventId") REFERENCES "OfficiatingEvent"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

ALTER TABLE "TournamentConfirmedFact"
  ADD COLUMN "assists" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "playingSeconds" INTEGER;
ALTER TABLE "TeamGameOfficialFact"
  ADD COLUMN "assists" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "playingSeconds" INTEGER;
