-- CreateEnum
CREATE TYPE "TournamentCompetition" AS ENUM ('KNOCKOUT', 'LEAGUE');

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN "competition" "TournamentCompetition" NOT NULL DEFAULT 'KNOCKOUT';

-- AlterTable: a confirmed league draw has no winner; knockout results still always record one (enforced by the service).
ALTER TABLE "TournamentMatchResultRevision" ALTER COLUMN "winnerEntryId" DROP NOT NULL;
