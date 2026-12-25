-- The two teams of a Match Day stadium Request. Additive: two nullable columns with no default, so
-- existing rows are not rewritten, need no backfill and stay valid. Older API versions keep working.
-- NOT VALID applies the pair rule to every new write without scanning the table under the lock.
ALTER TABLE "RideRequest"
  ADD COLUMN "teamAName" VARCHAR(60),
  ADD COLUMN "teamBName" VARCHAR(60),
  ADD CONSTRAINT "RideRequest_teams_pair_check"
    CHECK (("teamAName" IS NULL) = ("teamBName" IS NULL)) NOT VALID;

ALTER TABLE "RideRequest" VALIDATE CONSTRAINT "RideRequest_teams_pair_check";
