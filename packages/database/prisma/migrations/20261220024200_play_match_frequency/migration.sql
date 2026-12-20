CREATE TYPE "PlayDisplayFrequency" AS ENUM ('CURRENT', 'WEEKLY', 'BIWEEKLY', 'MONTHLY');

ALTER TABLE "PlayEventDetails" ADD COLUMN "displayFrequency" "PlayDisplayFrequency";
