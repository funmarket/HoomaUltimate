-- Presentation snapshots only: no relation to a Team or its roster.
ALTER TABLE "OfficiatingPrivateFixture"
  ADD COLUMN "homeBadgeUrl" TEXT,
  ADD COLUMN "awayBadgeUrl" TEXT;
