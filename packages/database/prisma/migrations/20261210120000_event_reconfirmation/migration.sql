-- Additive: optional Play attendance reconfirmation (organiser opt-in; no automatic consequence).
ALTER TABLE "PlayEventDetails" ADD COLUMN "reconfirmationEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "EventRsvp" ADD COLUMN "reconfirmedAt" TIMESTAMP(3);
