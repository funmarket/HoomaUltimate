-- Play referee invitations for handles that have no account yet. Additive only.
CREATE TABLE "OfficiatingRefereeInvite" (
    "id" TEXT NOT NULL,
    "officiatingMatchId" TEXT NOT NULL,
    "handle" VARCHAR(64) NOT NULL,
    "tokenHashes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimedByUserId" TEXT,
    "claimedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "OfficiatingRefereeInvite_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OfficiatingRefereeInvite_officiatingMatchId_idx" ON "OfficiatingRefereeInvite"("officiatingMatchId");

CREATE UNIQUE INDEX "OfficiatingRefereeInvite_open_key" ON "OfficiatingRefereeInvite"("officiatingMatchId")
    WHERE "claimedAt" IS NULL AND "revokedAt" IS NULL;

ALTER TABLE "OfficiatingRefereeInvite" ADD CONSTRAINT "OfficiatingRefereeInvite_officiatingMatchId_fkey"
    FOREIGN KEY ("officiatingMatchId") REFERENCES "OfficiatingMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OfficiatingRefereeInvite" ADD CONSTRAINT "OfficiatingRefereeInvite_createdByUserId_fkey"
    FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "OfficiatingRefereeInvite" ADD CONSTRAINT "OfficiatingRefereeInvite_claimedByUserId_fkey"
    FOREIGN KEY ("claimedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
