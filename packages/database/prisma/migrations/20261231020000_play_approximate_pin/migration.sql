-- A pin found from a game's area or city, not from the pitch itself. Older writers leave it false.
ALTER TABLE "PlayEventDetails" ADD COLUMN "venuePinApproximate" BOOLEAN NOT NULL DEFAULT false;
