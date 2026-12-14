-- Official results and the T08 confirmed-fact projection, including confirmed fouls (additive, local candidate; not applied to any hosted database).
CREATE TYPE "TournamentResultSource" AS ENUM ('MANUAL', 'OFFICIAL');
CREATE TYPE "TournamentFactRole" AS ENUM ('PLAYER', 'REFEREE');

-- Existing revisions were all recorded manually, so they take MANUAL and no report reference.
ALTER TABLE "TournamentMatchResultRevision"
    ADD COLUMN "source" "TournamentResultSource" NOT NULL DEFAULT 'MANUAL',
    ADD COLUMN "officialReportRef" TEXT;

-- An official revision names its confirmed report, and a manual revision names none.
ALTER TABLE "TournamentMatchResultRevision" ADD CONSTRAINT "TournamentMatchResultRevision_source_check" CHECK (
    ("source" = 'OFFICIAL') = ("officialReportRef" IS NOT NULL)
);

-- One result is applied per confirmed report for a fixture; the same report cannot apply twice.
CREATE UNIQUE INDEX "TournamentMatchResultRevision_matchId_officialReportRef_key"
    ON "TournamentMatchResultRevision"("matchId", "officialReportRef");

CREATE TABLE "TournamentConfirmedFact" (
    "id" TEXT NOT NULL,
    "tournamentMatchId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "TournamentFactRole" NOT NULL,
    "teamEntryId" TEXT,
    "appearance" BOOLEAN NOT NULL DEFAULT false,
    "goals" INTEGER NOT NULL DEFAULT 0,
    "yellowCards" INTEGER NOT NULL DEFAULT 0,
    "redCards" INTEGER NOT NULL DEFAULT 0,
    "fouls" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TournamentConfirmedFact_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TournamentConfirmedFact_counts_check" CHECK (
        "goals" >= 0 AND "yellowCards" >= 0 AND "redCards" >= 0 AND "fouls" >= 0
    ),
    -- A referee is never credited with a player's appearance or discipline.
    CONSTRAINT "TournamentConfirmedFact_role_check" CHECK (
        "role" = 'PLAYER' OR ("appearance" = false AND "goals" = 0 AND "yellowCards" = 0 AND "redCards" = 0 AND "fouls" = 0 AND "teamEntryId" IS NULL)
    )
);

-- Duplicate statistical credit is impossible: one fact per person, role and fixture.
CREATE UNIQUE INDEX "TournamentConfirmedFact_tournamentMatchId_userId_role_key"
    ON "TournamentConfirmedFact"("tournamentMatchId", "userId", "role");
CREATE INDEX "TournamentConfirmedFact_userId_idx" ON "TournamentConfirmedFact"("userId");

ALTER TABLE "TournamentConfirmedFact" ADD CONSTRAINT "TournamentConfirmedFact_tournamentMatchId_fkey"
    FOREIGN KEY ("tournamentMatchId") REFERENCES "TournamentMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TournamentConfirmedFact" ADD CONSTRAINT "TournamentConfirmedFact_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
