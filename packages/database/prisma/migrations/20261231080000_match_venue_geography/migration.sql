ALTER TABLE "PlayEventDetails" ADD COLUMN "venueCity" VARCHAR(100);
ALTER TABLE "TeamChallenge" ADD COLUMN "venueCity" VARCHAR(100), ADD COLUMN "venueCountryCode" VARCHAR(2);
ALTER TABLE "TeamGame" ADD COLUMN "venueCity" VARCHAR(100), ADD COLUMN "venueCountryCode" VARCHAR(2);
ALTER TABLE "TeamGameScheduleProposal" ADD COLUMN "venueCity" VARCHAR(100), ADD COLUMN "venueCountryCode" VARCHAR(2);
