-- Add nullable history without manufacturing announcements for legacy matches.
ALTER TABLE "OfficiatingMatch"
  ADD COLUMN "firstHalfAnnouncedAddedMinutes" INTEGER,
  ADD COLUMN "secondHalfAnnouncedAddedMinutes" INTEGER,
  ADD COLUMN "extraTimeFirstHalfAnnouncedAddedMinutes" INTEGER,
  ADD COLUMN "extraTimeSecondHalfAnnouncedAddedMinutes" INTEGER;
