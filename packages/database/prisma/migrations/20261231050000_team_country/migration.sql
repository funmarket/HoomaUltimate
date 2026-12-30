ALTER TABLE "Team" ADD COLUMN "country" VARCHAR(2);
CREATE INDEX "Team_country_idx" ON "Team"("country");
