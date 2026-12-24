-- NULL keeps the existing Home discovery policy for legacy games.
ALTER TABLE "PlayEventDetails" ADD COLUMN "homeNowShared" BOOLEAN;
