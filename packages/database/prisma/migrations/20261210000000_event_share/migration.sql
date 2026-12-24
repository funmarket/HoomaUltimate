-- Additive: revocable Play-game share links (token hash only).
CREATE TABLE "EventShare" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "EventShare_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EventShare_tokenHash_key" ON "EventShare"("tokenHash");
CREATE INDEX "EventShare_eventId_revokedAt_idx" ON "EventShare"("eventId", "revokedAt");

ALTER TABLE "EventShare" ADD CONSTRAINT "EventShare_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EventShare" ADD CONSTRAINT "EventShare_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
