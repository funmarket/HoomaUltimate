ALTER TABLE "PitchResource"
  ADD COLUMN "baseRateMinor" INTEGER,
  ADD COLUMN "currency" VARCHAR(3),
  ADD CONSTRAINT "PitchResource_price_currency_pair"
    CHECK (
      ("baseRateMinor" IS NULL AND "currency" IS NULL)
      OR (
        "baseRateMinor" IS NOT NULL
        AND "currency" IS NOT NULL
        AND "baseRateMinor" >= 0
        AND "currency" IN ('TND', 'EUR', 'USD')
      )
    );

CREATE TABLE "PitchRateRule" (
  "id" TEXT NOT NULL,
  "resourceId" TEXT NOT NULL,
  "weekday" "PitchWeekday" NOT NULL,
  "startMinute" INTEGER NOT NULL,
  "endMinute" INTEGER NOT NULL,
  "priceMinor" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PitchRateRule_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PitchRateRule_resourceId_fkey"
    FOREIGN KEY ("resourceId") REFERENCES "PitchResource"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PitchRateRule_minute_range"
    CHECK (
      "startMinute" BETWEEN 0 AND 1439
      AND "endMinute" BETWEEN 1 AND 1440
      AND "endMinute" > "startMinute"
    ),
  CONSTRAINT "PitchRateRule_price_nonnegative"
    CHECK ("priceMinor" >= 0)
);

CREATE INDEX "PitchRateRule_resourceId_weekday_startMinute_idx"
  ON "PitchRateRule"("resourceId", "weekday", "startMinute");
