-- Tournament-owned location selections, never Pitch bookings.
ALTER TABLE "Tournament" ADD COLUMN "venue" JSONB;
ALTER TABLE "TournamentMatch" ADD COLUMN "venue" JSONB;
